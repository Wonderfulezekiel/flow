"""Expiry reliability tests: every external dependency is mocked."""
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi import Response

from app.core.telegram import TelegramClient
from app.routers.members import get_member_me
from app.services.telegram_service import run_expiry_sweep


def settings(**overrides):
    values = dict(flow_db_rpc_secret="test-secret", telegram_bot_token="test-token",
                  telegram_chat_id="-100123", telegram_expiry_warning_hours=48,
                  frontend_base_url="https://example.test")
    return SimpleNamespace(**{**values, **overrides})


def member(member_id=1, **overrides):
    values = dict(membership_id=member_id, user_id=f"user-{member_id}",
                  telegram_user_id=100 + member_id, email="member@example.test",
                  plan_name="Monthly", expires_at="2026-01-01T00:00:00Z")
    return {**values, **overrides}


class SweepTests(unittest.IsolatedAsyncioTestCase):
    async def sweep(self, *, warnings=(), expired=(), options=None, rpc_hook=None,
                    send_result=None, kick_result=None, email_result=True):
        self.supabase = SimpleNamespace(rpc=AsyncMock())
        self.telegram = SimpleNamespace(
            send_message=AsyncMock(return_value={"ok": True} if send_result is None else send_result),
            kick_chat_member=AsyncMock(return_value={"ok": True} if kick_result is None else kick_result),
            call=AsyncMock(return_value={"ok": True}),
        )

        async def rpc(name, payload):
            if name == "server_collect_expiry_actions":
                return {"warnings": list(warnings), "expired": list(expired)}
            if rpc_hook:
                result = rpc_hook(name, payload)
                if isinstance(result, Exception):
                    raise result
                if result is not None:
                    return result
            return True

        self.supabase.rpc.side_effect = rpc
        with patch("app.services.telegram_service.get_effective_target_chat_id",
                   AsyncMock(return_value=((options or settings()).telegram_chat_id, {}))), \
             patch("app.services.telegram_service.send_gmail_notification", return_value=email_result) as email, \
             patch("app.services.telegram_service.get_activation_payload_for_user", AsyncMock()) as restore:
            self.result = await run_expiry_sweep(
                supabase=self.supabase, telegram=self.telegram, settings=options or settings(),
            )
            self.email = email
            self.restore = restore
        return self.result

    def marks(self, action):
        return [call.args[1] for call in self.supabase.rpc.await_args_list
                if call.args[0] == "server_mark_expiry_result" and call.args[1]["p_action"] == action]

    async def test_warning_requires_actual_delivery(self):
        result = await self.sweep(warnings=[member()], send_result={"ok": False}, email_result=False)
        self.assertEqual(result["warnings_sent"], 0)
        self.assertEqual(self.marks("warned"), [])

    async def test_smtp_none_is_not_success(self):
        await self.sweep(warnings=[member(telegram_user_id=None)], email_result=None)
        self.assertEqual(self.result["warnings_sent"], 0)
        self.assertEqual(self.marks("warned"), [])

    async def test_email_delivers_despite_failed_telegram(self):
        await self.sweep(warnings=[member()], send_result={"ok": False}, email_result=True)
        self.assertEqual(self.result["warnings_sent"], 1)
        self.assertEqual(self.marks("warned")[0]["p_expected_expires_at"], member()["expires_at"])

    async def test_telegram_delivers_despite_failed_email(self):
        await self.sweep(warnings=[member()], email_result=False)
        self.assertEqual(self.result["warnings_sent"], 1)

    async def test_notification_exceptions_are_channel_isolated(self):
        from app.services.telegram_service import _send_expiry_notifications
        telegram = SimpleNamespace(send_message=AsyncMock(side_effect=RuntimeError("DM blocked")))
        with patch("app.services.telegram_service.send_gmail_notification", return_value=True) as email:
            delivered = await _send_expiry_notifications(member(), expired=False,
                                                         telegram=telegram, settings=settings())
        self.assertTrue(delivered)
        email.assert_called_once()

    async def test_email_exception_does_not_hide_telegram_success(self):
        from app.services.telegram_service import _send_expiry_notifications
        telegram = SimpleNamespace(send_message=AsyncMock(return_value={"ok": True}))
        with patch("app.services.telegram_service.send_gmail_notification",
                   side_effect=RuntimeError("SMTP unavailable")):
            delivered = await _send_expiry_notifications(member(), expired=False,
                                                         telegram=telegram, settings=settings())
        self.assertTrue(delivered)

    async def test_missing_bot_keeps_linked_removal_pending(self):
        await self.sweep(expired=[member()], options=settings(telegram_bot_token=""))
        self.telegram.kick_chat_member.assert_not_awaited()
        self.assertEqual(self.marks("expired"), [])

    async def test_missing_chat_keeps_linked_removal_pending(self):
        await self.sweep(expired=[member()], options=settings(telegram_chat_id=""))
        self.telegram.kick_chat_member.assert_not_awaited()
        self.assertEqual(self.marks("expired"), [])

    async def test_failed_kick_does_not_mark_removed(self):
        await self.sweep(expired=[member()], kick_result={"ok": False})
        self.assertEqual(self.marks("expired"), [])
        self.assertEqual(self.result["expired_removed"], 0)
        self.telegram.send_message.assert_not_awaited()

    async def test_no_linked_telegram_can_complete_without_bot_config(self):
        await self.sweep(expired=[member(telegram_user_id=None)],
                         options=settings(telegram_bot_token="", telegram_chat_id=""))
        self.telegram.kick_chat_member.assert_not_awaited()
        self.assertEqual(self.result["expired_removed"], 1)

    async def test_stale_collection_cannot_kick_renewed_member(self):
        def hook(name, payload):
            if name == "server_expiry_action_current":
                return False
        await self.sweep(expired=[member()], rpc_hook=hook)
        self.telegram.kick_chat_member.assert_not_awaited()
        self.assertEqual(self.marks("expired"), [])

    async def test_renewal_during_kick_restores_invite_not_expiry(self):
        def hook(name, payload):
            if name == "server_expiry_action_current" and payload.get("p_recover_removed"):
                return False
        await self.sweep(expired=[member()], rpc_hook=hook)
        self.assertEqual(self.marks("expired"), [])
        self.restore.assert_awaited_once()
        self.assertEqual(self.restore.await_args.args, ("user-1",))
        self.telegram.send_message.assert_not_awaited()

    async def test_guarded_mark_race_recovers_invite(self):
        def hook(name, payload):
            if name == "server_mark_expiry_result":
                return False
        await self.sweep(expired=[member()], rpc_hook=hook)
        self.assertEqual(self.result["expired_removed"], 0)
        self.restore.assert_awaited_once()
        self.telegram.send_message.assert_not_awaited()

    async def test_member_failure_does_not_stop_next_member(self):
        def hook(name, payload):
            if name == "server_expiry_action_current" and payload["p_membership_id"] == 1:
                return RuntimeError("database failed for first member")
        await self.sweep(expired=[member(1), member(2)], rpc_hook=hook)
        self.assertEqual(self.result["expired_removed"], 1)
        self.telegram.kick_chat_member.assert_awaited_once_with("-100123", 102)

    async def test_mark_failure_does_not_stop_next_warning(self):
        def hook(name, payload):
            if name == "server_mark_expiry_result" and payload["p_membership_id"] == 1:
                return RuntimeError("mark failed")
        await self.sweep(warnings=[member(1), member(2)], rpc_hook=hook)
        self.assertEqual(self.result["warnings_sent"], 1)

    async def test_failed_notifications_do_not_block_removal_or_others(self):
        await self.sweep(expired=[member(1), member(2)], send_result={"ok": False}, email_result=False)
        self.assertEqual(self.result["expired_removed"], 2)
        self.assertEqual(len(self.marks("expired")), 2)

    async def test_heartbeat_failure_preserves_counts(self):
        def hook(name, payload):
            if name == "server_telegram_bot_state":
                return RuntimeError("heartbeat failed")
        await self.sweep(expired=[member()], rpc_hook=hook)
        self.assertEqual(self.result["expired_removed"], 1)

    async def test_missing_rpc_secret_never_calls_database(self):
        await self.sweep(expired=[member()], options=settings(flow_db_rpc_secret=""))
        self.supabase.rpc.assert_not_awaited()

    async def test_malformed_member_does_not_stop_next_member(self):
        await self.sweep(expired=[{**member(1), "membership_id": "not-an-integer"}, member(2)])
        self.assertEqual(self.result["expired_removed"], 1)


class MemberMeTests(unittest.IsolatedAsyncioTestCase):
    async def get_me(self, expiry, member_status="active"):
        plans = [{"slug": "monthly"}]
        supabase = SimpleNamespace(request=AsyncMock(), get_active_plans=AsyncMock(return_value=plans))
        supabase.request.side_effect = [
            [{"id": "user-1"}],
            [{"id": 1, "plan_slug": "monthly", "status": member_status, "expires_at": expiry}],
        ]
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(
            supabase=supabase, settings=settings(), telegram=Mock(),
        )))
        user = SimpleNamespace(user_id="user-1", email="member@example.test", access_token="test-token")
        self.response = Response()
        self.now = datetime(2026, 12, 9, 12, tzinfo=timezone.utc)
        with patch("app.routers.members.datetime") as clock, \
             patch("app.routers.members.get_activation_payload_for_user",
                   AsyncMock(return_value={"eligible": True})) as activation:
            clock.now.return_value = self.now
            clock.fromisoformat.side_effect = datetime.fromisoformat
            result = await get_member_me(request, self.response, user)
            self.activation = activation
        return result

    async def test_overdue_active_is_effectively_expired_and_has_no_activation(self):
        result = await self.get_me("2026-12-09T11:59:59Z")
        self.assertEqual(result["membership"]["status"], "expired")
        self.assertTrue(result["renewal"]["is_expired"])
        self.assertFalse(result["renewal"]["expires_soon"])
        self.assertIsNone(result["telegram_activation"])
        self.activation.assert_not_awaited()
        self.assertEqual(result["renewal"]["server_now"], self.now.isoformat())
        self.assertEqual(self.response.headers["cache-control"], "private, no-store")

    async def test_exact_expiry_boundary_is_expired(self):
        result = await self.get_me("2026-12-09T12:00:00Z")
        self.assertTrue(result["renewal"]["is_expired"])

    async def test_timezone_offset_uses_utc(self):
        result = await self.get_me("2026-12-09T13:00:00+02:00")
        self.assertTrue(result["renewal"]["is_expired"])

    async def test_warning_boundary_inclusive(self):
        result = await self.get_me((self.fixed_now() + timedelta(hours=48)).isoformat())
        self.assertTrue(result["renewal"]["expires_soon"])
        self.assertFalse(result["renewal"]["is_expired"])
        self.assertEqual(result["renewal"]["warning_hours"], 48)
        self.activation.assert_awaited_once()

    @staticmethod
    def fixed_now():
        return datetime(2026, 12, 9, 12, tzinfo=timezone.utc)

    async def test_outside_warning_window(self):
        result = await self.get_me("2026-12-11T12:00:01Z")
        self.assertFalse(result["renewal"]["expires_soon"])

    async def test_pending_old_expiry_is_not_effectively_expired(self):
        result = await self.get_me("2026-01-01T00:00:00Z", member_status="pending")
        self.assertFalse(result["renewal"]["is_expired"])
        self.assertFalse(result["renewal"]["expires_soon"])
        self.activation.assert_not_awaited()

    async def test_invalid_expiry_does_not_crash(self):
        result = await self.get_me("invalid-date")
        self.assertFalse(result["renewal"]["is_expired"])
        self.assertFalse(result["renewal"]["expires_soon"])

    async def test_explicit_expired_status_suppresses_activation(self):
        result = await self.get_me("2027-01-01T00:00:00Z", member_status="expired")
        self.assertTrue(result["renewal"]["is_expired"])
        self.activation.assert_not_awaited()


class KickTests(unittest.IsolatedAsyncioTestCase):
    async def test_invite_repairs_ban_before_creation(self):
        from app.services.telegram_service import issue_invite_for_member
        telegram = SimpleNamespace(call=AsyncMock(return_value={"ok": True}),
                                   create_chat_invite_link=AsyncMock(return_value="https://t.me/+test"))
        supabase = SimpleNamespace(rpc=AsyncMock())
        with patch("app.services.telegram_service.get_effective_target_chat_id",
                   AsyncMock(return_value=("-100123", {}))):
            link = await issue_invite_for_member(
                membership_id=1, user_id="user-1", tg_user_id=101, order_code="TEST",
                full_name="Member", plan_name="Monthly", duration_label="30 days", amount_ngn=1000,
                expires_at="2027-01-01T00:00:00Z", supabase=supabase, telegram=telegram,
                settings=settings(), notify_in_telegram=False,
            )
        self.assertEqual(link, "https://t.me/+test")
        telegram.call.assert_awaited_once_with(
            "unbanChatMember", {"chat_id": "-100123", "user_id": 101, "only_if_banned": True},
            raise_on_error=False,
        )
        telegram.create_chat_invite_link.assert_awaited_once()

    async def test_invite_is_not_minted_when_unban_fails(self):
        from app.services.telegram_service import issue_invite_for_member
        telegram = SimpleNamespace(call=AsyncMock(return_value={"ok": False}),
                                   create_chat_invite_link=AsyncMock())
        supabase = SimpleNamespace(rpc=AsyncMock())
        with patch("app.services.telegram_service.get_effective_target_chat_id",
                   AsyncMock(return_value=("-100123", {}))):
            with self.assertRaises(RuntimeError):
                await issue_invite_for_member(
                    membership_id=1, user_id="user-1", tg_user_id=101, order_code="TEST",
                    full_name="Member", plan_name="Monthly", duration_label="30 days", amount_ngn=1000,
                    expires_at="2027-01-01T00:00:00Z", supabase=supabase, telegram=telegram,
                    settings=settings(), notify_in_telegram=False,
                )
        telegram.create_chat_invite_link.assert_not_awaited()
        supabase.rpc.assert_not_awaited()

    async def test_unban_failure_is_not_success(self):
        client = object.__new__(TelegramClient)
        client.call = AsyncMock(side_effect=[{"ok": True}, {"ok": False, "description": "unban failed"}])
        result = await client.kick_chat_member("-100123", 123)
        self.assertFalse(result["ok"])
        self.assertEqual(client.call.await_count, 2)

    async def test_ban_failure_does_not_unban(self):
        client = object.__new__(TelegramClient)
        client.call = AsyncMock(return_value={"ok": False})
        result = await client.kick_chat_member("-100123", 123)
        self.assertFalse(result["ok"])
        client.call.assert_awaited_once()

    async def test_success_requires_ban_and_unban(self):
        client = object.__new__(TelegramClient)
        client.call = AsyncMock(return_value={"ok": True})
        result = await client.kick_chat_member("-100123", 123)
        self.assertTrue(result["ok"])
        self.assertEqual(client.call.await_args.args[0], "unbanChatMember")
        self.assertTrue(client.call.await_args.args[1]["only_if_banned"])


if __name__ == "__main__":
    unittest.main()
