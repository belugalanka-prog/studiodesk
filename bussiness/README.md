# Creative Business Management System

Static HTML/CSS/ES module application backed by Supabase (Auth, Postgres and private Storage), suitable for Vercel static hosting.

## Structure

- `index.html`, `login.html`, `client-login.html`: entry points
- `pages/`: admin and client views
- `assets/css/app.css`: shared responsive styling
- `assets/js/`: Supabase client, auth, data helpers and page controller
- `supabase/schema.sql`: schema, indexes, triggers, RLS policies and private bucket
- `supabase/functions/`: privileged invoice numbering and payment recording

## Service discounts (newest update)

Every service line on a quotation or invoice can have its own discount, typed as an amount (`500`) or a percentage (`10%`). The discount on the total is still there and comes off after them.

**To add it to a site that is already running:** Supabase → SQL Editor → run all of `supabase/service-discounts.sql` (after `brands.sql`), then upload the site files. It is safe to run twice, and existing totals do not change. Until it has been run, the discount box on each service stays hidden.

- The totals show the gross total (before any discount), the service discounts, the extra discount on the total, the total discount and the net total. Without a discount there is just a subtotal.
- The amount of each line is shown after its own discount. In the database and the CSV export, the subtotal is what is left after the service discounts.
- Quotations, invoices and client documents are fitted on one page. The spacing gets tighter when there is more to show, and a second page is only used when it still does not fit.
- The discount column only appears on documents that have a service discount.
- A percentage follows the quantity and price when you edit the line. An amount is taken off the whole line, not off each unit.
- If you run `brands.sql` or `edit-documents.sql` again, run `service-discounts.sql` once more afterwards.
- The phone app shows the right totals but not the service discounts, and asks you to edit those documents on the website.

## Client documents

The **Documents** page (also reachable from a client or project with "＋ Document") makes eight documents as PDFs in the chosen business's look: client information form, quotation / proposal, scope of work, service agreement, terms and conditions, non-disclosure agreement, advance payment invoice and social media access form.

**To add it to a site that is already running:**

1. Supabase → SQL Editor → run `supabase/brands.sql` first if you have not, then all of `supabase/documents.sql`. Both are safe to run twice.
2. Upload the site files. Without step 1 the page still fills in and downloads documents, but cannot save them.

**How it works**

- Names, addresses, prices, bank details and numbers come from the client, project, newest quotation and invoice, and from the client's earlier documents. Everything can be changed before downloading.
- Anything left empty is printed as a line to write on, so each one also works as a blank form.
- Saved documents get a number such as TAN-SA-0005. Only admins can open them; clients get the PDF you send.
- The advance payment invoice is a printed request. Keep the real invoice, and record the payment, on the Invoices page.
- To change the starting text, edit `assets/js/documents.js`. The legal texts are a starting point: have a lawyer check them.
- PDFs print Latin letters only (no Sinhala, Tamil or emoji).

## Several businesses

**To update a site that is already running:**

1. Take a backup (see `BACKUP.md`).
2. Supabase → SQL Editor → paste all of `supabase/brands.sql` → Run. It is safe to run twice. Everything you already have is filed under Beluga.
3. Upload the site files to the repository so Vercel deploys them. Keep your own `assets/js/config.js` if it differs.
4. Supabase → Authentication → URL Configuration → Redirect URLs: allow `https://YOUR-SITE/login.html*` and `https://YOUR-SITE/client-login.html*`. Password and invitation emails need them.
5. Open **Businesses → Tangent Studios → Edit** and fill in phone, email, address, bank details and signature.

If the site goes up before step 2 it still works with one business and shows a reminder.

**How it works**

- Switch business with the logo at the top of the side menu. *All businesses* shows everything together.
- Clients are shared. Projects, quotations, invoices, expenses and events belong to one business. Whatever is inside a project follows the project.
- Invoice numbers run in one sequence with a prefix per business (INV-0001, TAN-0002), so two invoices never share a number.
- The *main* business is used when nothing else is chosen, for example by the phone app.
- Add `?brand=tangent` to `enquiry.html`, `login.html` or `client-login.html` for that business's look. The Businesses page has buttons that copy these links.
- One currency is shared by all businesses (Settings).

**SQL order for a new database:** `schema`, `fixes`, `upgrade`, `security`, `features`, `bugfixes`, `messages`, `autolink`, `edit-documents`, `beluga-lanka`, `brands`, `documents`, `service-discounts`, `portfolio`, then `local-time` last. Your private details file goes after them; it is kept outside this project. Do not run an older file again after `brands.sql`; if you do, run `brands.sql` once more.

## Setup

> **New: editing.** Run `supabase/edit-documents.sql` (after `upgrade.sql`). Invoices and quotations can now be edited after creation; clients, projects and tasks have Edit buttons too. See `EDITS.md`.

> **New in v4 (run `supabase/features.sql` last, then read `BACKUP.md`):**
> - Payment slips: clients upload a transfer slip on their invoice; you confirm it in one click (Payments page). Optional online payment link in Settings.
> - Expenses page, profit & loss in Reports, monthly profit on the dashboard and in the monthly PDF.
> - Calendar (deadlines, tasks, invoices due, shoots/meetings) with in-app and e-mailed reminders (🔔 bell).
> - Revision and approval tracking: clients Approve / Request changes on shared files; rounds are counted against the rounds included in the quote, and extra rounds can be invoiced.
> - CSV export of clients, invoices, payments and expenses (with a period picker).
> - Audit log page (activity and sign-ins), MFA for admins (`mfa.html`, Settings → Admin security), new-device sign-in alerts.
> - Nightly encrypted database backups + monthly restore test (`.github/workflows/backup.yml`).

> **Earlier version:** run `supabase/security.sql` (after the other SQL files) and follow `SECURITY.md`.
> - `enquiry.html` is a public form: when someone submits their email, a client record is created in the database automatically.
> - Admin → Client page: **Client report** PDF. Admin → Reports: **Monthly summary** PDF.

> Upgrading an existing project? Run `supabase/fixes.sql`, then `supabase/upgrade.sql` (service presets, invoice/quotation functions, smarter statuses).
>
> Already created your database from an older version? Run `supabase/fixes.sql` once in the SQL Editor. It closes a privilege-escalation hole and fixes client file downloads.


1. Create a Supabase project and run `supabase/schema.sql` in its SQL Editor.
2. In **Authentication → URL Configuration**, set your deployed Site URL and add local/deployed redirect URLs.
3. Copy `assets/js/config.example.js` to `assets/js/config.js` and set the project URL and anon/publishable key. This key is intended for browser use; never place a service-role key in this app.
4. Serve this folder over HTTP (ES modules do not work from `file://`). For example: `python -m http.server 8080`.
5. Create an auth user, then in SQL Editor set its `profiles.role` to `admin` for the first administrator. The profile trigger creates the row automatically.
6. Deploy the repository as a Vercel static site. No build command is required; output directory is `.`.

## Security model

Database access is protected by RLS. Admins are provisioned manually by an existing project owner through Supabase; client accounts are linked to a client record by an admin. All client-facing policies scope rows through `client_users` and `auth.uid()`. The `project-files` bucket is private and object paths begin with the client UUID and project UUID. Do not disable RLS or expose a service-role key.

The `issue-invoice` and `record-payment` Edge Functions validate the authenticated administrator and perform privileged operations server-side. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` as function secrets. Deploy with `supabase functions deploy issue-invoice` and `supabase functions deploy record-payment`.

## Implemented foundation

The application includes responsive admin navigation, dashboards, searchable client/project/invoice/payment lists, client and project creation, status updates, project tasks, quotations, invoice views, file upload/download via signed URLs, project messaging, client portal views, and theme switching. Invoice PDF output uses the browser print dialog. Email delivery requires configuring an external provider and an Edge Function; payment collection is recorded manually (no payment gateway is configured).

## Vercel

Import the GitHub repository in Vercel. If these files sit inside a sub-folder (e.g. `bussiness/`), set **Root Directory** to that folder. Keep framework preset **Other**, leave build command empty, and use `.` as output directory. Configure the production domain in Supabase Auth redirect settings. Add `assets/js/config.js` only with public URL/key values; alternatively inject these public values in a generated config file during deployment. The Supabase anon key is safe to publish only with RLS correctly enabled.
