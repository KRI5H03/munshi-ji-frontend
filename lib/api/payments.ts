import { api } from "@/lib/api/client";
import type { Account, ContactWithDues, Payment, PaymentMode } from "@/lib/types";

export const PAYMENT_MODES: { value: PaymentMode; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank" },
  { value: "cheque", label: "Cheque" },
];

export const modeLabel = (mode: PaymentMode) => PAYMENT_MODES.find((m) => m.value === mode)?.label ?? mode;

/** GET /api/contacts?withDues=1: the Customers list with what each party owes. */
export async function listContactsWithDues(search: string, signal?: AbortSignal): Promise<ContactWithDues[]> {
  const res = await api<{ contacts: ContactWithDues[] }>("/contacts", {
    query: { search: search || undefined, withDues: "1" },
    signal,
  });
  return res.contacts;
}

/** GET /api/contacts/:id/account: the party page, all worked out by the server now. */
export function getAccount(id: string, order: "newest" | "oldest", signal?: AbortSignal): Promise<Account> {
  return api<Account>(`/contacts/${encodeURIComponent(id)}/account`, { query: { order }, signal });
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
