"""Payment unit tests: all HTTP, database, and notification effects are mocked."""

import unittest
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import httpx
from fastapi import BackgroundTasks, HTTPException
from pydantic import ValidationError
from starlette.requests import Request

from app.core.config import Settings
from app.core.flutterwave import FlutterwaveClient
from app.core.security import AuthUser
from app.routers.payments import _activate_verified_transaction, initialize_flutterwave_payment
from app.schemas import FlutterwaveInitRequest


USER_ID = "12345678-1234-1234-1234-123456789abc"
PLAN = {
    "slug": "monthly",
    "name": "Monthly",
    "price_ngn": 5000,
    "duration_label": "1 month",
    "duration_months": 1,
}
QUARTERLY = {
    "slug": "quarterly",
    "name": "Quarterly",
    "price_ngn": 14000,
    "duration_label": "3 months",
    "duration_months": 3,
}
MEMBERSHIP = {
    "id": "membership-1",
    "user_id": USER_ID,
    "plan_slug": "monthly",
    "status": "active",
    "amount_ngn": 5000,
    "payment_reference": "old-flw-ref",
    "expires_at": "2027-01-01T00:00:00Z",
}
TRANSACTION = {
    "id": 12345,
    "status": "successful",
    "currency": "NGN",
    "amount": 5000,
    "tx_ref": "flow-monthly-12345678-new",
    "flw_ref": "new-flw-ref",
    "meta": {"user_id": USER_ID, "plan_slug": "monthly"},
    "customer": {"name": "Test Member", "email": "member@example.com"},
}


def settings():
    return Settings(
        _env_file=None,
        flow_db_rpc_secret="test-rpc-secret",
        flw_test_secret_key="test-key",
        flw_test_plan_id_monthly="configured-test-plan",
        flw_live_plan_id_monthly="configured-live-plan",
    )


class PaymentSchemaTests(unittest.TestCase):
    def test_payment_method_defaults_to_banktransfer(self):
        self.assertEqual(FlutterwaveInitRequest().payment_method, "banktransfer")

    def test_payment_method_accepts_only_banktransfer_or_card(self):
        self.assertEqual(FlutterwaveInitRequest(payment_method="card").payment_method, "card")
        with self.assertRaises(ValidationError):
            FlutterwaveInitRequest(payment_method="ussd")


class FlutterwaveCheckoutTests(unittest.IsolatedAsyncioTestCase):
    async def test_checkout_failures_are_actionable(self):
        cases = [
            (401, {"message": "secret must not be exposed"}, "rejected the live API credentials"),
            (502, ValueError("not JSON"), "HTTP 502"),
            (200, [], "HTTP 200"),
            (400, {"message": "Bank transfer unavailable"}, "Bank transfer unavailable"),
            (200, {"status": "success", "data": []}, "did not return a checkout link"),
        ]
        for code, body, expected in cases:
            with self.subTest(code=code, expected=expected):
                client = FlutterwaveClient.__new__(FlutterwaveClient)
                client.settings = settings()
                client.settings.flw_mode = "live"
                client.settings.flw_live_secret_key = "live-key"
                response = Mock(status_code=code)
                response.json = Mock(side_effect=body) if isinstance(body, Exception) else Mock(return_value=body)
                client.http = SimpleNamespace(post=AsyncMock(return_value=response))
                with self.assertRaises(HTTPException) as raised:
                    await self._checkout(client)
                self.assertIn(expected, raised.exception.detail)
                self.assertNotIn("secret must not be exposed", raised.exception.detail)

    async def test_checkout_network_failures_are_handled(self):
        for error, code in [(httpx.ReadTimeout("timeout"), 504), (httpx.ConnectError("connection"), 502)]:
            client = FlutterwaveClient.__new__(FlutterwaveClient)
            client.settings = settings()
            client.http = SimpleNamespace(post=AsyncMock(side_effect=error))
            with self.assertRaises(HTTPException) as raised:
                await self._checkout(client)
            self.assertEqual(raised.exception.status_code, code)

    async def _checkout(self, client):
        return await client.create_standard_payment(
            tx_ref="test-ref", amount_ngn=2000, redirect_url="https://flow.test/dashboard",
            customer_email="member@example.com", customer_name="Test Member",
            customer_phone="08012345678", plan_slug="monthly", plan_name="Monthly",
            duration_label="1 month", user_id=USER_ID,
        )

    async def test_live_production_defaults_to_banktransfer(self):
        config = settings()
        config.environment = "production"
        config.flw_mode = "live"
        config.flw_live_secret_key = "live-key"
        config.flw_payment_options = "card,ussd"
        client = FlutterwaveClient.__new__(FlutterwaveClient)
        client.settings = config
        client.http = SimpleNamespace(post=AsyncMock(return_value=Mock(
            status_code=200,
            json=Mock(return_value={"status": "success", "data": {"link": "https://checkout.test"}}),
        )))

        await client.create_standard_payment(
            tx_ref="live-default-ref",
            amount_ngn=5000,
            redirect_url="https://flow.test/dashboard",
            customer_email="member@example.com",
            customer_name="Test Member",
            customer_phone="08012345678",
            plan_slug="monthly",
            plan_name="Monthly",
            duration_label="1 month",
            user_id=USER_ID,
        )

        request = client.http.post.await_args.kwargs
        self.assertEqual(request["json"]["payment_options"], "banktransfer")
        self.assertNotIn("payment_plan", request["json"])
        self.assertEqual(request["headers"]["Authorization"], "Bearer live-key")

    async def test_selected_method_and_no_recurring_plan_in_test_or_live_mode(self):
        for mode in ("test", "live"):
            for method in ("banktransfer", "card"):
                with self.subTest(mode=mode, method=method):
                    config = settings()
                    config.flw_mode = mode
                    config.flw_live_secret_key = "live-key"
                    config.flw_payment_options = "card,ussd"
                    client = FlutterwaveClient.__new__(FlutterwaveClient)
                    client.settings = config
                    client.http = SimpleNamespace(post=AsyncMock(return_value=Mock(
                        status_code=200,
                        json=Mock(return_value={"status": "success", "data": {"link": "https://checkout.test"}}),
                    )))
                    link = await client.create_standard_payment(
                        tx_ref="test-ref",
                        amount_ngn=5000,
                        redirect_url="https://flow.test/dashboard",
                        customer_email="member@example.com",
                        customer_name="Test Member",
                        customer_phone="08012345678",
                        plan_slug="monthly",
                        plan_name="Monthly",
                        duration_label="1 month",
                        user_id=USER_ID,
                        payment_method=method,
                    )
                    self.assertEqual(link, "https://checkout.test")
                    payload = client.http.post.await_args.kwargs["json"]
                    self.assertEqual(payload["payment_options"], method)
                    self.assertNotIn("payment_plan", payload)
                    self.assertEqual(payload["currency"], "NGN")
                    self.assertEqual(payload["meta"]["user_id"], USER_ID)


class PaymentInitializationTests(unittest.IsolatedAsyncioTestCase):
    def make_request(self, membership):
        supabase = SimpleNamespace(request=AsyncMock(), rpc=AsyncMock(), get_active_plans=AsyncMock())
        profile = {"id": USER_ID, "full_name": "Test Member", "email": "member@example.com", "whatsapp_phone": "08012345678"}

        async def read(method, path, **kwargs):
            self.assertEqual(method, "GET", "Initialization must not write memberships directly")
            return [profile] if path == "/profiles" else ([membership] if membership else [])

        supabase.request.side_effect = read
        supabase.get_active_plans.return_value = [PLAN, QUARTERLY]
        supabase.rpc.return_value = [membership or MEMBERSHIP]
        flutterwave = SimpleNamespace(create_standard_payment=AsyncMock(return_value="https://checkout.test"))
        state = SimpleNamespace(supabase=supabase, flutterwave=flutterwave, settings=settings())
        request = Request({"type": "http", "headers": [], "app": SimpleNamespace(state=state)})
        return request, state

    async def test_active_early_renewal_records_attempt_before_checkout_without_changing_access(self):
        current = deepcopy(MEMBERSHIP)
        request, state = self.make_request(current)
        events = []

        async def prepare(*args):
            events.append("prepare")
            return [current]

        async def checkout(**kwargs):
            events.append("checkout")
            return "https://checkout.test"

        state.supabase.rpc.side_effect = prepare
        state.flutterwave.create_standard_payment.side_effect = checkout
        result = await initialize_flutterwave_payment(
            FlutterwaveInitRequest(plan_slug="quarterly", payment_method="card"), request,
            AuthUser(USER_ID, "member@example.com", "user-token"),
        )
        self.assertEqual(events, ["prepare", "checkout"])
        self.assertEqual(current, MEMBERSHIP)
        self.assertEqual(result["plan"], QUARTERLY)
        name, params = state.supabase.rpc.await_args.args
        self.assertEqual(name, "server_prepare_flutterwave_payment")
        self.assertEqual(params, {
            "p_secret": "test-rpc-secret", "p_tx_ref": result["tx_ref"],
            "p_user_id": USER_ID, "p_plan_slug": "quarterly", "p_amount_ngn": 14000,
        })
        kwargs = state.flutterwave.create_standard_payment.await_args.kwargs
        self.assertEqual(kwargs["payment_method"], "card")
        self.assertEqual(kwargs["amount_ngn"], 14000)

    async def test_new_and_pending_checkout_use_prepare_rpc_and_default_method(self):
        for membership in (None, {**MEMBERSHIP, "status": "pending_payment"}):
            with self.subTest(membership=membership):
                request, state = self.make_request(membership)
                await initialize_flutterwave_payment(
                    FlutterwaveInitRequest(), request, AuthUser(USER_ID, "member@example.com", "user-token"),
                )
                state.supabase.rpc.assert_awaited_once()
                self.assertEqual(state.flutterwave.create_standard_payment.await_args.kwargs["payment_method"], "banktransfer")

    async def test_missing_secret_or_failed_prepare_never_opens_checkout(self):
        for missing_secret in (True, False):
            with self.subTest(missing_secret=missing_secret):
                request, state = self.make_request(MEMBERSHIP)
                if missing_secret:
                    state.settings.flow_db_rpc_secret = ""
                else:
                    state.supabase.rpc.side_effect = HTTPException(status_code=400, detail="Attempt rejected")
                with self.assertRaises(HTTPException):
                    await initialize_flutterwave_payment(
                        FlutterwaveInitRequest(), request, AuthUser(USER_ID, "member@example.com", "user-token"),
                    )
                state.flutterwave.create_standard_payment.assert_not_awaited()


class PaymentConfirmationTests(unittest.IsolatedAsyncioTestCase):
    def make_supabase(self, current=None):
        return SimpleNamespace(
            request=AsyncMock(return_value=[deepcopy(current or MEMBERSHIP)]),
            get_active_plans=AsyncMock(return_value=[PLAN, QUARTERLY]),
            rpc=AsyncMock(return_value=[{**MEMBERSHIP, "payment_reference": "new-flw-ref", "expires_at": "2027-02-01T00:00:00Z"}]),
        )

    async def activate(self, supabase, tx=None, background_tasks=None, **kwargs):
        return await _activate_verified_transaction(
            supabase=supabase, settings=settings(), tx=deepcopy(tx or TRANSACTION),
            background_tasks=background_tasks if background_tasks is not None else BackgroundTasks(),
            expected_user_id=USER_ID, expected_tx_ref=TRANSACTION["tx_ref"], user_token="user-token", **kwargs,
        )

    async def test_new_payment_renews_active_membership_through_confirm_rpc(self):
        supabase = self.make_supabase()
        tasks = BackgroundTasks()
        membership, plan = await self.activate(supabase, background_tasks=tasks)
        self.assertEqual(membership["expires_at"], "2027-02-01T00:00:00Z")
        self.assertEqual(plan, PLAN)
        supabase.rpc.assert_awaited_once_with("server_confirm_flutterwave_payment", {
            "p_secret": "test-rpc-secret", "p_tx_ref": TRANSACTION["tx_ref"],
            "p_user_id": USER_ID, "p_plan_slug": "monthly", "p_amount_ngn": 5000,
            "p_flw_ref": "new-flw-ref", "p_months": 1,
        })
        self.assertEqual(len(tasks.tasks), 1)

    async def test_duplicate_still_uses_idempotent_ledger_and_suppresses_matching_notification(self):
        supabase = self.make_supabase({**MEMBERSHIP, "payment_reference": "new-flw-ref"})
        tasks = BackgroundTasks()
        await self.activate(supabase, background_tasks=tasks)
        await self.activate(supabase, background_tasks=tasks)
        self.assertEqual(supabase.rpc.await_count, 2)
        self.assertEqual(tasks.tasks, [])

    async def test_empty_confirm_result_does_not_report_current_active_access_as_payment_success(self):
        supabase = self.make_supabase()
        supabase.rpc.return_value = []
        with self.assertRaises(HTTPException) as raised:
            await self.activate(supabase)
        self.assertEqual(raised.exception.status_code, 404)

    async def test_verification_guards_reject_before_confirmation(self):
        cases = [
            ({"status": "failed"}, 402),
            ({"currency": "USD"}, 400),
            ({"amount": 4999}, 400),
            ({"tx_ref": "different-ref"}, 400),
            ({"meta": {"user_id": "another-user", "plan_slug": "monthly"}}, 403),
            ({"meta": {"user_id": USER_ID, "plan_slug": "unavailable"}}, 400),
        ]
        for overrides, expected_status in cases:
            with self.subTest(overrides=overrides):
                supabase = self.make_supabase()
                with self.assertRaises(HTTPException) as raised:
                    await self.activate(supabase, {**TRANSACTION, **overrides})
                self.assertEqual(raised.exception.status_code, expected_status)
                supabase.rpc.assert_not_awaited()

    async def test_webhook_confirmation_without_member_token_calls_same_ledger(self):
        supabase = self.make_supabase()
        await _activate_verified_transaction(
            supabase=supabase, settings=settings(), tx=deepcopy(TRANSACTION), background_tasks=BackgroundTasks(),
        )
        supabase.request.assert_not_awaited()
        supabase.rpc.assert_awaited_once()
        self.assertEqual(supabase.rpc.await_args.args[1]["p_user_id"], USER_ID)


if __name__ == "__main__":
    unittest.main()
