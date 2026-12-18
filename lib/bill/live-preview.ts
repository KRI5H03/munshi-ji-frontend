import { previewBill, type BillPreview, type PreviewLine } from "@/lib/bill/calc";
import { parsePercent, parseQty, parseRupees } from "@/lib/bill/parse";
import { qtyProblem, rateProblem, type BillLineValues } from "@/lib/schemas/sale";

export type LivePreview = {
  preview: BillPreview | null;
  /** Lines with valid pieces and rate; only these are counted. */
  completeLines: number;
  /** GST rate decided for each counted line, by its index in the form. */
  lineRate: Map<number, number | undefined>;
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
  const percents: number[] = [];
  for (const d of values.discounts) {
    if (!d.trim()) break;
    const milli = parsePercent(d);
    if (milli === null) break;
    percents.push(milli);
  }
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
