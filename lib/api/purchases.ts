import { api } from "@/lib/api/client";
import type { PurchaseDetail, PurchaseInvoice, PurchaseRow } from "@/lib/types";

/** GET /api/purchases: newest first, at most 100. `search` matches supplier name or supplier bill no. */
export async function listPurchases(search: string, signal?: AbortSignal): Promise<PurchaseRow[]> {
  const res = await api<{ purchases: PurchaseRow[] }>("/purchases", { query: { search: search || undefined }, signal });
  return res.purchases;
}

/** The API returns at most this many purchases per list. */
export const PURCHASES_LIMIT = 100;

/**
 * Body of POST /api/purchases. Money in paise, discounts in milli-percent.
 * shippingCost and transportType are stored only; they do not change the GST or the total.
 */
export type CreatePurchaseBody = {
  date: string;
  supplierContactId: string;
  supplierInvoiceNo: string;
  lines: { itemId: string; qty: number; rate: number }[];
  discounts: number[];
  shippingCost: number;
  transportType?: string;
  grRrNo?: string;
  transport?: string;
  vehicleNo?: string;
  station?: string;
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
 * POST /api/purchases/:id/cancel (owner only). Stock goes back down and the supplier's account gets
 * a matching debit. Refused with INSUFFICIENT_STOCK when some of the goods were already sold.
 */
export async function cancelPurchase(id: string, reason: string): Promise<PurchaseInvoice> {
  const res = await api<{ invoice: PurchaseInvoice }>(`/purchases/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: { reason },
  });
  return res.invoice;
}
