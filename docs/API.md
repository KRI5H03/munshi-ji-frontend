# Munshi Ji — API Contract

Base URL (local): `http://localhost:4000/api`

Everything below is taken from the code in `src/routes`, `src/controllers`
and `src/validators`. If code and this file disagree, the code wins — fix
this file.

---

## 1. Rules that apply everywhere

### Money is always integer paise
| Shown to the user | Sent / received by the API |
|---|---|
| ₹850.00 | `85000` |
| ₹8,033.00 | `803300` |
| −₹0.16 round off | `-16` |

Never send rupees or decimals. The frontend converts on input
(₹ → paise) and on display (paise → ₹, Indian grouping: `8,033.00`).

### Discounts are milli-percent
`10%` → `10000` · `4.762%` → `4762` · max 2 discounts per bill, applied
one after the other (stacked).

### GST rate is basis points
`500` = 5% · `1800` = 18%

### Dates
`"YYYY-MM-DD"` strings, e.g. `"2026-11-16"`. Timestamps (`createdAt`,
`updatedAt`, `deletedAt`) are ISO strings in UTC.

### Headers
| Header | When |
|---|---|
| `Content-Type: application/json` | every request with a body |
| `Authorization: Bearer <token>` | every route except register / login |
| `X-Business-Id: <business uuid>` | every route marked **Firm** below |

The token comes from login/register and lasts **7 days**. It identifies the
**user** only; the firm is picked per request with `X-Business-Id`.

### Error shape (every error)
```json
{ "error": { "code": "SOME_CODE", "message": "Human readable.", "details": "…optional…" } }
```

| Status | `code` | Meaning | Frontend should |
|---|---|---|---|
| 400 | `VALIDATION_FAILED` | body failed checks; `details` is `[{ field, message }]` | show each message under its field |
| 400 | other codes (see each route) | business rule broken | show `message` |
| 401 | `UNAUTHENTICATED` | no / bad / expired token | go to login |
| 400 | `BUSINESS_REQUIRED` | `X-Business-Id` missing or not a UUID | go to firm picker |
| 403 | `FORBIDDEN` | not your firm, or staff doing an owner-only action | show `message` |
| 404 | `*_NOT_FOUND` / `NOT_FOUND` | record or route does not exist | show `message` |
| 409 | `ALREADY_EXISTS` | duplicate (email, GSTIN, design no.) | show "already exists" |
| 409 | `INSUFFICIENT_STOCK` | not enough stock for a bill or a stock removal | show `message` |
| 409 | `ALREADY_CANCELLED` | bill was cancelled before | show `message` |
| 500 | `INTERNAL` | bug | show "Something went wrong" |

Example `VALIDATION_FAILED`:
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are invalid.",
    "details": [{ "field": "phone", "message": "Phone must be 10 digits" }]
  }
}
```

### Legend
- **Auth** = needs `Authorization`
- **Firm** = needs `Authorization` + `X-Business-Id`
- **Owner** = Firm + the user's role in that firm must be `owner`

---

## 2. Health

### `GET /health` (no `/api` prefix)
→ `200 { "state": "ok", "server": "Online" }`

---

## 3. Auth

### `POST /api/auth/register` — public
Creates a user, their first firm, and makes them its owner.

| Field | Type | Rule |
|---|---|---|
| `name` | string | 1–100 |
| `email` | string | valid email (stored lowercase) |
| `password` | string | 8–72 |
| `businessName` | string | 1–200 |
| `gstin` | string | valid GSTIN (uppercased); first 2 digits = state |
| `address` | string | 1–500 |

→ `201 { "userId": "uuid", "businessId": "uuid", "token": "jwt" }`

Errors: `400 VALIDATION_FAILED`, `400 INVALID_GSTIN` (bad state code),
`409 ALREADY_EXISTS` (email or GSTIN taken).

### `POST /api/auth/login` — public
| Field | Type |
|---|---|
| `email` | string |
| `password` | string |

→ `200`
```json
{
  "token": "jwt",
  "userId": "uuid",
  "businesses": [
    { "id": "uuid", "name": "BHOLA COLLECTION", "role": "owner", "isDefault": true }
  ]
}
```
If `businesses` has one entry, select it automatically; otherwise show a
firm picker. Store the chosen `id` and send it as `X-Business-Id`.

Errors: `401 INVALID_CREDENTIALS` "Email or password is wrong." (same for
unknown email and wrong password, on purpose).

### `POST /api/auth/change-password` — Auth
| Field | Rule |
|---|---|
| `currentPassword` | the password now |
| `newPassword` | 8–72, the same rule as register |

→ `200 { "token": "jwt" }`. Store this token: every older token of the user
stops working at once (other devices get `401` and go to login).

Errors: `400 WRONG_PASSWORD` (with the tries left), `429 TOO_MANY_TRIES` (5 wrong
tries in a row, then a 15-minute wait, even for the right password),
`400 VALIDATION_FAILED`. Passwords are never logged or returned.

### `GET /api/auth/me` — Auth
→ `200 { "userId": "uuid" }` · use it on app start to check the token.

---

## 4. Firm (business)

### `GET /api/businesses/current` — Firm
→ `200 { "businessId": "uuid", "role": "owner" | "staff" }`

### `GET /api/businesses/profile` — Firm
→ `200 { "business": Business }`

```ts
type Business = {
  id: string; name: string;
  gstin: string;            // 15 chars, cannot be changed
  stateCode: string;        // "09", cannot be changed
  address: string;
  phone: string | null; pan: string | null;
  msmeUdhyamNo: string | null; branchAddress: string | null;
  jurisdiction: string | null;
  bankName: string | null; bankAccountNo: string | null;
  ifsc: string | null; bankBranch: string | null;
  termsText: string | null;
  createdAt: string; updatedAt: string;
};
```

### `PATCH /api/businesses/profile` — Owner
Send only the fields that change (at least one).

| Field | Rule |
|---|---|
| `name` | 1–200 |
| `address` | 1–500 |
| `phone` | 10 digits |
| `pan` | `ABCDE1234F` (uppercased) |
| `msmeUdhyamNo` | ≤ 30 (uppercased) |
| `branchAddress` | ≤ 500 |
| `jurisdiction` | ≤ 100 |
| `bankName` | ≤ 100 |
| `bankAccountNo` | 9–18 digits |
| `ifsc` | `SBIN0001234` (uppercased) |
| `bankBranch` | ≤ 100 |
| `termsText` | ≤ 2000 |

→ `200 { "business": Business }`

Errors: `400 VALIDATION_FAILED` ("Nothing to update." if empty),
`403 FORBIDDEN` "Only the owner can edit business details."
`gstin` / `stateCode` in the body are ignored (stripped).

---

## 5. Contacts (customers / suppliers)

```ts
type Contact = {
  id: string; businessId: string;
  name: string;
  contactType: "customer" | "supplier" | "both";
  city: string;
  address: string | null;
  stateCode: string;        // "09"
  gstin: string | null; pan: string | null;
  phone: string | null;
  deletedAt: string | null; createdAt: string; updatedAt: string;
};
```

### `POST /api/contacts` — Firm
| Field | Required | Rule |
|---|---|---|
| `name` | yes | 1–200 |
| `contactType` | yes | `customer` / `supplier` / `both` |
| `city` | yes | 1–100 |
| `address` | no | ≤ 500 |
| `gstin` | one of these two | valid GSTIN (uppercased) |
| `stateCode` | one of these two | 2 digits |
| `pan` | no | valid PAN |
| `phone` | no | 10 digits |

If `gstin` is given, the state code is taken from it. If both are given they
must match.

→ `201 Contact` ⚠️ **not wrapped** — the contact object is the whole body
(every other route wraps it as `{ "contact": … }`).

Errors: `400 VALIDATION_FAILED` ("Give either a GSTIN or a state code."),
`400 STATE_MISMATCH`, `400 INVALID_STATE`, `409 ALREADY_EXISTS` (same GSTIN
already saved in this firm).

### `GET /api/contacts?search=` — Firm
`search` (optional, ≤ 100) matches **name or city**, case-insensitive.
Sorted A–Z by name, max 50, deleted contacts hidden.

→ `200 { "contacts": Contact[] }` (empty list = `[]`, not an error)

Error: `400 SEARCH_TOO_LONG`.

### `GET /api/contacts/:id` — Firm
→ `200 { "contact": Contact }`

Errors: `400 INVALID_ID`, `404 CONTACT_NOT_FOUND` (also for another firm's
or a deleted contact).

### `PATCH /api/contacts/:id` — Firm
Same fields as create, all optional, at least one. Fields not sent stay as
they are. (A field cannot be cleared back to empty yet.)

→ `200 { "contact": Contact }`

Errors: as GET, plus `400 VALIDATION_FAILED`, `400 STATE_MISMATCH`,
`400 INVALID_STATE`, `409 ALREADY_EXISTS`.

`409 PARTY_TYPE_IN_USE`: the new type would hide a side that still has active
bills, payments or an opening balance. Show `message` ("Can't change RAMU to
Customer: it still has 2 purchase bills as a supplier, which would be hidden.
Choose Both instead."). Cancelled bills and payments do not count.

### `DELETE /api/contacts/:id` — Firm
Soft delete — old bills keep their copy of the details.

→ `204` (no body)

Errors: `400 INVALID_ID`, `404 CONTACT_NOT_FOUND`.

---

## 6. Items

```ts
type Item = {
  id: string; businessId: string;
  description: string;      // "KURTA PAJAMA"
  hsnCode: string;          // "62114290"
  designNo: string;         // "BC-101", unique per firm (case-insensitive)
  unit: string;             // "PCS"
  stockQty: number;         // pieces, never negative
  deletedAt: string | null; createdAt: string; updatedAt: string;
};
```

### `POST /api/items` — Firm
| Field | Required | Rule |
|---|---|---|
| `description` | yes | 1–200 |
| `hsnCode` | yes | 4–8 digits |
| `designNo` | yes | 1–50 |
| `unit` | yes | 1–10 (uppercased) |
| `openingStock` | no | whole number 0–1,000,000, default 0 |

→ `201 { "item": Item }`

Errors: `400 VALIDATION_FAILED`, `409 ALREADY_EXISTS` (design no. taken).

### `GET /api/items?search=` — Firm
`search` matches **description or design no.** Sorted A–Z by description,
max 50.

→ `200 { "items": Item[] }`

### `GET /api/items/:id` — Firm
→ `200 { "item": Item }` · Errors: `400 INVALID_ID`, `404 ITEM_NOT_FOUND`.

### `PATCH /api/items/:id` — Firm
`description`, `hsnCode`, `designNo`, `unit` — optional, at least one.
**Stock cannot be edited here**; use `POST /api/items/:id/adjust`.
`stockQty` in the body is ignored.

→ `200 { "item": Item }`

### `POST /api/items/:id/adjust` — Firm
Add or remove stock by hand (new goods arrived, damaged, counted wrong).
Every change is saved as a stock movement and in the audit log.

| Field | Type | Rule |
|---|---|---|
| `change` | integer | pieces to add (`50`) or remove (`-3`); not 0; −1,000,000 to 1,000,000 |
| `note` | string | required, 1–200 chars ("New stock from Surat") |

→ `200 { "item": Item }` (with the new `stockQty`)

Errors: `400 VALIDATION_FAILED`, `400 INVALID_ID`, `404 ITEM_NOT_FOUND`,
`409 INSUFFICIENT_STOCK` ("Only 22 left of BC-101." — stock cannot go below 0).

### `DELETE /api/items/:id` — Firm
Soft delete. → `204`

---

## 7. Sale bills

### `POST /api/sales` — Firm
Saves the whole bill in one transaction: number, lines, GST, stock, ledger,
audit. Either everything is saved or nothing is.

| Field | Required | Rule |
|---|---|---|
| `date` | yes | `YYYY-MM-DD` — decides the financial year and GST rule |
| `billedToContactId` | yes | uuid; contact must be `customer` or `both` |
| `shippedToContactId` | no | uuid |
| `lines` | yes | 1–50 lines |
| `lines[].itemId` | yes | uuid |
| `lines[].qty` | yes | whole number 1–100,000 |
| `lines[].rate` | yes | **paise per piece**, 0–100,000,000 |
| `discounts` | no | 0–2 milli-percent values, default `[]` |
| `grRrNo` | no | ≤ 50 |
| `transport` | no | ≤ 100 |
| `vehicleNo` | no | ≤ 20 (uppercased) |
| `station` | no | ≤ 100 |

Example:
```json
{
  "date": "2026-11-16",
  "billedToContactId": "93697418-1ff3-4293-9ff5-4c69e80f1868",
  "lines": [{ "itemId": "9f81af99-f279-4333-9c76-9f457de778e8", "qty": 10, "rate": 85000 }],
  "discounts": [10000]
}
```

→ `201 { "invoice": Invoice }` — e.g. `invoiceNo "1/2026-27"`,
`grandTotal 803300` (₹8,033.00).

**The server calculates every amount.** The frontend may show a live
preview, but the saved bill is always the server's numbers.

Errors:
| Code | When |
|---|---|
| `400 VALIDATION_FAILED` | bad body |
| `400 NOT_A_CUSTOMER` | billed-to is a supplier |
| `400 ITEM_NOT_FOUND` | an item is missing or deleted |
| `400 INSUFFICIENT_STOCK` | "Only 40 left of BC-101." |
| `400 INVALID_ID` / `404 CONTACT_NOT_FOUND` | bad contact |

A failed bill does **not** use up a bill number.

**One form, one bill.** Send `saveKey`, a UUID made once per bill form. The same
form sent again (a key pressed twice, a reply that got lost) gives back the bill
already saved, and saves nothing new.

```ts
type Invoice = {
  id: string; businessId: string;
  docType: "sale"; fy: string;            // "2026-27"
  serial: number; invoiceNo: string;      // 1, "1/2026-27"
  supplierInvoiceNo: null;
  date: string; status: "active" | "cancelled";
  cancelledAt: string | null; cancelledBy: string | null; cancelReason: string | null;
  refInvoiceId: null; noteReason: null;
  // billed-to snapshot (copied at billing time; never changes later)
  billedToContactId: string; billedToName: string; billedToAddress: string | null;
  billedToGstin: string | null; billedToPan: string | null;
  billedToPhone: string | null;
  billedToStateCode: string;
  // shipped-to snapshot (all null if not sent)
  shippedToContactId: string | null; shippedToName: string | null;
  shippedToAddress: string | null; shippedToGstin: string | null;
  shippedToPan: string | null;
  shippedToPhone: string | null; shippedToStateCode: string | null;
  placeOfSupply: string; reverseCharge: boolean;
  grRrNo: string | null; transport: string | null;
  vehicleNo: string | null; station: string | null;
  shippingCost: number; transportType: string | null;
  discounts: { seq: number; percentMilli: number; amount: number }[];
  // all paise
  gross: number; discountTotal: number; taxable: number;
  cgst: number; sgst: number; igst: number;
  roundOff: number;                        // can be negative
  grandTotal: number;
  createdBy: string; createdAt: string; updatedAt: string;
};
```

Same state as the firm → `cgst` + `sgst` (equal), `igst = 0`.
Different state → `igst` only.

### `GET /api/sales?search=` — Firm
`search` matches **customer name or bill number**. Newest first, max 100.
Light rows only, for the bill list:

→ `200`
```json
{
  "sales": [
    { "id": "uuid", "invoiceNo": "2/2026-27", "date": "2026-11-16",
      "billedToContactId": "uuid", "billedToName": "VISHAL GARMENTS",
      "grandTotal": 89300, "status": "active" }
  ]
}
```

### `GET /api/sales/last-rates?customerId=&itemIds=a,b` — Firm
What this customer last paid for each item (1 to 50 ids): the newest **active**
sale bill with the item, by bill date, then by time saved. If the item is on that
bill twice, the lower line counts. An item never bought is left out.
→ `200 { "rates": [{ "itemId": "uuid", "rate": 85000, "date": "2026-12-10" }] }`.
Error: `400 INVALID_ID`.

### `GET /api/sales/:id` — Firm
Everything needed to show or print one bill.

→ `200`
```json
{ "invoice": Invoice, "lines": InvoiceLine[], "taxSummary": TaxRow[] }
```
```ts
type InvoiceLine = {
  id: string; businessId: string; invoiceId: string;
  lineNo: number;                 // 1, 2, 3… in print order
  itemId: string;
  description: string; hsnCode: string; designNo: string; unit: string; // snapshot
  qty: number;
  rate: number;                   // paise per piece
  gross: number;                  // qty × rate
  discountAlloc: number;          // this line's share of the bill discount
  taxable: number;                // gross − discountAlloc
  gstRateBp: number;              // 500 or 1800
  createdAt: string;
};
type TaxRow = {                   // the HSN table on the bill
  id: string; businessId: string; invoiceId: string;
  hsnCode: string; gstRateBp: number;
  taxable: number; cgst: number; sgst: number; igst: number;
  createdAt: string;
};
```

Errors: `400 INVALID_ID`, `404 INVOICE_NOT_FOUND`.

For the printed bill also call `GET /api/businesses/profile` (firm header,
bank, terms). Amount in words: use the same Indian grouping as
`src/core/amountInWords.ts`.

### `POST /api/sales/:id/cancel` — Owner
Cancels a bill. The bill **stays** in the list with `status: "cancelled"`
and keeps its number (numbers never get reused, no gaps). In one
transaction: stock goes back for every line, the customer's ledger gets
a matching credit, and the audit log records who cancelled and why.

| Field | Type | Rule |
|---|---|---|
| `reason` | string | required, 1–200 chars ("Wrong party") |

→ `200 { "invoice": Invoice }` (with `status: "cancelled"`, `cancelledAt`,
`cancelledBy`, `cancelReason`)

Errors: `400 VALIDATION_FAILED`, `400 INVALID_ID`, `403 FORBIDDEN` (staff),
`404 INVOICE_NOT_FOUND`, `409 ALREADY_CANCELLED`.

**Frontend:** show cancelled bills in the list with a "CANCELLED" badge and
leave them out of "Sales today". A cancelled bill still prints, with a
large "CANCELLED" mark. Ask for the reason in an in-page dialog first.

---

## 10. Summary (owner only)

Worked out live from active bills and payments; no total is stored. Cancelled
bills and payments never count. Bill dates decide the month; the year is April
to March. Staff get `403 FORBIDDEN`.

`Figures = { sales, purchases, received, paid, gstCollected, gstPaid }` in paise.
`sales`/`purchases` are bill totals, GST included. `received`/`paid` leave out kasar.
`Gst = { cgst, sgst, igst }`.

### `GET /api/summary/years` — Owner
→ `200 { "years": [{ "fy": "2026-27", ...Figures }], "total": Figures }`, newest first.
Years with a bill or payment; once there is a bill or an opening credit, also this year
and the opening credit's year, because credit carried into them shows there.

### `GET /api/summary/years/:fy` — Owner
```json
{
  "fy": "2026-27",
  "months": [{ "month": "2026-04", ...Figures }],   // always 12, April to March
  "quarters": [{ "quarter": "q1", ...Figures }],    // q1 = April to June
  "total": Figures,
  "gst": {
    "opening": { "month": "2026-04", "cgst": 0, "sgst": 0, "igst": 0 },  // or null
    "startsIn": "2026-04",                          // null: nothing to count yet
    "rows": [{ "month": "2026-04", "collected": Gst, "carriedIn": Gst, "purchase": Gst,
               "used": Gst, "cash": Gst, "carried": Gst }]
  }
}
```
GST to pay starts from the opening credit's month, or from the first bill's month
with no credit. It ends with this month, or the last bill's month if later.
`used` is by the tax it paid, so `collected − used = cash`; `carried` is by the
kind of credit. Over all three: `carriedIn + purchase − used = carried`.
The order of use is in `src/core/gst-credit.ts`.

### `GET /api/summary/years/:fy/periods/:period?type=&sort=&page=&pageSize=&all=` — Owner
`period`: a month (`2026-12`), a quarter (`q1`–`q4`) or `year`. `type`: `all`
(default) | `sales` | `purchases`, for the bills only. `all=1`: every bill, for Print.
```json
{
  "fy": "2026-27", "period": "2026-12", "from": "2026-12-01", "to": "2026-12-31",
  "sales": { "bills": 3, "taxable": 1, "cgst": 1, "sgst": 1, "igst": 0, "roundOff": 0, "total": 3,
             "rates": [{ "gstRateBp": 500, "taxable": 1, "cgst": 1, "sgst": 1, "igst": 0 }] },
  "purchases": { … the same … },
  "bills": { "rows": [SummaryBill], "page": 1, "pageSize": 20, "total": 3 }
}
```
`SummaryBill = { id, docType, date, billNo, partyId, partyName, partyGstin,
stateCode, taxable, cgst, sgst, igst, roundOff, total }`.

### `GET /api/summary/years/:fy/periods/:period/export` — Owner
For the CA's Excel file: `sales` and `purchases` as above, `saleBills` and
`purchaseBills` (every bill, oldest first), `hsn` (sales: `{ hsnCode, gstRateBp,
taxable, cgst, sgst, igst, quantities: [{ unit, qty }] }`) and `gst` (the GST to
pay rows of these months).

Errors: `400 INVALID_YEAR`, `400 INVALID_PERIOD`, `400 INVALID_TYPE`,
`400 INVALID_SORT`, `400 INVALID_PAGING`.

### `/api/businesses/gst-opening` — Owner
GST credit the firm already had on the 1st of a month. "GST to pay" (section 10) starts from it.
- `GET` → `200 { "opening": { "month": "2026-04", "cgst": 10000, "sgst": 10000, "igst": 0 } | null }`
- `PUT`, the same four fields (paise ≥ 0) → `200 { "opening" }`. Sets or corrects it. `400 FUTURE_DATE` for a month after this one.
- `DELETE` → `204`. Removes it.

Every change is in the audit log with the old and new figures. Staff get `403 FORBIDDEN`.


---

## 8. Not built yet (do not call)

Purchase bills · payments and ledger screen · GST summary ·
credit / debit notes · staff users.
