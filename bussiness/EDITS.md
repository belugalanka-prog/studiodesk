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
- `invoice-maker.html` (standalone maker) is separate; it now has a business picker for the letterhead.
