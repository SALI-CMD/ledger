# TripLedger — Travel Expense Manager

TripLedger is a monochrome, mobile-first travel expense management PWA built with **React, TypeScript, Vite, Tailwind CSS, Vercel Functions, and Supabase**, featuring **passwordless mobile-number-only authentication** powered by **inbound-only WhatsApp Cloud API verification**, two-avatar Profile Setup, equal shared-expense splitting, preserved trip invitations, and real-time multi-device sync.

---

## Passwordless Authentication Flow

1. **Enter Mobile Number (`AuthScreen`)**:
   - Single mobile-number screen defaulting to **India (`+91`)** using `libphonenumber-js` for strict E.164 validation (no email input, password input, email confirmation, or forgot-password step in the normal flow).
2. **Continue with WhatsApp (Pre-Login Pending Auth Session)**:
   - `POST /api/auth/whatsapp/challenge` creates a cryptographically random 128-bit single-use challenge (`VERIFY TL-<32HEX>`), stores only its HMAC-SHA256 hash (`code_hash`) and normalized `phone_e164_hash` in Postgres with a 10-minute expiry, and binds the pending session to an `HttpOnly; SameSite=Lax` signed cookie (`tl_wa_session`) plus a separate `Authorization: Bearer <statusToken>`.
3. **User Sends Inbound Message Manually**:
   - Opens `https://wa.me/<business>?text=VERIFY%20TL-...` in WhatsApp so the user taps **Send**. **Zero outbound WhatsApp OTP messages or automatic replies are ever sent.**
4. **Server Verification & Session Issuance (`POST /webhook/whatsapp` -> `POST /api/auth/whatsapp/complete`)**:
   - Meta webhook checks raw-byte `X-Hub-Signature-256`, `META_WABA_ID`, and `META_PHONE_NUMBER_ID`, deduplicates by `message.id` (`wamid`), and verifies that Meta supplied the actual sender phone matching the challenge phone hash.
   - **Hidden Sender / BSUID Rule**: Never treats a BSUID (`from_user_id` / `contacts[].user_id`) as a verified phone number and blocks unverified registration when the sender phone is hidden (`hidden_sender`), requiring independent SMS OTP verification (`/api/auth/whatsapp/fallback-confirm`) instead.
   - Client polls `/api/auth/whatsapp/status` every 3 seconds; on `verified`, `/api/auth/whatsapp/complete` consumes the challenge once:
     - **Existing account**: securely authenticates that account (via Supabase Admin `generateLink({ type: 'magiclink' })` + `verifyOtp({ token_hash, type: 'magiclink' })`) and opens the dashboard directly.
     - **New user**: creates a confirmed phone account and opens **Profile Setup** (two avatars, Full Name, Unique Username), then opens the dashboard (and auto-joins any preserved trip invitation).

---

## Existing Account Migration Process

Before disabling legacy email/password sign-in (`VITE_DISABLE_LEGACY_MIGRATION=true`):
1. Migrations `016`–`018` preserve all existing `public.users`, `trips`, `members`, `contributions`, `expenses`, `settlements`, `trip_invitations`, and `activity_logs` records.
2. Users with an existing verified phone are authenticated automatically by mobile number.
3. Existing unmigrated email accounts use **Existing email user? Migrate to WhatsApp sign-in** (`POST /api/auth/whatsapp/migrate-legacy`) to prove legacy ownership once, link their verified WhatsApp number permanently (`phone_verified = true`, `legacy_migrated_at = NOW()`), and reject further password login for that migrated account.
4. Database `RESTRICTIVE` RLS policies (`is_phone_verified_user()`) and trigger `trg_protect_user_phone_verification` enforce server/DB verification status—user-editable `user_metadata` and `localStorage` are never trusted as proof of phone verification.

---

## Meta WhatsApp Cloud API Setup & Environment Variables

1. Create a **Business** app in [Meta for Developers](https://developers.facebook.com/), add **WhatsApp**, and collect `META_APP_SECRET`, `META_WABA_ID`, `META_PHONE_NUMBER_ID`, and `WHATSAPP_BUSINESS_E164`.
2. Configure all variables from `.env.example` in **Vercel Project Settings -> Environment Variables**:
   - **Frontend (Public)**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (backward-compatible with `VITE_SUPABASE_ANON_KEY`)
   - **Backend (Server-Only)**: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (backward-compatible with `SUPABASE_SERVICE_ROLE_KEY`), `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_WABA_ID`, `META_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_E164`, `WHATSAPP_CHALLENGE_HMAC_SECRET`
3. Apply migrations `001`–`018` in Supabase (or run `supabase/setup_all.sql`).
4. In Meta Dashboard -> **WhatsApp > Configuration > Webhook**, set Callback URL `https://tripledgerbysali.vercel.app/webhook/whatsapp`, Verify Token `META_WEBHOOK_VERIFY_TOKEN`, click **Verify and save**, and subscribe to **`messages`**.
5. Optional BSUID fallback: enable an SMS provider under **Supabase -> Authentication -> Providers -> Phone**.

---

## Cost Scope & Limitations

- **Cost Scope (Post-July 2025 Meta Pricing)**: Inbound user-initiated messages carry no outbound template/conversation fee when no auto-reply is sent (within Meta's per-message rules and 1,000 free monthly service messages per business number). Hosting, database, business phone fees, and SMS fallback messages can still incur charges.
- **Limitations**: Proves control of a visible-phone WhatsApp account at sign-in time, not KYC identity; prepaid/burner SIMs or VoIP WhatsApp accounts are not inherently prevented.

---

## Development & Testing

```bash
npm install
npm test
npm run build
```
