import { QueryClient } from "@tanstack/react-query";
import { isApiError } from "@/lib/api/client";

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retrying a 4xx only repeats the same answer; retry once for network and server faults.
        retry: (failures, error) => failures < 1 && !(isApiError(error) && error.status >= 400 && error.status < 500),
      },
      mutations: { retry: false },
    },
  });
}

/** Every firm-scoped key starts with the firm id, so two firms never share cached rows. */
export const keys = {
  me: ["me"] as const,
  firm: (businessId: string) => ["firm", businessId] as const,
  /** Prefix for every bill list of a firm; invalidate this after saving a bill. */
  sales: (businessId: string) => ["firm", businessId, "sales"] as const,
  salesPage: (businessId: string, q: { q: string; sort: string; page: number }) => ["firm", businessId, "sales", "list", q] as const,
  salesDay: (businessId: string, date: string) => ["firm", businessId, "sales", "day", date] as const,
  sale: (businessId: string, id: string) => ["firm", businessId, "sales", "one", id] as const,
  /** Prefix for every purchase list of a firm; invalidate this after saving or cancelling a purchase. */
  purchases: (businessId: string) => ["firm", businessId, "purchases"] as const,
  purchasesPage: (businessId: string, q: { q: string; sort: string; page: number }) =>
    ["firm", businessId, "purchases", "list", q] as const,
  purchase: (businessId: string, id: string) => ["firm", businessId, "purchases", "one", id] as const,
  /** Prefix for every item list; invalidate after a bill is saved, since stock changes. */
  items: (businessId: string) => ["firm", businessId, "items"] as const,
  /** Every item list (searches), but not single items: refresh these after a delete. */
  itemLists: (businessId: string) => ["firm", businessId, "items", "list"] as const,
  itemsSearch: (businessId: string, search: string) => ["firm", businessId, "items", "list", { search }] as const,
  itemsPage: (businessId: string, q: { q: string; page: number }) => ["firm", businessId, "items", "list", "page", q] as const,
  item: (businessId: string, id: string) => ["firm", businessId, "items", "one", id] as const,
  contacts: (businessId: string) => ["firm", businessId, "contacts"] as const,
  /** Every contact list (searches), but not single contacts: refresh these after a delete. */
  contactLists: (businessId: string) => ["firm", businessId, "contacts", "list"] as const,
  contactsSearch: (businessId: string, search: string) => ["firm", businessId, "contacts", "list", { search }] as const,
  /** The Customer box of a bill: only parties that can be billed. */
  customersSearch: (businessId: string, search: string) => ["firm", businessId, "contacts", "list", { search, type: "customers" }] as const,
  contactsPage: (businessId: string, q: { q: string; type: string; sort: string; page: number }) =>
    ["firm", businessId, "contacts", "list", "page", q] as const,
  contact: (businessId: string, id: string) => ["firm", businessId, "contacts", "one", id] as const,
  contactUsage: (businessId: string, id: string) => ["firm", businessId, "contacts", "one", id, "usage"] as const,
  /** The party page; invalidate the firm's "accounts" after any bill or payment. */
  accounts: (businessId: string) => ["firm", businessId, "accounts"] as const,
  account: (businessId: string, id: string, q: { tab?: string | undefined; side?: string | undefined; sort: string; page: number; from?: string | undefined; to?: string | undefined; all?: boolean }) =>
    ["firm", businessId, "accounts", id, q] as const,
  banks: (businessId: string) => ["firm", businessId, "banks"] as const,
  gstOpening: (businessId: string) => ["firm", businessId, "gst-opening"] as const,
  /** The Summary pages. Read fresh every time one is opened (staleTime 0), so bills need not refresh them;
   *  payments do, because F6 can save one on top of an open Summary page. */
  summary: (businessId: string, ...what: unknown[]) => ["firm", businessId, "summary", ...what] as const,
  profile: (businessId: string) => ["firm", businessId, "profile"] as const,
};
