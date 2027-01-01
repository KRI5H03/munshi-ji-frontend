import { api } from "@/lib/api/client";
import type { Account, AccountSideName, AccountTab, ContactWithDues, Payment, PaymentMode } from "@/lib/types";
import { PAGE_SIZE, type PageOf, type Paged, type Sort, type ContactSort } from "@/lib/paging";
import type { ContactFilter } from "@/lib/schemas/contact";

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank" },
  { value: "cheque", label: "Cheque" },
];

export const modeLabel = (mode: PaymentMode) => PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;

/**
 * GET /api/contacts?withDues=1: one page of the Customers list with what each party owes.
 * Search (name or city), the All / Customers / Suppliers filter and the sort run on the server, over every party.
 */
export async function listContactsWithDues(
  { q, type, sort, page }: { q: string; type: ContactFilter; sort: ContactSort; page: number },
  signal?: AbortSignal,
): Promise<PageOf<ContactWithDues>> {
  const res = await api<{ contacts: ContactWithDues[] } & Paged>("/contacts", {
    query: { q: q || undefined, type: type === "all" ? undefined : type, sort: sort === "name" ? undefined : sort, withDues: "1", page: String(page), pageSize: String(PAGE_SIZE) },
    signal,
  });
  return { rows: res.contacts, page: res.page, pageSize: res.pageSize, total: res.total };
}

export type AccountQuery = { tab?: AccountTab | undefined; side?: AccountSideName | undefined; sort: Sort; page: number; from?: string | undefined; to?: string | undefined; all?: boolean };

/**
 * GET /api/contacts/:id/account: the summary cards plus one page of one tab, all worked out by the
 * server now. `from`/`to` are for the
 * statement; `all` (Print, Excel) sends every line of those dates.
 */
export function getAccount(id: string, q: AccountQuery, signal?: AbortSignal): Promise<Account> {
  return api<Account>(`/contacts/${encodeURIComponent(id)}/account`, {
    query: {
      tab: q.tab,
      side: q.side,
      sort: q.sort,
      page: String(q.page),
      pageSize: String(PAGE_SIZE),
      from: q.from,
      to: q.to,
      all: q.all ? "1" : undefined,
    },
    signal,
  });
}

export type ReceiveBody = {
  contactId: string;
  date: string;
  amount: number;
  kasar: number;
  mode: PaymentMode;
  /** UPI, bank, cheque: required once the firm has a bank. */
  bankId?: string | undefined;
  note?: string;
};

/** Money received from a customer. Gets the next R-number; clears the opening balance, then the oldest bills. */
export async function receivePayment(body: ReceiveBody): Promise<Payment> {
  return (await api<{ payment: Payment }>("/payments/receive", { method: "POST", body })).payment;
}

/** "Mark as paid": the whole purchase, on this date. */
export async function markPurchasePaid(invoiceId: string, body: { date: string; mode: PaymentMode; bankId?: string | undefined; note?: string }): Promise<Payment> {
  return (await api<{ payment: Payment }>(`/purchases/${encodeURIComponent(invoiceId)}/pay`, { method: "POST", body })).payment;
}

/** Part (or all) of a supplier's opening balance. */
export async function payOpening(body: Omit<ReceiveBody, "kasar">): Promise<Payment> {
  return (await api<{ payment: Payment }>("/payments/pay-opening", { method: "POST", body })).payment;
}

/** Owner only. Amount 0 removes it (the answer is then null). */
export async function setOpening(
  contactId: string,
  body: { side: AccountSideName; amount: number; asOn: string },
): Promise<{ amount: number; asOn: string } | null> {
  const res = await api<{ opening: { amount: number; asOn: string } | null }>(`/contacts/${encodeURIComponent(contactId)}/opening-balance`, {
    method: "PUT",
    body,
  });
  return res.opening;
}

/** Owner only. The payment stays, marked cancelled. */
export async function cancelPayment(id: string, reason: string): Promise<Payment> {
  return (await api<{ payment: Payment }>(`/payments/${encodeURIComponent(id)}/cancel`, { method: "POST", body: { reason } })).payment;
}
