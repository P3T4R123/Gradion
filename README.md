# Gradion

Gradion is a self-hosted construction management app. Track projects, costs, income, work hours, and worker payments. Build bills of quantities, record completed work, issue progress certificates and invoices, and export reports to Excel or PDF.

Each team runs its own copy of Gradion with a separate Supabase project for its database, accounts, and attachments.

## Screenshots

Screenshots show the English web app running with fictional projects, workers, and transactions.

![Gradion dashboard showing financial totals, project health, and trends](docs/screenshots/dashboard.png)

| Project management | Bill of quantities |
| --- | --- |
| [![Project list with contract values, budgets, and progress](docs/screenshots/projects.png)](docs/screenshots/projects.png) | [![Bill of quantities editor with line items, quantities, and unit prices](docs/screenshots/bill-of-quantities.png)](docs/screenshots/bill-of-quantities.png) |

[Mobile quick entry](docs/screenshots/quick-entry-mobile.png) · [Sign-in screen](docs/screenshots/sign-in.png)

## Install Gradion

### 1. Download the source

Install [Node.js 22 or 24](https://nodejs.org/) and [Git](https://git-scm.com/), then run:

```sh
git clone https://github.com/P3T4R123/Gradion.git
cd Gradion
npm ci
```

You can also download the source ZIP from [GitHub Releases](https://github.com/P3T4R123/Gradion/releases/latest), extract it, and run `npm ci` in the extracted folder.

### 2. Create the database and first admin

1. Create a **new** [Supabase project](https://supabase.com/dashboard). In **SQL Editor**, paste and run the complete [db/install.sql](db/install.sql) file once. It creates the tables, access policies, and private attachment bucket.
2. In **Authentication**, turn off **Allow new users to sign up** and keep anonymous sign-ins disabled. A Gradion admin creates the team's accounts. [Supabase Auth settings](https://supabase.com/docs/guides/auth/general-configuration)
3. Under **Authentication → Users**, choose **Add user → Create new user**. Enter an email and password and select **Auto Confirm User**.
4. In **SQL Editor**, paste [db/first-admin.sql](db/first-admin.sql), replace `admin@example.com` with that user's email, and run the query. It should return one row with the `admin` role.
5. Under **Authentication → URL Configuration**, set **Site URL** to `http://localhost:3000` for local use, or to your installation's HTTPS URL when deploying. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

### 3. Connect and start the web app

Copy the example environment file:

```powershell
Copy-Item .env.example .env.local
```

On macOS or Linux, run `cp .env.example .env.local`. Fill in these values in `.env.local`:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL from the Supabase **Connect** dialog. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable key or legacy `anon` key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key or legacy `service_role` key. Gradion uses it on the server to manage user accounts. |

Keep `SUPABASE_SERVICE_ROLE_KEY` in local or server-side secrets. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

```sh
npm run dev
```

Open [localhost:3000](http://localhost:3000) and sign in with the account you created. If **Settings** is missing, verify that the admin query returned the correct account.

## Your first project

1. In **Settings**, enter your company details, add team accounts, and set their permissions.
2. In **Projects**, create a project. Use **Workers** to add people whose hours and payments you track. Worker records and sign-in accounts are separate.
3. Use **Quick entry** for expenses and hours. You can assign an expense to a project or record it as company overhead.
4. Create a **bill of quantities** manually or download the Excel import template. Record completed quantities in a **progress certificate**, then export it to PDF or create an invoice.
5. Use **Export** and **Accounting export** to download reports. Attachment links in exports require signing in to the same Gradion installation.

## Production

Set the same environment variables before you build. On a Node.js host, run `npm ci`, `npm run build`, and `npm start`. Use HTTPS for internet access. On Vercel, import your own Gradion repository as a Next.js project and set the variables before deploying. The `/api/health` endpoint confirms that the web server responds.

Google sign-in is optional. Configure the provider in Supabase, allow your web app's `/auth/callback` redirect URL, and set `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true`. The [environment template](.env.example) also lists optional OpenClaw and reminder webhook settings.

## Mobile app

- The web app works in mobile browsers. From an HTTPS installation, you can add it to your home screen as a progressive web app.
- The [Expo mobile app](mobile-native/README.md) connects to the same Gradion installation. Its guide covers local development and building an Android APK.

## Development

- `npm run lint` checks the web source.
- `npm run test:unit` runs the unit tests.
- Run `npx playwright install chromium` and `npm run test:e2e` to test the sign-in page and redirects for unauthenticated users.
- `npm run db:install-sql` regenerates the installer from the base schema, migrations in `db/migrations`, and the final self-hosting policies. Use the generated installer on a fresh project.

Gradion is available under the [MIT License](LICENSE). The bundled Noto Sans fonts have their [own license](public/fonts/NotoSans-LICENSE.txt).
