import { api } from "@/lib/api/client";
import { formatRupees } from "@/lib/money";
import { PICKER_SIZE } from "@/lib/paging";
import type { Contact, ContactType, ContactUsage } from "@/lib/types";

/** For the party pickers: the first 50 parties A to Z that match `search` (name or city). */
export async function listContacts(search: string, signal?: AbortSignal): Promise<Contact[]> {
  const res = await api<{ contacts: Contact[] }>("/contacts", { query: { q: search || undefined, pageSize: String(PICKER_SIZE) }, signal });
  return res.contacts;
}

/** For the Customer box of a bill: the same, but only parties that can be billed, so no supplier takes a place. */
export async function listCustomers(search: string, signal?: AbortSignal): Promise<Contact[]> {
  const query = { q: search || undefined, type: "customers", pageSize: String(PICKER_SIZE) };
  return (await api<{ contacts: Contact[] }>("/contacts", { query, signal })).contacts;
}

export function canBeBilled(contact: Contact): boolean {
  return contact.contactType === "customer" || contact.contactType === "both";
}

/** Only suppliers and "both" can be bought from. */
export function canBeBoughtFrom(contact: Contact): boolean {
  return contact.contactType === "supplier" || contact.contactType === "both";
}

export async function getContact(id: string, signal?: AbortSignal): Promise<Contact> {
  const res = await api<{ contact: Contact }>(`/contacts/${encodeURIComponent(id)}`, { signal });
  return res.contact;
}

/** Body of POST /api/contacts. Give a GSTIN, or a state code, or both (they must match). */
export type ContactBody = {
  name: string;
  contactType: ContactType;
  city: string;
  address?: string;
  gstin?: string;
  stateCode?: string;
  pan?: string;
  phone?: string;
};

/** Note: this route returns the contact itself, not wrapped in { contact } like every other route. */
export function createContact(body: ContactBody): Promise<Contact> {
  return api<Contact>("/contacts", { method: "POST", body });
}

/** PATCH sends only what changed; a field cannot be cleared back to empty yet. */
export async function updateContact(id: string, body: Partial<ContactBody>): Promise<Contact> {
  const res = await api<{ contact: Contact }>(`/contacts/${encodeURIComponent(id)}`, { method: "PATCH", body });
  return res.contact;
}

/** GET /api/contacts/:id, the usage part: is the party on any active bill or payment? */
export async function getContactUsage(id: string, signal?: AbortSignal): Promise<ContactUsage> {
  const res = await api<{ usage: ContactUsage }>(`/contacts/${encodeURIComponent(id)}`, { signal });
  return res.usage;
}

/** "has 12 bills and owes ₹52,920": the same words the server uses when it refuses a delete. */
export function usageText(u: ContactUsage): string {
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"}`;
  const rs = (p: number) => formatRupees(p).replace(/\.00$/, "");
  const bills = u.saleBills + u.purchaseBills;
  const has = [bills > 0 ? n(bills, "bill") : "", u.payments > 0 ? n(u.payments, "payment") : "", u.openings > 0 ? "an opening balance" : ""].filter(Boolean);
  const parts = [`has ${has.join(" and ")}`, u.owesYou > 0 ? `owes ${rs(u.owesYou)}` : "", u.youOwe > 0 ? `you owe them ${rs(u.youOwe)}` : ""].filter(Boolean);
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** Soft delete: old bills keep their copy of the party's details. Refused (409 CONTACT_IN_USE) while in use. */
export function deleteContact(id: string): Promise<void> {
  return api<void>(`/contacts/${encodeURIComponent(id)}`, { method: "DELETE" });
}
