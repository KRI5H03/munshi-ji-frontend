import { api } from "@/lib/api/client";
import type { Item } from "@/lib/types";
import { PAGE_SIZE, PICKER_SIZE, type PageOf, type Paged } from "@/lib/paging";

/** For the item pickers: the first 50 items A to Z that match `search` (description or design no.). */
export async function listItems(search: string, signal?: AbortSignal): Promise<Item[]> {
  const res = await api<{ items: Item[] }>("/items", { query: { q: search || undefined, pageSize: String(PICKER_SIZE) }, signal });
  return res.items;
}

/** GET /api/items: one page A to Z, with the total over every match. */
export async function listItemsPage({ q, page }: { q: string; page: number }, signal?: AbortSignal): Promise<PageOf<Item>> {
  const res = await api<{ items: Item[] } & Paged>("/items", {
    query: { q: q || undefined, page: String(page), pageSize: String(PAGE_SIZE) },
    signal,
  });
  return { rows: res.items, page: res.page, pageSize: res.pageSize, total: res.total };
}

export async function getItem(id: string, signal?: AbortSignal): Promise<Item> {
  const res = await api<{ item: Item }>(`/items/${encodeURIComponent(id)}`, { signal });
  return res.item;
}

export type ItemBody = { description: string; hsnCode: string; designNo: string | null; unit: string };

/** Opening stock is given only here; after that stock moves only through bills. */
export async function createItem(body: ItemBody & { openingStock: number }): Promise<Item> {
  const res = await api<{ item: Item }>("/items", { method: "POST", body });
  return res.item;
}

/** PATCH sends only what changed. Stock cannot be edited. */
export async function updateItem(id: string, body: Partial<ItemBody>): Promise<Item> {
  const res = await api<{ item: Item }>(`/items/${encodeURIComponent(id)}`, { method: "PATCH", body });
  return res.item;
}

/** Soft delete: old bills keep their copy of the item's details. */
export function deleteItem(id: string): Promise<void> {
  return api<void>(`/items/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * POST /api/items/:id/adjust: add (positive) or remove (negative) stock by hand, with a note.
 * Fails with 409 INSUFFICIENT_STOCK when stock would go below 0.
 */
export async function adjustStock(id: string, body: { change: number; note: string }): Promise<Item> {
  const res = await api<{ item: Item }>(`/items/${encodeURIComponent(id)}/adjust`, { method: "POST", body });
  return res.item;
}
