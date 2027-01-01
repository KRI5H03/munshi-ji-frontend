import type { AccountBill, BillState, OpeningState } from "@/lib/types";

export type PreviewLine = { id: string; /** null = the opening balance */ billNo: string | null; date: string; due: number; paidNow: number; clears: boolean };

/**
 * What a new receipt would clear, before saving: the opening balance first, then bills. The server already applied earlier receipts
 * oldest bill first, so new money goes on to the bills still due, oldest first (FIFO).
 * `bills` must be OLDEST FIRST, as the server orders them (date, then bill no.). amount + kasar both count.
 */
export function previewReceipt(bills: AccountBill[], amount: number, kasar: number, opening: OpeningState | null = null) {
  let pot = amount + kasar;
  const lines: PreviewLine[] = [];
  if (opening && opening.due > 0) {
    const paidNow = Math.min(pot, opening.due);
    pot -= paidNow;
    lines.push({ id: "opening", billNo: null, date: opening.asOn, due: opening.due, paidNow, clears: paidNow === opening.due });
  }
  const open = bills.filter((b) => b.state !== "cancelled" && b.due > 0);
  for (const b of open) {
    if (pot <= 0) break;
    const paidNow = Math.min(pot, b.due);
    pot -= paidNow;
    lines.push({ id: b.id, billNo: b.billNo, date: b.date, due: b.due, paidNow, clears: paidNow === b.due });
  }
  return { lines, toSurplus: pot };
}

export const STATE_LABEL: Record<BillState, string> = {
  paid: "Paid",
  part_paid: "Part-paid",
  unpaid: "Unpaid",
  cancelled: "Cancelled",
};
