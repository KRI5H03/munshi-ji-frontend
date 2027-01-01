import { api } from "@/lib/api/client";
import type { Invoice, SaleDetail, SaleRow } from "@/lib/types";
import { PAGE_SIZE, type PageOf, type Paged, type Sort } from "@/lib/paging";

/**
 * GET /api/sales: one page of bills, newest first (or oldest), plus the total over every match.
 * `q` matches customer name or bill number, over all bills.
 */
export async function listSales(
  { q, sort, page }: { q: string; sort: Sort; page: number },
  signal?: AbortSignal,
): Promise<PageOf<SaleRow>> {
  const res = await api<{ sales: SaleRow[] } & Paged>("/sales", {
    query: { q: q || undefined, sort: sort === "oldest" ? "oldest" : undefined, page: String(page), pageSize: String(PAGE_SIZE) },
    signal,
  });
  return { rows: res.sales, page: res.page, pageSize: res.pageSize, total: res.total };
}

/** GET /api/sales/day: Bills today / Sales today, over every active bill of that date. */
export function salesOnDay(date: string, signal?: AbortSignal): Promise<{ count: number; total: number }> {
  return api("/sales/day", { query: { date }, signal });
}

/** Body of POST /api/sales. Money in paise, discounts in milli-percent. */
export type CreateSaleBody = {
  date: string;
  billedToContactId: string;
  shippedToContactId?: string;
  lines: { itemId: string; qty: number; rate: number }[];
  discounts: number[];
  grRrNo?: string;
  transport?: string;
  vehicleNo?: string;
  station?: string;
  /** Made once per form: the same form sent twice is one bill. */
  saveKey?: string;
};

export async function createSale(body: CreateSaleBody): Promise<Invoice> {
  const res = await api<{ invoice: Invoice }>("/sales", { method: "POST", body });
  return res.invoice;
}

export type LastRate = { itemId: string; rate: number; date: string };

/** GET /api/sales/last-rates: what this customer last paid for each item. Never bought: not in the answer. */
export async function lastRates(customerId: string, itemIds: string[]): Promise<LastRate[]> {
  const query = { customerId, itemIds: [...new Set(itemIds)].join(",") };
  return (await api<{ rates: LastRate[] }>("/sales/last-rates", { query })).rates;
}

/** GET /api/sales/:id: everything needed to show or print one bill. */
export function getSale(id: string, signal?: AbortSignal): Promise<SaleDetail> {
  return api<SaleDetail>(`/sales/${encodeURIComponent(id)}`, { signal });
}

/**
 * POST /api/sales/:id/cancel (owner only). The bill keeps its number and stays in the list as
 * cancelled; stock goes back and the customer's ledger gets a matching credit.
 */
export async function cancelSale(id: string, reason: string): Promise<Invoice> {
  const res = await api<{ invoice: Invoice }>(`/sales/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: { reason },
  });
  return res.invoice;
}
