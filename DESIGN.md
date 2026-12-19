# Munshi Ji — design

Direction A ("Refined reference") was chosen. Directions B and C are deleted; they remain in git history on the `design-options` branch.

## Direction A

- **Idea:** the reference screens, tidied. Sidebar on desktop, bottom bar on phone, white cards.
- **Colours:** indigo `#3730A3` on `#F7F7F7`, white cards, grey borders, red only for errors and delete.
- **Font:** Inter, 16px base, tabular digits for money.
- **Spacing:** roomy. 48px fields and buttons, 12px corners, 24px between cards.

## Changes asked for with BUILD A

### 1. Menu and page headers

No tab bars. The whole menu is one list in `components/shell/nav.ts`. Adding Payments or Reports means adding one entry there and creating its routes. The sidebar scrolls if it grows. The phone bar shows the first four sections; a "More" button holds the rest and Log out. Each section can still carry a `subNav` list for later; nothing renders it today.

- **List pages:** `PageHeader` with the title on the left and actions on the right. The section's primary action (New bill, Add customer, Add item, from `primaryAction` in `nav.ts`) is the rightmost and the only filled button.
- **Create and edit pages:** a "← Back" link above the title, to the section's list.
- **Unsaved changes:** a form calls `useUnsavedChanges(isDirty)`. Leaving through any app link, Back or Log out then asks "Discard changes?" in an in-page dialog. Reloading or closing the tab gets the browser's own question, the only one browsers allow there.
- **After saving:** a new bill opens its print page; a customer or item goes back to its list with a "Saved" toast.

### 2. Printed bill follows the Busy layout

`components/bills/print/print-sheet.tsx`, one A4 page per copy (Original Copy, Duplicate Copy, Triplicate Copy):
GSTIN and copy name on top, centred TAX INVOICE and firm block, invoice and transport columns, Billed to and Shipped to with PAN, mobile, Aadhaar and GSTIN/UIN, the items box (S.N., Description of Goods, HSN/SAC, D. No., Qty., Unit, Price, Amount) with the discount, tax and round-off lines inside it, Grand Total with total pieces, tax summary by rate, amount in words, bank details on one row, then terms from "E.& O.E.", Receiver's Signature and "For FIRM".

## Things that are not in the API (my calls)

- Firm picker shows name and role only. Login does not return a GSTIN.
- The firm list is only returned by login, so it is kept in the browser with the token.
- "Party Aadhaar No" prints blank. The API returns the Aadhaar number only in encrypted form.
- When no ship-to party is saved, "Shipped to" repeats the billed-to party, as Busy does.
- "Next bill number" from the reference is dropped. No route gives it.
- "Low stock" is a frontend-only rule: 10 or fewer.

## Build progress

All screens are built for real: login and firm picker, app shell, bills list, new bill, bill view and print, purchases, customers, items, firm settings. The `/design` mock-ups and their sample data are deleted (they remain in git history).

### New bill

- Live total uses a copy of the backend's integer maths (`lib/bill/calc.ts`) and GST rules (`lib/bill/gst-rules.ts`, keep in step with the backend's `src/config/gstRules.ts`). Tests in `tests/`; it was also checked against the backend's own code on 5,000 random bills. The saved bill always shows the server's figures.
- Keyboard: Alt+N opens a new bill from anywhere (browsers keep Ctrl+N for a new window). Enter moves to the next field. Up/Down and Enter pick a customer or item. Ctrl+S (⌘S on a Mac) saves.
- Stock is checked as you type ("Only 20 left of T-101"); the server checks again when saving.
- After a save or a discard, New bill starts fresh. A draft you only walked away from is kept (Next.js keeps hidden pages), and still asks before it is thrown away.

### Purchases

- "Purchases" sits below Bills in the menu. `/purchases` lists supplier, supplier bill no., date, amount and status, newest first, searchable by supplier name or bill no. A cancelled purchase has the CANCELLED badge and its amount struck through.
- `/purchases/new` reuses the New bill pieces (`components/bills/new-bill/parts.tsx`, `lib/bill/live-preview.ts`, `TotalsPanel`): same keyboard, same live totals and GST rules. The supplier picker shows only Supplier and Both parties. Items with no stock can be picked, since a purchase adds stock.
- Each line has a toggle: "Item from list" (an item, whole pieces, stock goes up) or "Raw material" (description, HSN, qty to 3 decimals, unit with suggestions MTR/KG/PCS/DOZ/GROSS/ROLL; no stock). Lines live in `components/purchases/purchase-lines.tsx`; the maths is `previewPurchase` in `lib/bill/calc.ts`.
- Every line has a GST % dropdown (0, 5, 12, 18, 28, 40%) copied from the supplier's bill. An item line starts at "As per rule (5%)", the garment rule, and sends no rate unless one is picked. A supplier with no GSTIN locks every line at 0% with a note saying why.
- Shipping cost and transport type are saved for records only: "Not added to GST or total." The totals panel shows shipping under the grand total, outside it.
- A repeated supplier bill no. (`409 DUPLICATE_SUPPLIER_BILL`) shows the server's message under the Supplier bill no. field.
- `/purchases/[id]` shows the supplier, bill and transport details, the items, the totals and the shipping line. There is no printed copy: it is the supplier's bill.
- `/purchases/[id]` shows raw-material lines marked "Raw material", qty to 3 decimals. A missing GSTIN shows "—" everywhere.
- Cancel purchase is owner-only, with the same reason dialog as bills (`CancelReasonForm`). The dialog mentions stock only when the bill has item lines; a refusal such as `409 INSUFFICIENT_STOCK` ("Cannot cancel: only 40 of BC-101 left, but this bill added 100.") is shown inside the dialog. Cancelling a bill shows its refusals there too now.

### Lists (Bills, Purchases, Customers, Items, party page tabs)

- Paged on the server, 50 a page. Search, filters and sort run over every row, not only the page shown. Under each list: "Showing 51–100 of 5,653" and ‹ Prev 1 2 3 … 12 Next › (`components/ui/pager.tsx`).
- The list's place is in the URL: `?page=2&q=ram&sort=oldest` (and `type=` on Customers, `tab=`/`side=` on the party page). Typing in search updates the URL after 300 ms and goes back to page 1; Back from a bill returns to the same page, search and tab (`hooks/use-list-url.ts`).
- Bills and Purchases have Newest first / Oldest first. Bills today / Sales today come from `GET /sales/day`, over every bill of the day.

### Customers

- List at `/customers`, Add at `/customers/new`, the party page at `/customers/[id]`, Edit at `/customers/[id]/edit`. "Add supplier" opens `/customers/new?type=supplier` with Supplier picked. All / Customers / Suppliers filters the list on the server ("Both" shows in each). Delete sits at the bottom of Edit, behind "Delete NAME?". It is a soft delete; old bills keep the party's details.
- A valid GSTIN sets the state (the State box locks and says so); without a GSTIN the state must be chosen.
- The API cannot empty a field once it has a value, so emptying one says "PAN cannot be emptied once saved" instead of being silently ignored.
- The Aadhaar number is never shown back (the API only returns it in stored form). Edit says one is saved and lets you type a new one.
- Edit sends only the fields that changed. After saving, Edit goes back to the party page; Add goes to the list.
- The list shows only name (a link to the party page), city and owed. Owed is the customer's dues (red when the oldest unpaid bill is over 60 days old, customers only), "Advance ₹X" for a surplus, "We owe ₹X" for a supplier, and a dash when nothing is due. It comes from `GET /contacts?withDues=1`.

### Party page and payments

- `/customers/[id]`: one row at the top with ← Back on the left and Edit at the right end; below it the name, city and GSTIN; then the summary cards side by side, only those that apply: "Owes you" (customer side: owed or advance, last payment, oldest unpaid, Receive payment) and "You owe" (supplier side: owed, last payment, oldest unpaid).
- Below, one tab bar: Sales bills | Purchases | Statement (only the tabs that apply). Tab, page, Newest/Oldest and the statement side live in the URL (`?tab=purchases&page=2&sort=oldest`), so Back returns to the same place.
- Sales bills / Purchases: date, bill no. (opens the bill), amount and Paid / Part-paid (₹X due) / Unpaid / Cancelled (greyed, struck through). Mark as paid on each unpaid purchase. Newest first / Oldest first, paged.
- Statement: date, particulars, debit, credit, running balance with Dr/Cr, totals over every line (not the page), paged, Newest/Oldest. A "both" party keeps two ledgers, never combined: As customer / As supplier switches between them. Print loads the whole statement, oldest first, and prints it alone. A cancelled bill or payment shows its original line and its cancel line, like Busy.
- Everything comes from `GET /contacts/:id/account`; the server works out FIFO, owed and status over every bill each time, sends one page of the open tab, and nothing is stored.
- Receive payment (customers): amount, kasar (optional), date (today, no future), mode, note. The box under the fields shows which bills it clears, oldest first (`lib/payments.ts`), and any advance.
- Mark as paid (suppliers): on each unpaid purchase on the party page and on `/purchases/[id]`, with date (not before the bill date, not in the future) and mode, for the whole bill. New purchase has Paid / Not paid; Paid asks for the mode and pays on the bill date.
- Cancel payment is owner-only, with a reason: from the payment's statement line, or on the purchase page. A paid purchase hides Cancel purchase and says to cancel the payment first.

### Bill view and print

- `/bills/[id]` ("Open / Print", and where a new bill lands after saving) loads `GET /sales/:id` and the firm profile, and shows the three copies as A4 sheets. Print (focused on arrival, so Enter prints) or Ctrl+P prints them as three pages. The page title becomes the PDF file name, like "Bill 1-2026-27".
- Every figure on the sheet is the saved bill's; nothing is worked out again.
- A long bill grows onto a second page per copy instead of being cut. The second page does not repeat the column headings yet.
- A cancelled bill prints with a large grey CANCELLED mark across every copy, and CANCELLED under TAX INVOICE.

### Items

- List at `/items` (search by name or design no.), Add at `/items/new`, Edit at `/items/[id]`, Delete at the bottom of Edit behind "Delete NAME (DESIGN NO.)?", which also says how much stock is left.
- Opening stock is asked only on Add. Edit shows the stock read-only (the API ignores stock on edit); bills move it, and "Adjust stock" changes it by hand.
- Design no. must be unique in the firm, whatever the capital letters; a repeat says "Design no. BC-101 is already used by another item".
- Stock of 10 or fewer is marked Low, 0 is Out of stock (frontend rule, shared with New bill in `lib/stock.ts`).

### Adjust stock and cancel bill

- **Adjust stock** (`POST /items/:id/adjust`): a button on every row of the Items list and on Edit item opens an in-page dialog: Add or Remove, pieces, and a required note. It shows "Stock now 10, after saving 60 pcs" while typing, refuses to remove more than is in stock, and after saving the toast and the list show the new stock.
- **Cancel bill** (`POST /sales/:id/cancel`, owner only): on the bill page, next to Print. The dialog asks for a reason (quick picks: Wrong party, Wrong rate or quantity, Goods returned, Made twice by mistake). Staff do not see the button; the server refuses them too. After cancelling, the page says when and why, the list shows a CANCELLED badge with the amount struck through, and the bill is left out of Bills today and Sales today. Stock comes back for every line.
- Form dialogs (`components/ui/form-dialog.tsx`) open at the end of the page, so a dialog opened from inside a form (Adjust stock on Edit item) never submits that form.

### Firm settings

- `/settings`: firm (name, shop and branch address, phone, PAN, MSME Udyam no., jurisdiction), bank details, and the terms printed on the bill. GSTIN and state are shown locked. A live "On the bill" preview shows the top of a printed copy as you type.
- Only the owner can save (`PATCH /businesses/profile`); staff see every detail locked with "Only the owner can change these details", and no Save button.
- Save sends only what changed, says "Saved", and new and printed bills use the new details at once.
- Plain text fields can be emptied. Phone, PAN, account no. and IFSC cannot once saved (the API checks their format), and the form says so.
