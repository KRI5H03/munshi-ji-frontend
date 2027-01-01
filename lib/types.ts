// Shapes copied from docs/API.md. If the API changes, change this file to match.
// Money is integer paise. Discounts are milli-percent. GST rate is basis points.

export type Role = "owner" | "staff";

export type LoginBusiness = {
  id: string;
  name: string;
  role: Role;
  isDefault: boolean;
};

export type LoginResponse = {
  token: string;
  userId: string;
  businesses: LoginBusiness[];
};

export type Business = {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  address: string;
  phone: string | null;
  pan: string | null;
  msmeUdhyamNo: string | null;
  branchAddress: string | null;
  jurisdiction: string | null;
  trackStock: boolean;
  /** The bank that prints on bills (a copy; change it in the bank list). */
  bankName: string | null;
  bankAccountNo: string | null;
  ifsc: string | null;
  bankBranch: string | null;
  termsText: string | null;
  createdAt: string;
  updatedAt: string;
};

/** One of the firm's own banks. */
export type Bank = {
  id: string;
  name: string;
  branch: string | null;
  accountNo: string | null;
  ifsc: string | null;
  printOnBills: boolean;
};

export type ContactType = "customer" | "supplier" | "both";

export type Contact = {
  id: string;
  businessId: string;
  name: string;
  contactType: ContactType;
  city: string;
  address: string | null;
  stateCode: string;
  gstin: string | null;
  pan: string | null;
  phone: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Item = {
  id: string;
  businessId: string;
  description: string;
  hsnCode: string;
  designNo: string | null;
  unit: string;
  stockQty: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InvoiceStatus = "active" | "cancelled";

export type InvoiceDiscount = {
  seq: number;
  percentMilli: number;
  amount: number;
};

/** Fields a sale bill and a purchase bill share. */
type InvoiceBase = {
  id: string;
  businessId: string;
  fy: string;
  date: string;
  status: InvoiceStatus;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  refInvoiceId: null;
  noteReason: null;
  billedToContactId: string;
  billedToName: string;
  billedToAddress: string | null;
  billedToGstin: string | null;
  billedToPan: string | null;
  billedToPhone: string | null;
  billedToStateCode: string;
  shippedToContactId: string | null;
  shippedToName: string | null;
  shippedToAddress: string | null;
  shippedToGstin: string | null;
  shippedToPan: string | null;
  shippedToPhone: string | null;
  shippedToStateCode: string | null;
  placeOfSupply: string;
  reverseCharge: boolean;
  grRrNo: string | null;
  transport: string | null;
  vehicleNo: string | null;
  station: string | null;
  shippingCost: number;
  transportType: string | null;
  discounts: InvoiceDiscount[];
  gross: number;
  discountTotal: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  grandTotal: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** A sale bill: our own number, like "1/2026-27". */
export type Invoice = InvoiceBase & {
  docType: "sale";
  serial: number;
  invoiceNo: string;
  supplierInvoiceNo: null;
};

/**
 * A purchase bill: no number of ours, only the supplier's own bill number.
 * The supplier is kept in the billedTo* fields. shippingCost is stored only:
 * it is not part of the taxable value, the GST or grandTotal.
 */
export type PurchaseInvoice = InvoiceBase & {
  docType: "purchase";
  serial: null;
  invoiceNo: null;
  supplierInvoiceNo: string;
};

export type InvoiceLine = {
  id: string;
  businessId: string;
  invoiceId: string;
  lineNo: number;
  itemId: string;
  description: string;
  hsnCode: string;
  designNo: string | null;
  unit: string;
  qty: number;
  rate: number;
  gross: number;
  discountAlloc: number;
  taxable: number;
  gstRateBp: number;
  createdAt: string;
};

export type TaxRow = {
  id: string;
  businessId: string;
  invoiceId: string;
  hsnCode: string;
  gstRateBp: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  createdAt: string;
};

/** One light row from GET /api/sales. */
export type SaleRow = {
  id: string;
  invoiceNo: string;
  date: string;
  billedToContactId: string;
  billedToName: string;
  grandTotal: number;
  status: InvoiceStatus;
};

/** GET /api/sales/:id */
export type SaleDetail = {
  invoice: Invoice;
  lines: InvoiceLine[];
  taxSummary: TaxRow[];
  /** False when it was saved with stock tracking off. */
  stockMoved: boolean;
};

/** One light row from GET /api/purchases. */
export type PurchaseRow = {
  id: string;
  supplierInvoiceNo: string;
  date: string;
  billedToContactId: string;
  billedToName: string;
  grandTotal: number;
  status: InvoiceStatus;
  /** Never "part_paid": a purchase is paid in full or not at all. */
  state: BillState;
};

/**
 * One line of a purchase. An item line has itemId and designNo and whole pieces;
 * a raw-material line has itemId null and a qty to 3 decimals. Qty is qtyMilli / 1000.
 */
export type PurchaseLine = {
  id: string;
  businessId: string;
  invoiceId: string;
  lineNo: number;
  itemId: string | null;
  description: string;
  hsnCode: string;
  designNo: string | null;
  unit: string;
  qtyMilli: number;
  rate: number;
  gross: number;
  discountAlloc: number;
  taxable: number;
  gstRateBp: number;
  createdAt: string;
};

/** GET /api/purchases/:id */
export type PurchaseDetail = {
  invoice: PurchaseInvoice;
  lines: PurchaseLine[];
  taxSummary: TaxRow[];
  stockMoved: boolean;
  /** The active payment if paid, else the latest cancelled one, else null. */
  payment: (Payment & { bankName: string | null }) | null;
};

export type PaymentMode = "cash" | "upi" | "bank" | "cheque";

/** A receipt from a customer (direction "received", R-number) or a purchase paid in full ("paid"). */
export type Payment = {
  id: string;
  businessId: string;
  contactId: string;
  direction: "received" | "paid";
  fy: string;
  serial: number | null;
  receiptNo: string | null;
  invoiceId: string | null;
  date: string;
  amount: number;
  kasar: number;
  mode: PaymentMode;
  bankId: string | null;
  note: string | null;
  status: InvoiceStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
};

export type BillState = "paid" | "part_paid" | "unpaid" | "cancelled";

export type AccountBill = {
  id: string;
  date: string;
  billNo: string;
  total: number;
  paid: number;
  due: number;
  state: BillState;
  paymentId: string | null;
};

export type AccountPayment = {
  id: string;
  date: string;
  receiptNo: string | null;
  invoiceId: string | null;
  billNo: string | null;
  amount: number;
  kasar: number;
  mode: PaymentMode;
  bankName: string | null;
  note: string | null;
  status: InvoiceStatus;
  cancelReason: string | null;
};

export type StatementRow = {
  date: string;
  type: "opening" | "sale" | "purchase" | "receipt" | "payment" | "kasar" | "cancel";
  /** Bill no., or the receipt no. */
  billNo: string | null;
  /** The items of a bill, or how it was paid. */
  details: string;
  particulars: string;
  debit: number;
  credit: number;
  /** Running debit − credit. */
  balance: number;
  invoiceId: string | null;
  paymentId: string | null;
};

/** What was owed before the "as on" day; receipts clear it before any bill. */
export type OpeningState = { amount: number; asOn: string; paid: number; due: number; state: BillState };

/** The summary card of one side: as a customer ("Owes you") or as a supplier ("You owe"). */
export type AccountSide = {
  opening: OpeningState | null;
  owed: number;
  surplus: number;
  oldestUnpaidDate: string | null;
  overdue: boolean;
  lastPayment: { date: string; amount: number; receiptNo: string | null } | null;
  billCount: number;
  /** Oldest first, due > 0: what Receive payment clears. */
  unpaidBills: AccountBill[];
};

export type AccountTab = "sales" | "purchases" | "statement";
export type AccountSideName = "customer" | "supplier";

/** GET /api/contacts/:id/account: summary cards plus one page of one tab. */
export type Account = {
  contact: Contact;
  today: string;
  asCustomer: AccountSide | null;
  asSupplier: AccountSide | null;
  /** The tab sent (a tab the party does not have falls back to its first one). */
  tab: AccountTab;
  /** Which ledger the Statement shows. */
  side: AccountSideName;
  order: "newest" | "oldest";
  list: { rows: AccountBill[] | StatementRow[]; page: number; pageSize: number; total: number };
  /** Statement: the payments whose lines are on this page. */
  payments: AccountPayment[];
  /** Statement: the dates it covers (this financial year unless asked). */
  range: { from: string; to: string } | null;
  /** Statement: over the whole range, not one page. opening + debit − credit = closing. */
  totals: { opening: number; debit: number; credit: number; closing: number } | null;
};

export type Dues = {
  owed: number;
  surplus: number;
  oldestUnpaidDate: string | null;
  overdue: boolean;
  supplierOwed: number;
};

/** GET /api/contacts/:id `usage`: active bills and payments. A party in use cannot be deleted. */
export type ContactUsage = {
  saleBills: number;
  purchaseBills: number;
  payments: number;
  /** Opening balances: one per side. */
  openings: number;
  owesYou: number;
  youOwe: number;
  inUse: boolean;
};

/** billsThisMonth comes only when the list is sorted by it. */
export type ContactWithDues = Contact & { dues: Dues; billsThisMonth?: number };
