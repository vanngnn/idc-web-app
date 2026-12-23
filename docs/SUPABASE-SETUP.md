# Moving the IDC app to Supabase

The app now keeps everything in Supabase:

| What | Where |
| --- | --- |
| Jobs, customers, tasks, expenses, users… | Supabase **Postgres** |
| Receipts and job documents (Tài liệu) | Supabase **Storage**, private buckets `receipts` and `job-files` |
| Sign-in | Supabase **Auth**. People still log in with their usernames and current passwords. |

Your old `data/idc.db` file and the `data/receipts` / `data/job-files` folders are only read once, by the copy step below, and are never changed. Keep them as a backup.

## 1. Install the new packages

```
cd ~/Indochina/"Web App"
npm install
```

## 2. Put your Supabase keys in `.env`

Create a file named `.env` in the Web App folder (copy `.env.example`) and fill in the four values. All four come from your Supabase project:

| `.env` line | Where to find it in Supabase |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Connect** button (top of the project) → App frameworks, or Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API Keys → `anon` `public` (or "publishable") key |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API Keys → `service_role` (or "secret") key. **Keep this private.** |
| `DATABASE_URL` | **Connect** → ORMs (or Connection string) → **Transaction pooler**, port 6543. Replace `[YOUR-PASSWORD]` with your database password. |

`.env` is already in `.gitignore`, so it is never pushed to GitHub. Don't paste these keys into chats or emails.

## 3. Create the tables and storage buckets

```
npm run db:migrate
```

## 4. Copy your existing data into Supabase (once)

Stop the app first (Ctrl+C in the Terminal where `npm run dev` is running) so nothing changes during the copy. Then run:

```
npm run supabase:copy
```

This copies every table and row with the same ids, references and creation dates. Every user gets a Supabase sign-in that keeps their **current password**. Receipts and job documents are uploaded to Storage.

The copy only runs into an empty database, so running it twice can't create duplicates.

## 5. Start the app

```
npm run dev
```

Open http://localhost:3000 and sign in as usual.

## Other commands

| Command | What it does |
| --- | --- |
| `npm run test-accounts` | (Re)creates the test accounts: agency, crewchange, dunnage, spareparts, accountant (password `Test1234`) |
| `npm run reset-password -- <username> <new-password>` | Resets a password from Terminal, e.g. if the admin is locked out |
| `npm run setup` | Only for a brand-new, empty project with no data to copy: creates the tables plus the admin account, departments and customer list |

## Good to know

- **Security:** Supabase's public data API is closed for every table (row-level security with no policies). Only the app's own server can read or write the data. The service-role key must stay on the server, never in browser code.
- **Sign-in addresses:** a username like `dunnage` signs in through Supabase Auth as `dunnage@idc.internal`. That address is never e-mailed; you'll see it under Authentication → Users. Renaming a user in the app updates it automatically.
- **Deactivated users:** deactivating a user in the app also blocks them in Supabase Auth.
- **Files:** receipts, job documents and Trip Account PDFs are all stored in private Supabase Storage buckets. The app does not read or write OneDrive or any local folder.
- **Old files:** `drizzle/` (old SQLite migrations) and `src/lib/session.ts` are no longer used and can be deleted.
