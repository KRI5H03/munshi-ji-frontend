import { previewBill, previewPurchase, type BillPreview, type PreviewLine, type PurchasePreviewLine } from "@/lib/bill/calc";
import { parsePercent, parseQty, parseRupees } from "@/lib/bill/parse";
import { lineProblems, lineQtyMilli, type PurchaseLineValues } from "@/lib/schemas/purchase";
import { qtyProblem, rateProblem, type BillLineValues } from "@/lib/schemas/sale";

export type LivePreview = {
  preview: BillPreview | null;
  /** Lines with valid pieces and rate; only these are counted. */
  completeLines: number;
  /** GST rate decided for each counted line, by its index in the form. */
  lineRate: Map<number, number | undefined>;
  /** Purchases: the garment-rule rate of each counted item line, whatever is picked on it. */
  ruleRate?: Map<number, number | undefined>;
  /** Lines are complete and the date is fine, but no GST rule covers the date. */
  dateHasNoRule: boolean;
};

/**
 * The totals as typed, for New bill and New purchase. Integer maths only, the server's rules.
 * Lines still missing pieces or rate are left out; discounts count up to the first empty or wrong one.
 */
export function livePreview(
  values: { date: string; lines: BillLineValues[]; discounts: string[] },
  interState: boolean,
): LivePreview {
  const complete: { index: number; line: PreviewLine }[] = [];
  values.lines.forEach((l, index) => {
    const qty = parseQty(l.qty);
    const rate = parseRupees(l.rate);
    if (qty && qty >= 1 && rate !== null && !qtyProblem(l.qty) && !rateProblem(l.rate)) {
      complete.push({ index, line: { qty, rate, hsnCode: l.item.hsnCode } });
    }
  });
  const percents = discountsAsTyped(values.discounts);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(values.date);
  const preview =
    complete.length > 0 && dateOk
      ? previewBill(
          complete.map((c) => c.line),
          percents,
          values.date,
          interState,
        )
      : null;
  return {
    preview,
    completeLines: complete.length,
    lineRate: new Map(complete.map((c, i) => [c.index, preview?.lineRates[i]])),
    dateHasNoRule: complete.length > 0 && dateOk && preview === null,
  };
}

/** Discounts count up to the first empty or wrong one. */
function discountsAsTyped(discounts: string[]): number[] {
  const percents: number[] = [];
  for (const d of discounts) {
    if (!d.trim()) break;
    const milli = parsePercent(d);
    if (milli === null) break;
    percents.push(milli);
  }
  return percents;
}

/**
 * The totals of New purchase as typed. Each line's GST % comes from its own dropdown; an item line
 * left "as per rule" uses the garment rule. `locked` (supplier chosen, no GSTIN) puts every line
 * at 0%. Lines with any problem left are not counted.
 */
export function livePurchasePreview(
  values: { date: string; lines: PurchaseLineValues[]; discounts: string[] },
  interState: boolean,
  locked: boolean,
): LivePreview {
  const complete: { index: number; line: PurchasePreviewLine }[] = [];
  values.lines.forEach((l, index) => {
    if (Object.keys(lineProblems(l, locked)).length > 0) return;
    complete.push({
      index,
      line: {
        qtyMilli: lineQtyMilli(l)!,
        rate: parseRupees(l.rate)!,
        hsnCode: l.kind === "item" ? l.item!.hsnCode : l.hsnCode.trim(),
        isItem: l.kind === "item",
        gstRateBp: l.gst ? Number(l.gst) : null,
      },
    });
  });
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(values.date);
  const percents = discountsAsTyped(values.discounts);
  const run = (lines: PurchasePreviewLine[], gstLocked: boolean) =>
    previewPurchase(lines, percents, values.date, interState, !gstLocked);
  const ready = complete.length > 0 && dateOk;
  const preview = ready ? run(complete.map((c) => c.line), locked) : null;
  // The rule's rate for each item line, so "As per rule (5%)" still shows after another rate is picked.
  const byRule = ready ? run(complete.map((c) => ({ ...c.line, gstRateBp: c.line.isItem ? null : 0 })), false) : null;
  return {
    preview,
    completeLines: complete.length,
    lineRate: new Map(complete.map((c, i) => [c.index, preview?.lineRates[i]])),
    ruleRate: new Map(complete.filter((c) => c.line.isItem).map((c) => [c.index, byRule?.lineRates[complete.indexOf(c)]])),
    dateHasNoRule: ready && preview === null,
  };
}
