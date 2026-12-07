# Cockpit

Your business cockpit for freelancers and small studios: projects, a daily task board and your finances, in one fast and clean web app. It runs on your own free accounts, so your data stays yours.

![Cockpit, Finances page](docs/finances.png)

- **Overview**: a dashboard (tasks due today, revenue this month and your goal, money still to collect, hours tracked this week, the next deadlines), your active projects and a task board in 4 columns (To do, In progress, Blocked, Done). Drag cards to move or reorder them; search and filter the board by client, project, priority or due date. Done tasks disappear from the board after a week (they stay saved).
- **Tasks**: priority (low, medium, high), a checklist inside each task, due dates highlighted when they are today or late, and a timer you start from the card.
- **Projects**: one page per project with a brief (context, goal, deliverables, out of scope), a dated journal (calls, decisions, notes), its budget, revenue, costs, margin, tracked time and what you earn per hour.
- **Time tracking**: start and stop a timer on a task or a project (it keeps running if you close the tab), or log time by hand ("1h30", "45m").
- **Finances**: revenue, direct costs, overheads and margin for one month, 3 months, 12 months or all time, unpaid invoices with their due dates, and profitability per project. Subscriptions, retainers and contractors are entered once and counted every month automatically.
- **Fast to use**: Ctrl + K (⌘ K on a Mac) searches everything and runs actions; N creates a task, P a project, / searches the board, G then O / P / F / D switches pages. Deletes show a notification with Undo.
- **English and French**: switch with EN / FR at the top right (remembered on each device).
- **Clients, taxes and wealth**: per-client analytics with contacts, micro-entreprise taxes (gross / net), and a Wealth tab for Trade Republic, Moroccan stocks and OPCVM, and real estate.
- **Light and dark themes**: a clean black and white look. Follows your device by default; switch Light / Dark / System at the bottom of the sidebar (the sun / moon button on phones).
- **Data & profile**: your name, photo and currency, your clients and their colours, transactions, recurring items, and a backup file you can download.

![Cockpit, task board](docs/tasks.png)

**No coding needed to install it.** You follow 6 steps, mostly copy and paste, and about 15 minutes later you have your own Cockpit online at an address like `https://your-name-cockpit.vercel.app`, that only you can open.

---

## What you need

- A computer and about 15 minutes.
- An email address you can open right now (the login link is sent there).
- Three free accounts, created in Step 1: **GitHub** (stores your copy of the code), **Supabase** (your database and login), **Vercel** (puts the site online). The free plans are enough; you will not be asked for a credit card for this. (Vercel's free Hobby plan is meant for personal, non-commercial use: check [their terms](https://vercel.com/docs/limits/fair-use-guidelines) for your case.)

Tip: open this page in one browser tab and do each step in another tab.

---

## Step 1. Create your three accounts

1. **GitHub**: go to [github.com/signup](https://github.com/signup) and create an account (skip this if you already have one).
2. **Supabase**: go to [supabase.com](https://supabase.com), click **Start your project**, and choose **Continue with GitHub**.
   Important: the email of this Supabase account is the one you will use to log in to Cockpit (see Troubleshooting).
3. **Vercel**: go to [vercel.com/signup](https://vercel.com/signup), choose the free **Hobby** plan, and choose **Continue with GitHub**.

---

## Step 2. Create your database (Supabase)

### 2.1 Create a project

1. If Supabase first asks you to create an **organization**: give it any name (your name is fine), keep the **Free** plan, and confirm.
2. Click **New project**.
3. Fill in:
   - **Project name**: `cockpit` (or anything you like).
   - **Database password**: click **Generate a password**, then copy it somewhere safe (a password manager). You will not need it for the steps below.
   - **Region**: the one closest to you.
   - Leave every other option as it is (the Data API must stay enabled).
4. Click **Create new project** and wait 1 to 2 minutes until the dashboard is ready.

### 2.2 Create the tables (one copy and paste)

1. Open the file [`supabase/setup.sql`](https://github.com/CobraAl/business-cockpit/blob/main/supabase/setup.sql) in a new tab.
2. Click the **Copy raw file** button (the two-squares icon at the top right of the file). The whole file is now copied.
3. Back in Supabase, click **SQL Editor** in the left sidebar, then **+** / **New query** to open an empty editor.
4. Paste (Ctrl+V on Windows, Cmd+V on Mac), then click **Run** at the bottom right.
5. If Supabase shows a warning about a "destructive operation", click **Run this query**: it is expected and safe on a new project (the script replaces its own security rules once).
6. You should see **Success. No rows returned**. Your database is ready: 8 tables, each one locked so that every user only ever sees their own rows.

Run it only once. If you see `already exists`, it was already done: nothing to do, go on.

### 2.3 Copy your two keys

You need two values. Keep them in a note for Step 3.

1. Click the **Connect** button at the top of your Supabase project.
2. Copy:
   - the **Project URL**, which looks like `https://abcdefghijkl.supabase.co`;
   - the **Publishable key**, which starts with `sb_publishable_`.

   Copy only the values themselves. If Supabase shows them as lines like `VITE_SUPABASE_URL=https://...`, copy just the part after the `=` sign: the URL starts with `https://` and ends with `.supabase.co`.

If you don't see them there: the URL is under **Project Settings → Data API**, and the key under **Project Settings → API Keys**. (If you only find an older **anon** key, starting with `eyJ`, it works too.)

Never use the **secret** or **service_role** key here: it bypasses every security rule.

---

## Step 3. Put your Cockpit online (Vercel)

1. Click this button:

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FCobraAl%2Fbusiness-cockpit&project-name=cockpit&repository-name=cockpit&env=VITE_SUPABASE_URL,VITE_SUPABASE_PUBLISHABLE_KEY&envDescription=Your%20Supabase%20Project%20URL%20and%20Publishable%20key%20(Step%202.3%20of%20the%20README)&envLink=https%3A%2F%2Fgithub.com%2FCobraAl/business-cockpit%23readme)

2. Vercel asks where to create your copy of the code: pick your GitHub account. Keep the repository **private** if Vercel offers the choice. Then click **Create**.
3. Vercel asks for two **Environment Variables**. Paste your two values from Step 2.3:
   - `VITE_SUPABASE_URL` → your **Project URL**
   - `VITE_SUPABASE_PUBLISHABLE_KEY` → your **Publishable key**

   Check there is no space before or after each value.
4. Click **Deploy** and wait about a minute, until you see the congratulations screen.
5. Click **Continue to Dashboard**. Your site address is shown under **Domains**, for example `https://cockpit-abc123.vercel.app`. Copy it.

---

## Step 4. Tell Supabase your site address

Without this, the login link would send you to the wrong place.

1. In Supabase, go to **Authentication → URL Configuration**.
2. **Site URL**: paste your Vercel address (for example `https://cockpit-abc123.vercel.app`), then click **Save**. It must start with `https://` (type it in front if Vercel showed the address without it) and must not end with a `/`.
3. **Redirect URLs**: click **Add URL**, paste the same address, then save.

---

## Step 5. Log in

1. Open your Vercel address. You see the **Sign in** page.
2. Type the email address of your Supabase account and click **Send me the link**.
3. Open the email from Supabase (subject "Confirm Your Signup" the first time, "Your Magic Link" afterwards) and click the link.
4. You are in Cockpit. Bookmark the page: next time you will already be logged in.

---

## Step 6. Lock the door

Your data is already private: nobody else can read it. This last step stops strangers from creating their own empty accounts on your Supabase project.

1. In Supabase, go to **Authentication → Sign In / Providers**.
2. Turn off **Allow new users to sign up**, then save.

Done. 🎉

---

## First steps in Cockpit

- **Data & profile → Profile**: your name, photo and currency.
- **Data & profile → Clients**: add your clients and pick a colour for each. Tasks and projects take that colour.
- **Overview**: add tasks with **+ Add a task**, drag them between columns. Add a project with **+ New project** (on the Projects page, or in **Active projects** on the Overview).
- **Finances**: add revenue and costs in **Data & profile** (one-off transactions, or subscriptions and recurring items once), then read the figures here.
- Want to look around first? **Data & profile → Backup → Load demo data** fills the app with an example. It **replaces** what you entered, so do it before adding your own data, then **Clear everything** when you are done exploring.
- **Data & profile → Backup → Export (.json)** downloads a copy of all your data. Do it from time to time.

---

## Troubleshooting

**The login email doesn't arrive.**
Check your spam folder. Until you plug in an email provider, Supabase only sends login emails to the email address of your Supabase account, and at most 2 emails per hour. So use that exact address, and if you asked for several links, wait an hour and try again.

Your data belongs to the address you first logged in with. Another address would be a separate, empty account (and after Step 6 it is refused with "This address doesn't have access to Cockpit").

**The site shows "Setup problem", or a blank white page.**
One of the two Vercel variables has a wrong value: usually the whole `NAME=value` line was pasted instead of just the value, or the two values were swapped. In Vercel, open your project → **Settings → Environment Variables**, fix the values (Step 2.3 and Step 3), then go to **Deployments**, click **⋯** on the latest one and choose **Redeploy**.

**The link in the email opens `localhost` or a page that doesn't load.**
Step 4 is missing or has a typo. Fix it, then ask for a new link (the old one is used up).

**The link says it is invalid or has expired.**
Links work once and for a limited time. Ask for a new one and click it within a few minutes.

**There is no Sign in page, and what I enter disappears when I open the site on another device.**
The two Vercel variables are missing or misspelled, so the app is saving in your browser only. In Vercel, open your project → **Settings → Environment Variables**, fix the names and values (Step 3), then go to **Deployments**, click **⋯** on the latest one and choose **Redeploy**. The variables are only read when the site is built, so the redeploy is needed.

**"Couldn't load your data" right after your first login.**
The tables are missing: Step 2.2 was not run, or was run on another Supabase project than the one whose keys you used. Run it on the right project, then click **Try again**.

**"The database rejected your last change".**
That one change was refused (for example, the item was deleted or changed on another device at the same time). Click **Reload**: everything already saved is still there.

**After some days without using it: "Offline" or "Couldn't load your data", and no login email.**
Free Supabase projects are paused after about a week without activity (Supabase emails you before). Open your project on [supabase.com](https://supabase.com) and click the button to restore or resume it, wait a couple of minutes, then reload your Cockpit. Using Cockpit regularly keeps the project awake.

---

## Updating your Cockpit

When a new version needs new database tables or columns, it ships a new file in `supabase/migrations/`. Run it **before** pushing (or merging) the new code:

1. In Supabase, open **SQL Editor → New query**.
2. Paste the new migration file (for this version: `supabase/migrations/20261002120000_features.sql`) and click **Run**. It only adds things: your data is not touched, and running it twice is harmless.
3. Push the code. Vercel redeploys in about a minute.

If you push first, the app shows a "One database update to run" screen with the same instructions until the migration is done.

---

## Make it yours

Your copy of the code is in your GitHub account, and every change you push to it goes online automatically (Vercel rebuilds the site in about a minute).

The colours and fonts are set once, as tokens at the top of the "v6" section of `src/index.css`: change a value there and the whole app follows, in light and dark mode.

Where things live, if you want to look yourself:

| What | Where |
| --- | --- |
| App name | the `Cockpit` text in `index.html`, `src/App.tsx` and `src/pages/LoginPage.tsx` |
| Logo | `public/logo.svg` and `public/favicon.svg`. If your logo is not the same shape, adjust the ratio in `BrandMark` (`src/components/ui.tsx`) |
| Colours, spacing | Theme tokens at the top of `src/index.css` (each one is `light-dark(light value, dark value)`). Overall size: the `html { font-size: clamp(...) }` rule in the same file |
| Finance categories | `CATEGORIES` in `src/lib/constants.ts` |
| Names shown for statuses, task columns, journal entry types | `src/lib/constants.ts` (labels only) |
| Currencies offered, date and number format | `CURRENCIES` and `LOCALE` in `src/lib/constants.ts` |

Renaming a label is safe. Adding or removing a project status, task column or journal entry type also needs `src/types.ts` and a database change (a new file in `supabase/migrations/`), because the database only accepts the known values.

---

## Assistant (optional)

A chat panel (the **Assistant** button, bottom right) that answers questions about your data and does tasks for you:

- **Ask**: "How much did I earn this month?", "Which client brings me the most?", "What's still unpaid?",
  "When did I last work on the booking app?", "How many hours this week?", "What do my subscriptions cost per year?"
- **Do**: add revenue or a cost, mark an invoice as paid, add or cancel a subscription, add a task, move a task to Done,
  log time, add a note to a project journal. Each action shows a card with the details: **nothing is saved until you click Confirm**,
  and the toast that follows has an Undo button. The assistant cannot delete anything.

To turn it on:

1. Create an API key on [platform.openai.com](https://platform.openai.com) (API billing is separate from a ChatGPT subscription;
   add a few dollars of credit and set a monthly limit).
2. In the database, run `supabase/migrations/20261103120000_assistant_usage.sql` (daily message limits).
3. In Vercel, add the environment variable `OPENAI_API_KEY`, then redeploy. Optional: `OPENAI_MODEL` (default `gpt-4o-mini`).

How it works: `api/assistant.ts` checks your Supabase session, counts the message (300 per day per user), and streams the
conversation to OpenAI with the list of tools (`src/assistant/schema.ts`). The tools run **in your browser** on the data
Cockpit has already loaded (`src/assistant/run.ts`), with the same calculations as the rest of the app; actions go through the
same save as any edit. Only the question and the results the tools return are sent to OpenAI, never your whole database.
For local development, put `OPENAI_API_KEY` in `.env.local` (without the `VITE_` prefix, so it never reaches the browser).

## VAT, reminders and ceilings

**VAT (Taxes › VAT).** By default Cockpit works out when VAT starts from your turnover received: the day it goes over the
higher franchise threshold of the year (41 250 € for services, cut in proportion to your days of activity the year you start),
invoices for work from that day carry VAT (earlier invoices stay at 0, even if paid later), and the VAT is due when the money comes in; from 1 January if last year's turnover was over it. You can also
switch to a date set by hand. From the start date, every business revenue line gets VAT on top (20 % by default). Amounts
in Cockpit stay **excl. tax** (that is what URSSAF and the ceilings count); the edit form of a revenue line shows excl. tax,
VAT and incl. tax, and lets one line have its own rate (0 % for a client abroad). The VAT tab lists your returns:

- 2026: one yearly **CA12**, due **4 May 2027**, with no instalments the first year;
- from 2027 the régime simplifié is abolished: a **CA3 every quarter** (or every month), due mid-month after the period on
  the day shown in your espace professionnel (set it in the VAT settings; 19 by default).

With "When paid (services)", VAT counts once the invoice is marked paid, like URSSAF.

**Reminders.** The bell (top right) and the *Admin to do* card on the Overview list what needs you: URSSAF declarations
(from the 1st of the month after the period, with the deadline moved to the next working day: Q4 2026 is due 1 Feb 2027),
VAT returns, unpaid invoices (from their due date, or after the payment term of the settings), other taxes two weeks before
their due date, the income tax return in spring, and the ceilings. A reminder comes back every 7 days (configurable) until
you mark it paid or done, then 3 days and 1 day before the deadline, on the day, and every week once late.

**Ceilings.** Taxes › Business shows your turnover against the micro-entreprise ceiling (83 600 € for services, 203 100 €
for sales, 2026–2028) and the VAT franchise thresholds (37 500 € / 41 250 € for services), cut in proportion the year you
start, with the year-end pace. You get a reminder at 80, 90 and 100 %.

**Invoiced vs cashed in.** A revenue line has its invoice date and, once paid, the day the money arrived (**Cashed in on**,
in its edit form; *Mark paid* sets today). Finances shows two wallets for the period: **Invoiced** (by invoice date, paid or
not) and **Cashed in** (by the day the money arrived), each with excl. tax, VAT, incl. tax, URSSAF, CFP, income tax and net.
URSSAF periods, VAT on services and the ceilings use the cash date. Run `supabase/migrations/20261206180000_entries_paid_on.sql`.

**Finances, business year.** The page opens on the year: invoiced, cashed in, still to receive and net in your pocket;
every invoice on one line (month of work → invoice sent → money received, with the delay); money in per month, one colour
per invoice; URSSAF by quarter and VAT. Revenue lines with the same invoice number ("Facture 202604-12 …") are one invoice,
and **Month of work** (in the edit form) keeps a June invoice issued on 30 July in June. The analysis by month or quarter
(expenses, margins, transactions) is folded below. Run `supabase/migrations/20261207200000_entries_work_month.sql`.

**Calculator.** Finances has a simulator (excl. tax ↔ incl. tax ↔ net in your pocket, or day rate × days) and a plain
calculator ("1000 + 20%" works like on a pocket calculator), next to the new charts.

To turn it on:

1. In the database, run `supabase/migrations/20261206120000_vat_reminders.sql` (VAT columns and the `reminders` table).
2. Reminders by **email** (optional, the app reminders work without it): create a free account on [resend.com](https://resend.com)
   and an API key. In Vercel → Settings → Environment Variables, add:
   - `RESEND_API_KEY`: the Resend key;
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API Keys → **secret** key (server only, never with a `VITE_` prefix);
   - `CRON_SECRET`: any long random string (Vercel sends it to the daily job);
   - optional `NOTIFY_FROM` (e.g. `Cockpit <cockpit@your-domain.com>` once your domain is verified in Resend; without it, Resend's
     test sender only delivers to the email of your Resend account), `NOTIFY_LANG` (`fr` by default), `APP_URL`.
3. Redeploy. `vercel.json` runs `api/reminders.ts` every day at 07:00 UTC (8:00 in Paris in winter). In Taxes › Business →
   *Reminders & notifications*, click **Send a test email**.

## For developers

Requirements: Node.js 22.12 or later.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (task ordering, VAT, deadlines, reminders, calculator)
npm run build
```

- Without a `.env.local` file the app runs on `localStorage` only, with no login: handy to try things.
- With your database: copy `.env.example` to `.env.local` and fill in the two values (never commit it). Add `http://localhost:5173` to the Redirect URLs in Supabase (Step 4).
- Database changes: add a migration in `supabase/migrations/`, then apply it either by pasting it into the SQL Editor and clicking **Run**, or with the [Supabase CLI](https://supabase.com/docs/guides/cli) (`supabase link --project-ref <ref>`, then `supabase db push`). `supabase/setup.sql` is all the existing migrations in one file. If you installed with it and then switch to the CLI, first mark those migrations as applied, or `db push` will try to run them again: `supabase migration repair --status applied <version>` for each file name's leading number in `supabase/migrations/`.

How it is built: Vite, React 19 and TypeScript, plain CSS, Supabase (Postgres, magic-link auth, row-level security).

- `src/lib/store.ts`: the `Repository` interface, the local storage version, data validation (`normalize`) and the `useAppData` hook (debounced saves, retry, sync status).
- `src/lib/remote.ts`: the Supabase version. Each save is compared with what the database holds and only the changed fields are sent, so two devices editing different things don't overwrite each other.
- `supabase/migrations/`: tables, row-level security, triggers.
- `.e2e/sync.test.ts`: checks the sync layer against a real Supabase project with throwaway users that it creates and deletes. It needs `VITE_SUPABASE_URL`, `PUB` (publishable key) and `SUPABASE_SECRET` (secret / service role key) in the environment. Never commit the secret key, and run it on a test project.

---

## License

MIT: use it, change it, share it. See [`LICENSE`](LICENSE).
