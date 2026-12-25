import type { Item } from "@/lib/types";

/** "BC-101, HSN 62114290, 40 in stock"; what an item has none of is left out. */
export function itemMeta(item: Item, stock: boolean): string {
  return [item.designNo, `HSN ${item.hsnCode}`, stock ? `${item.stockQty} in stock` : null].filter(Boolean).join(", ");
}

/** One line for pickers and screen readers: "KURTA, BC-101, 40 in stock". */
export function itemText(item: Item, stock: boolean): string {
  return [item.description, item.designNo, stock ? `${item.stockQty} in stock` : null].filter(Boolean).join(", ");
}

/** "KURTA (BC-101)", or "KURTA" when it has no design no. */
export function itemName(item: Item): string {
  return item.designNo ? `${item.description} (${item.designNo})` : item.description;
}
