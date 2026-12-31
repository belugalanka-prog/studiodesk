# Edits made to StudioDesk

## 1. Edit invoices and quotations after creating them  (NEW)
- **supabase/edit-documents.sql** (run once in the Supabase SQL editor, after `upgrade.sql`):
  - `update_invoice(...)` – re-saves client, project, line items, discount, tax, due date, terms, notes. Totals are recalculated on the server and the status (Pending / Partially Paid / Overdue / Paid) is recomputed.
    - Voided invoices must be reopened first.
    - The new total cannot be lower than the verified payments already received.
    - The client cannot be changed once payments exist.
  - `update_quotation(...)` – same for quotations. Blocked once the quotation has a live (non-void) invoice; edit the invoice instead.
- **assets/js/app.js**
  - `showBuilder()` now has an edit mode (`preset.edit`): loads the document + its lines, pre-fills the form, title shows "Edit INV-0001", button says "Save changes", and calls `update_invoice` / `update_quotation`.
  - New actions `edit-invoice`, `edit-quote`.
  - Invoice page: **✎ Edit invoice** button (admin, not shown for Void).
  - Quotation page: **✎ Edit quotation** button (admin, hidden once invoiced).

## 2. Edit clients, projects, tasks  (NEW)
- Client page: **✎ Edit client** (name, business, email, phone, address).
- Project page: **✎ Edit project** (title, category, deadline, price, priority, description).
- Tasks page: **Edit** and **Delete** on every row.
- `SUBMIT.client/project/task` now update when editing, insert when creating; modal title becomes "Edit …".

## 3. Docs
- README.md: pointer to the new SQL file. This file (EDITS.md).

## Still not editable (suggested next edits)
- Payments: a wrong payment can now be removed on the invoice page; it cannot be edited.
- Invoice number / issue date: fixed by design (sequential numbering).
- Client-portal side: read-only by design.
- `invoice-maker.html` keeps what you type only in your browser. It opens only for a signed-in admin.

## 4. Portfolio website  (NEW)
- **supabase/portfolio.sql** (run after `service-discounts.sql`; run it again if `security.sql` is ever re-run): works, website details, website requests, and the functions the public site calls (`get_portfolio`, `submit_request`) plus the admin-only `confirm_booking`.
- **supabase/local-time.sql** (run last): dates follow Sri Lanka time instead of London time.
- **pages/portfolio.html** and the portfolio section in **assets/js/app.js**: add, edit, order, hide and delete works; answer requests; put a booking in the calendar.
- For a client you already have, a visitor's own words stay on the Portfolio page and are not shown in the client portal, because anyone can type someone else's email.

## 5. Private details moved out of the public files  (NEW)
- Bank accounts are in the table `bank_accounts`, the Invoice Maker's letterhead in `invoice_maker`, and the signature on the business (`brands.signature`). The SQL that fills them is private and must not be put in this project.
- **vercel.json** no longer serves `supabase/`, `scripts/` or the `.md` notes.
- An invoice whose chosen bank account is missing no longer prints another account. It asks you to choose again.
- `invite-client` Edge Function: follows "Require MFA for all admins" and no longer says "linked" when the login belongs to another client. Works after you deploy the function again.
