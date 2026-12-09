# Flow Community — Project Status & Technical Reference

> **Purpose of this document:** Track the latest completed work, pending work, validation results, and deployment requirements, alongside the project's technical reference. This document is context, not a standalone task request; explicit user instructions authorize work on the requested task and take precedence over this document. Keep it updated as work progresses. **Never write raw API keys, tokens, or passwords into this file.**

## Current user-requested task

- Make bank transfer—not card—the default Flutterwave checkout method in live production. The user confirms bank transfer is enabled in their Flutterwave account.
- Primary dashboard payment and renewal actions explicitly request `banktransfer`; card remains a separately selected alternative. The backend defaults to `banktransfer` in both test and live mode and omits recurring `payment_plan`.
- Added a mocked regression test for the default live-production payload and live-key selection. All 12 payment tests, TypeScript checks, and dashboard lint passed for this task. The first test invocation failed because the backend import path was missing; rerunning with `PYTHONPATH=backend` passed. Hosted checkout behavior remains unverified; deployment and a fresh checkout are required to confirm the production result.

## Latest work — local implementation, not deployed

- **Responsive registration:** Plan price and duration stack vertically on small screens; the horizontal arrangement remains at `sm` and wider. Browser inspection at 320px confirmed no page overflow and column layout for every plan's price/duration.
- **Default bank transfer:** Backend checkout requests `banktransfer` by default. The dashboard exposes bank transfer as the primary action and card as a separate option. Recurring `payment_plan` is deliberately omitted. Actual channel availability still depends on Flutterwave merchant settings; live checkout has not been verified.
- **Renewal dashboard:** Added near-expiry messaging, renewal actions, effective-expiry gating, and background membership refresh that preserves unsaved profile inputs.
- **Payment safety:** Checkout attempts are recorded separately; the proposed database migration grants verified renewal time once, preserving remaining time and rejecting mismatched callbacks.
- **Expiry reliability:** Independent delivery channels, actual delivery-result checks, retry-safe removal, and guards/recovery for renewal racing Telegram removal.
- **Validation:** Frontend lint, TypeScript, and production build passed. All 43 mocked backend tests and all 73 isolated SQL regression assertions passed. Concurrent database sessions and real provider behavior have not been tested.
- **Deployment gate:** Review/apply `supabase/migrations/202612100001_membership_renewal.sql` before deploying the updated backend. It remains a local file; Supabase has not been migrated. Existing unconfirmed checkout links need fresh initialization after migration. See `DEPLOYMENT.md` for details.


---

## 1. High-Level Overview

Flow Community is a paid African builder community platform with:
- **Frontend:** Next.js 16.5 (App Router, React 19, Tailwind CSS v4, Turbopack, strict monochrome `#000000` / `#181818` / `#FFFFFF` UI, zero gradients, zero sparkle icons).
- **Backend API:** Separate Python FastAPI service (`backend/`) running in its own virtual environment (`backend/.venv`).
- **Database & Auth:** Supabase (Auth + PostgreSQL with Row-Level Security + `SECURITY DEFINER` server RPC helpers).
- **Payment Gateway:** Flutterwave V3 Standard Checkout (`banktransfer` prioritized, NGN pricing, automated transaction verification + webhooks, seamless `FLW_MODE=test|live` switcher).
- **Community Access & Gatekeeping:** Custom Telegram Bot (`@flowcommunitybot`) using official Telegram Bot API HTTPS requests (supports both local `polling` and production HTTPS `webhook`, single-use deep-link activation tokens, `createChatInviteLink` with `creates_join_request=true`, strict `telegram_user_id` ownership verification on `chat_join_request`, automated 48h expiry reminders, and automatic group removal on expiration).

---

## 2. Membership Plans & End-to-End Customer Workflow

### Pricing Tiers (Seeded in `public.plans`)
| Slug | Display Name | Duration | Price (NGN) |
| :--- | :--- | :--- | :--- |
| `monthly` | Monthly | 1 month (1 mo) | ₦2,000 |
| `quarterly` | Quarterly | 3 months (3 mo) | ₦5,000 |
| `half_yearly` | Half-Yearly | 6 months (6 mo) | ₦10,000 |
| `annually` | Annually | 12 months (12 mo) | ₦20,000 |

### Customer Journey
1. **Landing Page (`/`)**: Displays the Flow thesis and Membership Plans (`#plans`). Session-aware navbar and CTAs show **Register in the community** / **Sign in** for guests, or **Dashboard** (`/dashboard`) for logged-in members.
2. **Registration (`/register`)**: Collects Full Name, Email, WhatsApp Phone Number, Password, and selected Plan (`?plan=...`). Uses Supabase `signUp()` (with Email Confirmation disabled in Supabase Auth for instant sessions), then calls FastAPI `POST /api/v1/members/onboarding` to create `public.profiles` + `public.memberships` (`status: pending_payment`, auto-assigned `ORD-1001+` sequence) and dispatches a Gmail alert.
3. **Payment on Member Dashboard (`/dashboard`)**:
   - **Unpaid (`pending_payment`)**: Shows **"Make your payment to get access"**, plan switcher, primary Flutterwave button (`POST /api/v1/payments/flutterwave/initialize`), and optional manual proof-of-payment fallback (`POST /api/v1/members/payment-notice`).
   - **Flutterwave Return / Webhook**: Redirects back to `/dashboard?payment=callback&status=...&tx_ref=...&transaction_id=...`. Frontend triggers `POST /api/v1/payments/flutterwave/verify` (or Flutterwave calls `POST /api/v1/payments/flutterwave/webhook`). Backend verifies `GET /v3/transactions/{id}/verify` directly against Flutterwave (status `"successful"`, currency `"NGN"`, matching user/tx_ref, amount >= plan price), calls Postgres `server_confirm_flutterwave_payment`, activates membership (`expires_at` computed from `duration_months`), and emails `workflowafrica100@gmail.com`.
4. **Telegram Access Activation**:
   - Once `status === "active"`, backend mints a single-use **15-minute** token (`server_mint_telegram_token`) and renders `https://t.me/<BOT_USERNAME>?start=<TOKEN>` on the **`PAYMENT CONFIRMED — Welcome to Flow!`** card.
   - Member opens `@flowcommunitybot` and taps **Start** (`/start <TOKEN>`):
     - Bot validates token via `server_claim_telegram_token`, binds `telegram_user_id` atomically (`claimed_at = now()`), sends plan/order details, calls Telegram `createChatInviteLink(creates_join_request=True, expire_date=+24h)`, stores the link in `public.telegram_invites`, and sends a **Join Private Community** button (plus mirrors it on `/dashboard` via auto-sync).
   - Member clicks invite link -> Telegram emits `chat_join_request`:
     - Bot checks `server_resolve_join_request(invite_link, from.id)`.
     - If `telegram_user_id` matches the buyer AND membership is `active`: calls `approveChatJoinRequest` + immediately `revokeChatInviteLink` + sends welcome DM.
     - If forwarded to a different Telegram user (`telegram_id_mismatch`) or expired: calls `declineChatJoinRequest` and notifies requester.
5. **Automated Expiry & Lockout**:
   - FastAPI background scheduler (`_expiry_scheduler_loop`) runs every `TELEGRAM_EXPIRY_SWEEP_INTERVAL_SECONDS` (default `300s`):
     - **48h Reminder Window**: Sends Telegram Bot DM + Email reminder to active members expiring within `TELEGRAM_EXPIRY_WARNING_HOURS`, setting `expiry_warning_sent_at`.
     - **Expired Lockout (`expires_at <= now()`)**: Sends renewal notice via Telegram DM + Email, removes user from private Telegram community via `banChatMember` followed immediately by `unbanChatMember(only_if_banned=True)` (so they can renew and rejoin cleanly later), and sets membership `status = 'expired'`.

---

## 3. Repository & File Map

### Backend (`backend/` — Python 3.11 + FastAPI)
- [backend/requirements.txt](file:///c:/Users/hp/Documents/flow/backend/requirements.txt): `fastapi`, `uvicorn[standard]`, `pydantic-settings`, `httpx[http2]`, `pyjwt[crypto]`, `email-validator`, `python-dotenv`.
- [backend/Dockerfile](file:///c:/Users/hp/Documents/flow/backend/Dockerfile): Production container entrypoint (`uvicorn app.main:app --host 0.0.0.0 --port 8000`).
- [backend/.env.example](file:///c:/Users/hp/Documents/flow/backend/.env.example): Safe template documenting all Supabase, Flutterwave (`TEST`/`LIVE`), Gmail, Admin, and Telegram variables.
- [backend/app/main.py](file:///c:/Users/hp/Documents/flow/backend/app/main.py): App factory, CORS, GZip, persistent clients in `lifespan`, background Telegram long-polling loop (when `TELEGRAM_MODE=polling`), and background expiry sweep loop.
- [backend/app/core/config.py](file:///c:/Users/hp/Documents/flow/backend/app/core/config.py): Pydantic settings + `FLW_MODE=test|live` computed key/plan-ID selectors.
- [backend/app/core/security.py](file:///c:/Users/hp/Documents/flow/backend/app/core/security.py): Cached Supabase JWKS verifier (`ES256`/`RS256`/`EdDSA`) with `leeway=300` seconds for host clock skew resilience.
- [backend/app/core/supabase.py](file:///c:/Users/hp/Documents/flow/backend/app/core/supabase.py): Persistent HTTP/2 PostgREST client (`request`, `rpc`) + 120s in-memory `plans` cache.
- [backend/app/core/flutterwave.py](file:///c:/Users/hp/Documents/flow/backend/app/core/flutterwave.py): Persistent HTTP/2 Flutterwave V3 client (`create_standard_payment`, `verify_transaction`).
- [backend/app/core/telegram.py](file:///c:/Users/hp/Documents/flow/backend/app/core/telegram.py): Resilient **HTTP/1.1** (`http2=False`) Telegram Bot API client with automatic transport client reset on socket closure (prevents `h2 ConnectionInputs.RECV_WINDOW_UPDATE` crashes on long-polling).
- [backend/app/core/mail.py](file:///c:/Users/hp/Documents/flow/backend/app/core/mail.py): Gmail SMTP SSL alert sender (`to_email` configurable; defaults to `FLOW_NOTIFY_EMAIL`).
- [backend/app/services/telegram_service.py](file:///c:/Users/hp/Documents/flow/backend/app/services/telegram_service.py): Unified update handler (`process_telegram_update` shared by polling and webhook), `/start`, `/status`, `/plans`, `/renew`, `/bind`, forwarded channel linking, `issue_invite_for_member`, `get_activation_payload_for_user`, `run_expiry_sweep`.
- Routers:
  - [backend/app/routers/health.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/health.py): `GET /health`, `GET /api/v1/health`
  - [backend/app/routers/plans.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/plans.py): `GET /api/v1/plans`
  - [backend/app/routers/members.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/members.py): `GET /api/v1/members/me`, `POST /api/v1/members/onboarding`, `PATCH /api/v1/members/profile`, `PATCH /api/v1/members/plan`, `POST /api/v1/members/payment-notice`
  - [backend/app/routers/payments.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/payments.py): `POST /api/v1/payments/flutterwave/initialize`, `POST /api/v1/payments/flutterwave/verify`, `POST /api/v1/payments/flutterwave/webhook`
  - [backend/app/routers/telegram.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/telegram.py): `GET /api/v1/telegram/activation`, `POST /api/v1/telegram/webhook`
  - [backend/app/routers/admin.py](file:///c:/Users/hp/Documents/flow/backend/app/routers/admin.py): `GET /api/v1/admin/overview`, `GET /api/v1/admin/members`, `PATCH /api/v1/admin/members/{id}`, `POST /api/v1/admin/members/{id}/kick`, `POST /api/v1/admin/bot/config`, `POST /api/v1/admin/bot/webhook`, `POST /api/v1/admin/bot/message`, `POST /api/v1/admin/bot/expiry-sweep`

### Frontend (`src/` — Next.js 16.5 App Router)
- **Pages:** `/`, `/register`, `/login`, `/dashboard`, `/admin`, `/privacy`, `/terms`.
- **Key Components & Libs:**
  - [src/components/LandingShell.tsx](file:///c:/Users/hp/Documents/flow/src/components/LandingShell.tsx) & [src/components/FluidIslandNav.tsx](file:///c:/Users/hp/Documents/flow/src/components/FluidIslandNav.tsx): Session-aware landing page + Membership Plans (`#plans`).
  - [src/components/RegisterClient.tsx](file:///c:/Users/hp/Documents/flow/src/components/RegisterClient.tsx) & [src/components/LoginClient.tsx](file:///c:/Users/hp/Documents/flow/src/components/LoginClient.tsx): Auth UI backed by `@supabase/ssr` browser client (`src/lib/supabase/client.ts`).
  - [src/components/MemberDashboard.tsx](file:///c:/Users/hp/Documents/flow/src/components/MemberDashboard.tsx): Mobile-first member app with `pending_payment`, Flutterwave redirect callback verification, `active` Telegram deep-link + auto-sync invite status on tab focus/visibility + 6s interval, and profile editor.
  - [src/components/AdminDashboard.tsx](file:///c:/Users/hp/Documents/flow/src/components/AdminDashboard.tsx): Email + password admin login (no sign-up), Finance KPIs & plan tier revenue breakdown, CSV exports (Members & Finance), Member table & actions, and Telegram Bot Control Center.
  - [src/lib/flowApi.ts](file:///c:/Users/hp/Documents/flow/src/lib/flowApi.ts) & [src/lib/plans.ts](file:///c:/Users/hp/Documents/flow/src/lib/plans.ts): Typed API client and plan helpers.
  - Admin Proxy APIs (`src/app/api/admin/*`): Cookie-gated proxies (`auth/route.ts`, `overview/route.ts`, `members/route.ts`, `bot/route.ts`) using `src/lib/adminAuth.ts`.

---

## 4. Database Schema & Security Architecture (Supabase Postgres)

### Tables
- `public.plans`: Publicly readable when `is_active = true`; authoritative prices (`price_ngn`) and durations (`duration_months`).
- `public.profiles`: `id uuid PK -> auth.users`, `full_name`, `email (unique)`, `whatsapp_phone`. RLS restricts `SELECT/INSERT/UPDATE` to `(select auth.uid()) = id`.
- `public.memberships`: `id bigint PK`, `order_code (unique, default 'ORD-' || nextval('public.order_code_seq'))`, `user_id`, `plan_slug`, `status ('pending_payment' | 'payment_submitted' | 'active' | 'expired' | 'cancelled')`, `amount_ngn`, `payment_provider`, `payment_reference`, `flutterwave_tx_id`, `paid_at`, `activated_at`, `expires_at`, `expiry_warning_sent_at`, `telegram_removed_at`.
  - **RLS restriction:** Authenticated clients may only insert/update `pending_payment` or `payment_submitted` rows for their own `user_id` — they **cannot** promote themselves to `active`.
- `public.telegram_claims`: Single-use 15-minute `activation_token`, `token_expires_at`, `claimed_at`, `telegram_user_id`, `telegram_username`, `telegram_first_name`.
- `public.telegram_invites`: Per-member `invite_link`, `telegram_user_id`, `chat_id`, `status ('pending_join' | 'approved' | 'rejected' | 'revoked' | 'expired')`, `expires_at`, `approved_at`, `revoked_at`.
- `public.telegram_bot_state`: Singleton row (`id = 1`) holding `target_chat_id`, `target_chat_title`, `detected_chats`, `last_expiry_sweep_at`. Locked down (`REVOKE ALL` from `PUBLIC, anon, authenticated`).
- `private.runtime_secrets`: Private schema (not exposed by PostgREST) storing `rpc_secret`.

### Security Controls & Subtle Pitfalls Already Solved
1. **Server-Side RPC Secret (`FLOW_DB_RPC_SECRET`)**: All `SECURITY DEFINER` Postgres functions (`SET search_path = ''`) require constant equality against `private.runtime_secrets` (`private.verify_rpc_secret`). Sequence `public.order_code_seq` has explicit `GRANT USAGE, SELECT TO authenticated` so user onboarding inserts never hit `42501 permission denied`.
2. **Never Trust Redirect Params Alone**: Both `/api/v1/payments/flutterwave/verify` and `/webhook` query `GET https://api.flutterwave.com/v3/transactions/{id}/verify` directly and verify `status`, `currency`, `amount >= price_ngn`, and `user_id`/`tx_ref`.
3. **Webhook Authentication**:
   - Flutterwave webhook checks `verif-hash` against `FLW_*_WEBHOOK_HASH` (enforced in production).
   - Telegram webhook checks `X-Telegram-Bot-Api-Secret-Token` against `TELEGRAM_WEBHOOK_SECRET`.
4. **Admin Authentication**:
   - `/admin` validates `ADMIN_EMAIL` + `ADMIN_PASSWORD` in Next.js using `crypto.timingSafeEqual`, issues an `httpOnly`, `sameSite=lax` HMAC cookie (`secure: isHttps` so localhost HTTP `next start` works alongside HTTPS production), and forwards `X-Admin-Token` server-side from `/api/admin/*` routes to FastAPI.
5. **JWT Clock Skew**: Supabase JWT verification (`backend/app/core/security.py`) includes `leeway=300` to tolerate minor host vs Supabase server clock drift.
6. **Telegram HTTP/2 Bug Fix**: `TelegramClient` explicitly uses `http2=False` and recreates the `AsyncClient` on transport error to prevent `ConnectionInputs.RECV_WINDOW_UPDATE in state ConnectionState.CLOSED` during 20s long-polling.

---

## 5. Environment Variables Reference

### Frontend (`.env.local` — see `.env.example`)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_FLW_MODE`
- Server-only: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_ACCESS_TOKEN`, `FLOW_NOTIFY_EMAIL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`

### Backend (`backend/.env` — see `backend/.env.example`)
- Supabase: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (optional admin key), `FLOW_DB_RPC_SECRET`
- App & Admin: `ENVIRONMENT`, `ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`, `ADMIN_ACCESS_TOKEN`
- Gmail: `FLOW_NOTIFY_EMAIL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`
- Flutterwave: `FLW_MODE` (`test` | `live`), `FLW_PAYMENT_OPTIONS`, `FLW_TEST_*` keys & plan IDs (`MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `ANNUALLY`), `FLW_LIVE_*` keys & plan IDs
- Telegram: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_CHAT_ID`, `TELEGRAM_MODE` (`polling` | `webhook`), `TELEGRAM_WEBHOOK_URL`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_TOKEN_TTL_SECONDS`, `TELEGRAM_EXPIRY_WARNING_HOURS`, `TELEGRAM_EXPIRY_SWEEP_INTERVAL_SECONDS`

---

## 6. Render Free + Vercel Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for the exact Render Blueprint, Vercel environment, Flutterwave test/live and Telegram webhook steps.

- Production frontend: `https://flow-snowy-five.vercel.app`.
- Root `render.yaml` creates a free Docker backend using `backend/` as context and `/health` as health check. Enter secrets in Render, never GitHub.
- Docker uses Python 3.12 and one Uvicorn worker to avoid duplicate in-process schedulers.
- Render starts with `FLW_MODE=test` and `TELEGRAM_MODE=webhook`; webhook registration remains the explicit admin **Set Webhook** action.
- Telegram production webhook calls and registration require `TELEGRAM_WEBHOOK_SECRET`. Stop local polling before registering, since local polling deletes existing webhooks.
- Keep the same `ADMIN_ACCESS_TOKEN` on Vercel and Render, and the existing `FLOW_DB_RPC_SECRET` matching Supabase.
- Render Free sleeps when idle, pausing automatic expiry checks, and blocks Gmail SMTP. This setup does not guarantee timely removal or backend email delivery.
- Deployment code preparation does not mean provider configuration or live integration verification has been completed.



## 7. Local Commands & Current Project Status

### Start Locally
```powershell
# Terminal 1 — FastAPI Backend + Telegram Polling + Expiry Scheduler
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Next.js Frontend
npm run dev
# (or npm run build; npx next start -H 127.0.0.1 -p 3000)
```

### Current State & Immediate Next Actions for Admin / Future Agent
- **Already Verified Working:**
  - Supabase Auth signup (Email Confirmation disabled -> immediate sessions), onboarding (`ORD-1001+`), Flutterwave Test Mode checkout initialization + payment verification, admin Finance overview/exports, and Telegram bot activation claim (`wonderful267` linked on `ORD-1003`).
  - Telegram HTTP/1.1 polling fix applied and `/dashboard` auto-sync + auto-invite generation implemented.
- **To Finish Connecting Your Private Telegram Group/Channel:**
  1. Add **`@flowcommunitybot`** as an **Administrator** to your private Telegram group or channel with **Invite Users via Link** and **Ban Users** enabled.
  2. Type `/bind` inside that group (or forward a post from your private channel to `@flowcommunitybot`), OR enter its `-100...` Chat ID in **`/admin` -> Telegram Bot Control**.
  3. Saving the chat ID in `/admin` automatically generates and sends pending invite links to already-linked active members (such as `wonderful267`) and surfaces **Join Private Telegram Community** right on `/dashboard`.
- **Production Deployment Checklist (When Deploying Online):**
  1. Set `ENVIRONMENT=production`, `ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`, strong `ADMIN_ACCESS_TOKEN` / `ADMIN_PASSWORD`, and `SUPABASE_SECRET_KEY`.
  2. When ready for real Naira charges, paste live keys & live Flutterwave plan IDs into `FLW_LIVE_*` in `backend/.env`, set `FLW_MODE=live`, set `FLW_LIVE_WEBHOOK_HASH`, and register `https://<api-domain>/api/v1/payments/flutterwave/webhook` in Flutterwave Settings.
  3. Set `TELEGRAM_MODE=webhook` and register `https://<api-domain>/api/v1/telegram/webhook` via `/admin -> Telegram Bot Control -> Set Webhook` (sends `TELEGRAM_WEBHOOK_SECRET`).
  4. Enable **Leaked Password Protection** in Supabase Auth Security settings.
