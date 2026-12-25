import { formatDate, formatPaise } from "@/lib/money";
import type { Account, AccountSideName, Business, Contact, StatementRow } from "@/lib/types";
import type { Cell } from "@/lib/xlsx";

export const STATEMENT_TYPE: Record<StatementRow["type"], string> = {
  opening: "Opening",
  sale: "Sale",
  purchase: "Purchase",
  receipt: "Receipt",
  payment: "Payment",
  kasar: "Kasar",
  cancel: "Cancelled",
};

/** Dr = they owe us, Cr = we owe them (or their advance). */
export const side = (balance: number): string => (balance === 0 ? "" : balance > 0 ? "Dr" : "Cr");

export function drCr(balance: number): string {
  return balance === 0 ? "0.00" : `${formatPaise(Math.abs(balance))} ${side(balance)}`;
}

/** The bill a row opens: sales on /bills, purchases (and payments for them) on /purchases. */
export function rowHref(r: StatementRow, which: AccountSideName): string | null {
  if (!r.invoiceId) return null;
  return which === "customer" ? `/bills/${r.invoiceId}` : `/purchases/${r.invoiceId}`;
}

export type StatementInput = {
  firm: Business;
  contact: Contact;
  which: AccountSideName;
  range: { from: string; to: string };
  rows: StatementRow[];
  totals: NonNullable<Account["totals"]>;
};

/** Firm name, address, GSTIN and MSME no.: the top of the printed and the Excel statement. */
export function firmLines(firm: Business): string[] {
  return [firm.address, `GSTIN: ${firm.gstin}`, ...(firm.msmeUdhyamNo ? [`MSME Udyam no.: ${firm.msmeUdhyamNo}`] : [])];
}

export function statementSheet({ firm, contact, which, range, rows, totals }: StatementInput): Cell[][] {
  const bold = (text: string): Cell => ({ text, bold: true });
  const money = (paise: number): Cell => (paise ? { paise } : null);
  return [
    [bold(firm.name)],
    ...firmLines(firm).map((l): Cell[] => [l]),
    [],
    [bold(`Statement of ${contact.name}${contact.contactType === "both" ? ` (as ${which})` : ""}`)],
    [[contact.city, contact.gstin && `GSTIN ${contact.gstin}`].filter(Boolean).join(", ")],
    [`${formatDate(range.from)} to ${formatDate(range.to)}`],
    [],
    ["Date", "Type", "Bill no.", "Details", "Debit", "Credit", "Balance", "Dr/Cr"].map(bold),
    [{ date: range.from }, null, null, "Opening balance", null, null, { paise: Math.abs(totals.opening) }, side(totals.opening)],
    ...rows.map((r): Cell[] => [
      { date: r.date },
      STATEMENT_TYPE[r.type],
      r.billNo,
      r.details,
      money(r.debit),
      money(r.credit),
      { paise: Math.abs(r.balance) },
      side(r.balance),
    ]),
    [null, null, null, bold("Total"), { paise: totals.debit, bold: true }, { paise: totals.credit, bold: true }],
    [null, null, null, bold("Closing balance"), null, null, { paise: Math.abs(totals.closing), bold: true }, bold(side(totals.closing))],
  ];
}

export const SHEET_WIDTHS = [12, 11, 18, 44, 15, 15, 16, 7];

/** "Statement SHYAM TRADERS 2026-04-01 to 2027-03-31.xlsx", without characters Windows refuses. */
export function statementFilename({ contact, range }: Pick<StatementInput, "contact" | "range">): string {
  return `Statement ${contact.name.replace(/[\\/:*?"<>|]/g, " ").trim()} ${range.from} to ${range.to}.xlsx`;
}
