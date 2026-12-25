import { api } from "@/lib/api/client";
import type { PurchaseDetail, PurchaseInvoice, PurchaseRow, PaymentMode } from "@/lib/types";
import { PAGE_SIZE, type PageOf, type Paged, type Sort } from "@/lib/paging";

/** GET /api/purchases: one page, newest first (or oldest). `q` matches supplier name or supplier bill no. */
export async function listPurchases(
  { q, sort, page }: { q: string; sort: Sort; page: number },
  signal?: AbortSignal,
): Promise<PageOf<PurchaseRow>> {
  const res = await api<{ purchases: PurchaseRow[] } & Paged>("/purchases", {
    query: { q: q || undefined, sort: sort === "oldest" ? "oldest" : undefined, page: String(page), pageSize: String(PAGE_SIZE) },
    signal,
  });
  return { rows: res.purchases, page: res.page, pageSize: res.pageSize, total: res.total };
}

/** GST slabs a supplier's bill can carry, in basis points (5% = 500). */
export const PURCHASE_GST_RATES_BP = [0, 500, 1200, 1800, 2800, 4000] as const;

/**
 * One purchase line. Qty in thousandths (45.5 = 45500); an item line takes whole pieces only.
 * An item line may leave out gstRateBp: the server then uses the garment rule. A raw-material
 * line has no item and no stock.
 */
export type PurchaseLineBody =
  | { kind: "item"; itemId: string; qtyMilli: number; rate: number; gstRateBp?: number }
  | {
      kind: "free";
      description: string;
      hsnCode: string;
      qtyMilli: number;
      unit: string;
      rate: number;
      gstRateBp: number;
    };

/**
 * Body of POST /api/purchases. Money in paise, discounts in milli-percent.
 * shippingCost and transportType are stored only; they do not change the GST or the total.
 */
export type CreatePurchaseBody = {
  date: string;
  supplierContactId: string;
  supplierInvoiceNo: string;
  lines: PurchaseLineBody[];
  discounts: number[];
  shippingCost: number;
  transportType?: string;
  grRrNo?: string;
  transport?: string;
  vehicleNo?: string;
  station?: string;
  /** "Paid" on the form: paid in full on the bill date. Left out = not paid. */
  paid?: { mode: PaymentMode; bankId?: string | undefined };
};

/** Saves the purchase: stock goes up and the supplier's account gets a credit. */
export async function createPurchase(body: CreatePurchaseBody): Promise<PurchaseInvoice> {
  const res = await api<{ invoice: PurchaseInvoice }>("/purchases", { method: "POST", body });
  return res.invoice;
}

/** GET /api/purchases/:id: the purchase with its lines and tax summary. */
export function getPurchase(id: string, signal?: AbortSignal): Promise<PurchaseDetail> {
  return api<PurchaseDetail>(`/purchases/${encodeURIComponent(id)}`, { signal });
}

/**
 * POST /api/purchases/:id/cancel (owner only). Stock of item lines goes back down and the supplier's
 * account gets a matching debit. Refused with INSUFFICIENT_STOCK when some of the items were already sold.
 */
export async function cancelPurchase(id: string, reason: string): Promise<PurchaseInvoice> {
  const res = await api<{ invoice: PurchaseInvoice }>(`/purchases/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: { reason },
  });
  return res.invoice;
}
