# IDC Task

Internal work-management app for **Indochina Shipping Service & Forwarding**: AGY voyages, OTHER SERVICES customers and trips, jobs, a task board, reports, and user and department administration. It's bilingual (VI/EN) with light and dark themes.

It was rebuilt from the spec in [`docs/SPEC.md`](docs/SPEC.md), which documents every page of the original app.

**Stack:** Next.js 15 (App Router, server actions) · React 19 · TypeScript · Tailwind CSS · Supabase (Postgres via Drizzle ORM + postgres.js, Supabase Auth sign-in, Supabase Storage for files).

> **Setting up or moving from the old SQLite version? See [docs/SUPABASE-SETUP.md](docs/SUPABASE-SETUP.md).**

---

## Quick start (macOS)

Requires **Node.js 20+** (`node -v`).

```bash
cd ~/Indochina/"Web App"
npm install
cp .env.example .env          # then edit .env (see below)
npm run setup                 # creates the Supabase tables + seeds departments, admin, customers, AGY 2027
npm run dev                   # http://localhost:3000
```

Sign in as **admin** with the password from `ADMIN_PASSWORD` in `.env` (default `ChangeMe123`). You'll be asked to change it at first login.

For daily use, run a production build:

```bash
npm run build
npm start                     # listens on 0.0.0.0:3000
```

## Configuration (`.env`)

| Variable | What it does |
|---|---|
| `SESSION_SECRET` | **Required in production.** Long random string used to sign logins (`openssl rand -base64 32`). |
| `ONEDRIVE_ROOT` | Path to the locally synced OneDrive folder that contains the per-year folders. |
| `AGY_DIR_TEMPLATE` | Folder for a year's AGY voyages under the root. Default `AGY {year}`. |
| `CUSTOMERS_DIR_TEMPLATE` | Folder for a year's customers. Default `OTHER SERVICES {year}`. |
| `DEFAULT_YEAR` | Year the AGY and OTHER SERVICES pages open on. Default: the current year. |
| `AGY_PICS` | Comma-separated PIC names for the AGY dropdown. |
| `ADMIN_PASSWORD` | Initial admin password used by `npm run setup`. |
| `COOKIE_SECURE` | Set `true` when served over HTTPS (e.g. through the Cloudflare tunnel). |
| `DATABASE_URL` | Supabase Postgres connection string (transaction pooler). See docs/SUPABASE-SETUP.md. |

### Expected OneDrive layout

```
$ONEDRIVE_ROOT/
├── AGY 2027/
│   ├── AGY27-001 - TAN AN CONFIDENCE/
│   │   └── AGY27-001 - TAN AN CONFIDENCE - TRIP ACCOUNT.pdf
│   └── AGY27-002 - TAN AN FREIGHTER/
└── OTHER SERVICES 2027/
    ├── 05. DUC THO/
    │   └── CC01 - MV EXAMPLE/
    └── NAM PHAT/
```

- **Nhập tàu từ thư mục** creates a voyage for each `AGYyy-nnn - VESSEL` folder that isn't in the database yet.
- **Nhập khách từ thư mục** creates a customer for each `CODE. NAME` (or plain `NAME`) folder.
- **Nhập chuyến từ thư mục**, on a customer page, creates a trip for each `REF - Vessel` sub-folder.

Adjust the templates or the regexes in `src/app/(app)/agy/actions.ts` and `src/app/(app)/customers/actions.ts` if your folders are named differently.

### Opening folders

The 📁 button opens the folder in Finder **only when the browser runs on the server machine** (`localhost`). Anyone using the app through the tunnel gets a **file browser page** (`/files`) instead, which lists the folder and lets them open or download its files. Access to the file browser follows the same permissions as the AGY and OTHER SERVICES pages.

## Sharing it outside the office (Cloudflare tunnel)

```bash
npm run build && npm start
cloudflared tunnel --url http://localhost:3000
```

Set `COOKIE_SECURE=true` and a strong `SESSION_SECRET` first. A quick tunnel gets a new random `*.trycloudflare.com` URL every time it starts. For a fixed address, set up a named tunnel on your own domain.

## Scripts

| Command | |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` / `npm start` | Production build / server |
| `npm run setup` | Create or upgrade the DB and seed starter data (safe to re-run) |
| `npm run reset-password -- <username> <new-password>` | Reset any password from the server (e.g. a locked-out admin) |
| `npm run lint` | Type-check |
| `npm run db:generate` | After editing `src/db/schema.ts`, generate a new migration in `drizzle/` |

Migrations in `drizzle/` are applied automatically when the app starts.

## Permissions

- **Quản trị viên (ADMIN)**: everything, including the Admin pages.
- **Nhân viên (MEMBER)**: per department, `Không có quyền` / `Chỉ xem` / `Toàn quyền`.
  - **AGY** needs Agency *view* to see it and *full* to edit.
  - **OTHER SERVICES** is visible with any department access. Editing needs *full* on Crew change, Dunnage or Spare part.
  - **Jobs and tasks** follow the access level of their department.
  - **Tasks** can also be seen by their assignee, their creator, and anyone added as an extra viewer on the task. Assignees can move their own tasks on the board.

Every change is written to **Nhật ký hoạt động** (the activity log).

## Project layout

```
src/
├── app/
│   ├── login/                 sign-in page + login/logout actions
│   ├── (app)/                 signed-in pages (shared sidebar layout)
│   │   ├── dashboard/ agy/ customers/ jobs/ board/ my-tasks/ reports/ settings/ files/
│   │   └── admin/ users/ departments/ audit-log/
│   └── api/files/             file download endpoint for the file browser
├── actions/                   job + task server actions
├── components/                Shell, Modal, forms, task list, badges
├── db/                        Drizzle schema + connection (auto-migrates)
└── lib/                       auth, i18n, formatting, folders, Trip Account PDF parser, ...
scripts/                       seed.ts, reset-password.ts
drizzle/                       SQL migrations
docs/SPEC.md                   spec of the original app
```

## Things to confirm with the team

These details couldn't be seen in the original app, so they're best guesses:

1. **Trip Account PDF:** `src/lib/tripAccountPdf.ts` uses generic patterns (vessel, port, dates, cargo, the last "TOTAL" amount). Test it on a few real Trip Account PDFs and adjust the regexes.
2. **Balance formula:** `Trip Account − advance − payment 1 − payment 2` (`src/lib/agy.ts`). Confirm the sign convention with Accounting.
3. **"Chờ xác nhận"** is stored as the task status `REVIEW`.
4. **Folder naming templates** (see above).
5. **The task form fields** (title, job, department, status, due date, assignee, extra viewers, description) were designed from scratch, because the original task form wasn't visible.

## IDC Workspace workflow

Use **All Jobs → + AGY** for a new port call. Agency-only work uses that single reference. The Agency register shares the master job's vessel, port, arrival and departure. Assign a client on imported calls before adding services or billing them. Cancel jobs through Edit to retain references and history.

From the master overview, add any number of Crew Change, Dunnage or Spare Parts jobs. Each gets an independent annual sequence based on the server creation year. Service forms inherit the client, vessel and port. Complete or cancel open services before closing the master. The Tasks, Team, Documents, Finance and Activity tabs aggregate visible services. Individual service pages show their own records.

Managers can approve quotes in the shared sales workspace and approve finance entries with full Accounting access. Accountants can post invoices, expenses and settlements with full Accounting access. Administrators can do both. Check the department grants when changing roles. Choosing a role in the user form presets the grants, which remain editable.

**Finance** tracks whole VND. Issued invoices count as revenue and approved expenses count as costs. Receipts and payments reduce the matching open balances. Monthly charts group records by creation month. The separate Trip Account register can contain USD and VND and is excluded from the ledger. Issuing records a status internally. No emails, bank transfers or statutory e-invoices are sent. Store contract URLs with the quotation terms and add HTTPS document links on the job.

**Team Workload** measures concurrent open tasks against the configured capacity, initially 10 per person. Notifications list overdue tasks and tasks due through the next three days. The profile settings control the sidebar badge on this browser. Repeating tasks create a finite series of independent tasks, either seven daily or four weekly.

Run the workflow regression test with a temporary SQLite database using `node --import tsx scripts/test-workspace.cjs`.
