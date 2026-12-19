import { api } from "@/lib/api/client";
import type { Account, AccountSideName, AccountTab, ContactWithDues, Payment, PaymentMode } from "@/lib/types";
import { PAGE_SIZE, type PageOf, type Paged, type Sort } from "@/lib/paging";
import type { ContactFilter } from "@/lib/schemas/contact";

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank" },
  { value: "cheque", label: "Cheque" },
];

export const modeLabel = (mode: PaymentMode) => PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;

/**
 * GET /api/contacts?withDues=1: one page of the Customers list (A to Z) with what each party owes.
 * Search (name or city) and the All / Customers / Suppliers filter run on the server, over every party.
 */
export async function listContactsWithDues(
  { q, type, page }: { q: string; type: ContactFilter; page: number },
  signal?: AbortSignal,
): Promise<PageOf<ContactWithDues>> {
  const res = await api<{ contacts: ContactWithDues[] } & Paged>("/contacts", {
    query: { q: q || undefined, type: type === "all" ? undefined : type, withDues: "1", page: String(page), pageSize: String(PAGE_SIZE) },
    signal,
  });
  return { rows: res.contacts, page: res.page, pageSize: res.pageSize, total: res.total };
}

export type AccountQuery = { tab?: AccountTab | undefined; side?: AccountSideName | undefined; sort: Sort; page: number; all?: boolean };

/**
 * GET /api/contacts/:id/account: the summary cards plus one page of one tab, all worked out by the
 * server now. `all` (Print) sends the whole statement.
 */
export function getAccount(id: string, q: AccountQuery, signal?: AbortSignal): Promise<Account> {
  return api<Account>(`/contacts/${encodeURIComponent(id)}/account`, {
    query: {
      tab: q.tab,
      side: q.side,
      sort: q.sort,
      page: String(q.page),
      pageSize: String(PAGE_SIZE),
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
  note?: string;
};

/** Money received from a customer. Gets the next R-number; clears the oldest bills first. */
export async function receivePayment(body: ReceiveBody): Promise<Payment> {
  return (await api<{ payment: Payment }>("/payments/receive", { method: "POST", body })).payment;
}

/** "Mark as paid": the whole purchase, on this date. */
export async function markPurchasePaid(invoiceId: string, body: { date: string; mode: PaymentMode; note?: string }): Promise<Payment> {
  return (await api<{ payment: Payment }>(`/purchases/${encodeURIComponent(invoiceId)}/pay`, { method: "POST", body })).payment;
}

/** Owner only. The payment stays, marked cancelled. */
export async function cancelPayment(id: string, reason: string): Promise<Payment> {
  return (await api<{ payment: Payment }>(`/payments/${encodeURIComponent(id)}/cancel`, { method: "POST", body: { reason } })).payment;
}
