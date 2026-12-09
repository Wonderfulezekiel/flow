# Deploy Flow: Render Free + Vercel

Frontend: **https://flow-snowy-five.vercel.app**
Repository: **https://github.com/Wonderfulezekiel/flow**

## 1. Deploy the backend on Render

1. Make sure the deployment changes are merged into the GitHub branch you deploy (normally `main`).
2. In Render, choose **New → Blueprint**, connect this repository, select that branch, and use the root `render.yaml`.
3. Confirm **Free** for `flow-api`. Enter the prompted values from your existing backend configuration:
   - `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`
   - `FLOW_DB_RPC_SECRET`: use the **existing** secret matching your Supabase RPCs; do not generate a different one.
   - `ADMIN_ACCESS_TOKEN`: must be identical to Vercel's server-only value.
   - `FLW_TEST_SECRET_KEY`
   - `FLW_TEST_WEBHOOK_HASH`: a private random value also entered in Flutterwave test webhook settings.
   - `TELEGRAM_BOT_TOKEN`
4. Deploy. Render generates `TELEGRAM_WEBHOOK_SECRET` automatically. Keep it private.
5. Copy the actual backend URL, for example `https://flow-api-xxxx.onrender.com`. Visit `<BACKEND_URL>/health`; it should return a successful response.

The Blueprint sets the production frontend/CORS URL, port 8000, test payments and Telegram webhook mode. If creating a Web Service manually instead, use Docker, `backend/Dockerfile`, Docker context `backend`, Free plan, `/health`, and the same environment variables.

Your existing Supabase database is reused. This deployment does **not** create tables or replace RPC secrets.

## 2. Connect Vercel

In your existing Vercel project's **Settings → Environment Variables**, set these for **Production**:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Actual Render backend URL, with no trailing slash |
| `NEXT_PUBLIC_SUPABASE_URL` | Existing Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Existing public/publishable key |
| `NEXT_PUBLIC_FLW_MODE` | `test` initially |
| `ADMIN_EMAIL` | Your admin login email |
| `ADMIN_PASSWORD` | Your strong admin password |
| `ADMIN_ACCESS_TOKEN` | Exactly the same value as Render |

**Redeploy Vercel after changing these variables.** `NEXT_PUBLIC_*` values are embedded at build time. Never put backend secrets in a `NEXT_PUBLIC_*` variable. Use the production domain, not arbitrary preview deployments, for checkout and CORS.

In Supabase **Authentication → URL Configuration**, set Site URL to `https://flow-snowy-five.vercel.app` and allow the required redirects under that domain. Preserve the working signup/email-confirmation setting.

## 3. Telegram webhook: one-time setup

1. **Stop the locally running backend/polling bot first.** Local polling deletes existing webhooks and can undo production registration. Only run one deployment of this bot.
2. In Render Environment, add `TELEGRAM_WEBHOOK_URL=<BACKEND_URL>/api/v1/telegram/webhook`. Keep `TELEGRAM_MODE=webhook` and the generated `TELEGRAM_WEBHOOK_SECRET`.
3. Open `https://flow-snowy-five.vercel.app/admin`, sign in, and open **Telegram Bot Control**.
4. Enter `<BACKEND_URL>/api/v1/telegram/webhook` in the webhook field and click **Set Webhook**. The backend securely sends the secret to Telegram; you do not need to paste the bot token into a URL.
5. Keep the bot an administrator in the private group/channel with invite and ban permissions. If the community is already bound in Supabase, that state persists. Otherwise save its chat ID in the admin control center.
6. Send `/status` to the bot and test activation/join with an active member. Check the admin webhook status and Render logs if replies are delayed.

Setting `TELEGRAM_WEBHOOK_URL` alone does not register the webhook: the admin action does. Repeat that action if the backend URL or webhook secret changes. Do not click Delete Webhook while production webhook mode is active.

## 4. Flutterwave: test first, then switch live

### Bank transfer and manual renewal

Flow checkouts request the selected method only: bank transfer by default, with card as a separate choice. They do **not** attach a recurring `payment_plan`, even when legacy plan-ID variables are populated. These are one-time fixed-duration membership purchases, not automatic card subscriptions.

Confirm NGN bank transfer is enabled in the Flutterwave **live** merchant dashboard and dashboard-managed options do not override request options. Availability depends on the provider/account; requesting transfer cannot enable an unsupported channel. Use a fresh checkout after configuration changes. Backend environment changes require a restart/redeploy; frontend mode labels do not control charges.

Before deploying the renewal-aware backend, review and apply `supabase/migrations/202612100001_membership_renewal.sql` using your normal migration process. It adds a server-only payment-attempt ledger and replaces payment/expiry RPCs without changing RPC secrets. **Do not deploy this backend against the old RPCs.** Existing successful payments remain intact; older unconfirmed checkout links must be freshly initialized after migration. Verified renewals extend once from the later of current expiry and payment time, retaining the existing 30-days-per-month policy.

Creating the local migration does not update Supabase. Applying it requires separate approval. Validate in an isolated database before production, including duplicate callbacks, concurrent and expired renewals, and owner/reference mismatches.

### Online test setup

In Flutterwave **test-mode** webhook settings, register:

`<BACKEND_URL>/api/v1/payments/flutterwave/webhook`

Set its secret hash to exactly Render's `FLW_TEST_WEBHOOK_HASH`. Use `FLW_MODE=test` in Render and `NEXT_PUBLIC_FLW_MODE=test` in Vercel. Complete a test checkout and confirm the dashboard becomes active. Payment redirects use the configured Vercel frontend URL.

### When ready to accept real money

1. Complete Flutterwave's live-account approval/verification.
2. Add `FLW_LIVE_SECRET_KEY` and a strong `FLW_LIVE_WEBHOOK_HASH` in **Render Environment**, never GitHub. The current Standard Checkout integration uses the server secret key; public/encryption keys and payment-plan IDs are not required by its current checkout code. Membership prices/durations remain in Supabase.
3. In Flutterwave **live-mode** settings, register the same payment webhook URL and set the matching live secret hash. Test and live dashboard settings are separate.
4. Set `FLW_MODE=live` in Render and let it redeploy.
5. Set `NEXT_PUBLIC_FLW_MODE=live` in Vercel and redeploy it as well. The backend switch controls actual charges; the frontend switch controls its mode display.
6. Deliberately test one real payment only when you are ready to incur the charge. Confirm membership activation and Telegram admission. Do not delete existing memberships or test records casually.

To return to testing, set both mode variables back to `test` and redeploy. Complete any pending test checkout before switching; transactions from one mode cannot necessarily be verified using the other mode's credentials.

## Render Free limitations

- The service sleeps after inactivity. Cold starts delay requests and webhook responses; provider retries can occur.
- The in-process expiry scheduler **does not run while asleep**. Reminders and Telegram removal are delayed until the process wakes. This is not guaranteed 24/7 membership enforcement.
- Render Free blocks outbound SMTP ports used by Gmail. Current Gmail alerts will not work there. They require an HTTPS email-provider integration or a hosting plan that supports SMTP. Leaving Gmail credentials blank does not fix delivery; do not report emails as verified.
- Free service storage is ephemeral. Memberships and bot state use Supabase, but legacy local signup files are not durable hosting storage.
- One Uvicorn worker avoids duplicate background sweeps inside a single deployment. Do not scale replicas without adding distributed scheduling coordination.

## Final checks

- Render `/health` succeeds.
- Vercel registration/login reaches Render without CORS or localhost requests.
- `/admin` loads members and bot controls with matching admin tokens.
- A test payment activates the correct membership.
- Bot `/status`, single-use activation, and ownership-gated community join work.
- Review provider dashboards and Render logs; never paste secrets into screenshots or commits.
