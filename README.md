# TripLedger — Travel Together. Track Better.

A mobile-first, offline-capable trip fund and expense management web application built for trip organizers to track member contributions, record pooled and personal expenses, monitor category budgets, and share transparent financial settlement reports.

## Key Features

- **Mobile-First Native App Feel**: Deep Emerald (`#134E3D`) & Soft Mint (`#DCEFE5`) design system, Light & Dark modes, fixed 5-tab mobile bottom navigation (`Home`, `Contributions`, `+`, `Expenses`, `Reports`), desktop sidebar, and floating `+` Add Expense button.
- **Integer Minor-Unit Financial Engine**: All amounts are stored and calculated in integer minor units (e.g., paise for INR ₹) with deterministic remainder distribution so splits and settlements never lose a paisa.
- **Per-Member Contributions**: Fast inline editable member contribution amounts with automatic debounced saving and instant total fund calculation.
- **Pooled vs. Personal Expenses**: Record expenses paid from the pooled trip fund or paid personally by a member (tracked separately for reimbursement without double-counting). Supports equal, selected-member, custom amount, and custom percentage splits.
- **Reports, PDF & CSV Exports**: Daily spending charts (Recharts), complete A4 PDF report and 1-page summary PDF (`jsPDF` + `jspdf-autotable`), CSV exports (expenses, contributions, settlements), WhatsApp summary sharing, and password-protected / revocable read-only share links.
- **Offline-First & PWA**: Per-user IndexedDB persistence (`idb`), automatic offline mutation queueing and sync when back online, JSON backup/restore, and installable PWA manifest.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite
- **Styling & UI**: Tailwind CSS v4, Radix UI primitives (Shadcn-style), Lucide Icons
- **Charts**: Recharts
- **Exports**: jsPDF + jsPDF-AutoTable
- **Backend / Auth / Storage**: Supabase (Auth, PostgreSQL with RLS, Storage)
- **Offline & PWA**: IndexedDB (`idb`) + `vite-plugin-pwa`

---

## Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables** (optional for local email sign-in; required for Google OAuth and cloud sync):
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Fill in your Supabase project details:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
   > Never put a Supabase `service_role` secret key in frontend `.env` files.

3. **Run unit tests**:
   ```bash
   npm test
   ```

4. **Start development server**:
   ```bash
   npm run dev
   ```

5. **Production build**:
   ```bash
   npm run build
   ```

---

## Supabase Setup & Database Migrations

1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and run [`supabase/setup_all.sql`](supabase/setup_all.sql).
3. **Phone Authentication (SMS OTP)**:
   - In Supabase Dashboard → **Authentication → Providers**, enable **Phone** and connect an SMS provider (e.g., **Twilio** or **MSG91** for India DLT SMS).
   - Under **Authentication → URL Configuration**, set **Site URL** to `https://ledger-delta-sable.vercel.app` and add Redirect URLs `https://ledger-delta-sable.vercel.app/**` and `http://localhost:5173/**`.

---

## Deployment (Vercel or Netlify)

### Deploy to Vercel
1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import the project in [Vercel](https://vercel.com).
3. Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`.
4. Add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Project Settings.
5. Deploy.

### Deploy to Netlify
1. Import the repository in [Netlify](https://app.netlify.com).
2. Build Command: `npm run build`, Publish Directory: `dist`.
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under Site Configuration → Environment Variables.
4. Deploy.
