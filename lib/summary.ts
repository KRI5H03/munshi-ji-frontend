// Names and pure helpers of the Summary pages.
import { formatMonth } from "@/lib/money";
import type { Figures, Gst, GstRow } from "@/lib/api/summary";

export type SummaryView = "month" | "quarter" | "year" | "gst";
export const VIEWS: { value: SummaryView; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Full year" },
  { value: "gst", label: "GST to pay" },
];
/** ?view= in the address; Month is the default and is left out. */
export const viewFromUrl = (raw: string | null): SummaryView => VIEWS.find((v) => v.value === raw)?.value ?? "month";

export const FIGURES: { key: keyof Figures; label: string }[] = [
  { key: "sales", label: "Sales" },
  { key: "purchases", label: "Purchases" },
  { key: "received", label: "Received" },
  { key: "paid", label: "Paid" },
  { key: "gstCollected", label: "GST collected" },
  { key: "gstPaid", label: "GST paid" },
];

export const gstTotal = (g: Gst): number => g.cgst + g.sgst + g.igst;

const isQuarter = (period: string) => /^q[1-4]$/.test(period);

/** The three months of a quarter of a year: ("2026-27", "q4") -> "January to March 2027". */
function quarterMonths(fy: string, quarter: string): string {
  const start = Number(fy.slice(0, 4));
  const names = { q1: `April to June ${start}`, q2: `July to September ${start}`, q3: `October to December ${start}`, q4: `January to March ${start + 1}` };
  return names[quarter as keyof typeof names] ?? quarter;
}

/** "2026-12" -> "December 2026", "q3" -> "October to December 2026", "year" -> "Full year 2026-27" */
export function periodTitle(fy: string, period: string): string {
  if (period === "year") return `Full year ${fy}`;
  return isQuarter(period) ? quarterMonths(fy, period) : formatMonth(period);
}

export const yearHref = (fy: string) => `/summary/${fy}`;
export const periodHref = (fy: string, period: string) => `/summary/${fy}/${period}`;
/** Where "Back" on a period goes: the year, in the view that lists it. */
export const backFromPeriod = (fy: string, period: string) => (period === "year" ? `${yearHref(fy)}?view=year` : isQuarter(period) ? `${yearHref(fy)}?view=quarter` : yearHref(fy));

/** Round numbers for the side of the chart, from 0 to at or above `max`: ₹4,30,000 -> ₹0, ₹2 L, ₹4 L, ₹6 L (in paise). */
export function chartTicks(max: number): number[] {
  const rupees = Math.max(max / 100, 1);
  const rough = rupees / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough)!;
  const ticks = [0];
  while (ticks.at(-1)! < rupees) ticks.push(ticks.length * step);
  return ticks.map((t) => Math.round(t * 100));
}

/** Short rupees for the chart's side: 50000 rupees -> "₹50,000", 250000 -> "₹2.5 L", 30000000 -> "₹3 Cr". */
export function shortRupees(paise: number): string {
  const r = paise / 100;
  const trim = (n: number) => String(Number(n.toFixed(2)));
  if (r >= 1_00_00_000) return `₹${trim(r / 1_00_00_000)} Cr`;
  if (r >= 1_00_000) return `₹${trim(r / 1_00_000)} L`;
  return `₹${r.toLocaleString("en-IN")}`;
}

/** The columns of "GST to pay", on screen, on paper and in Excel. `adds`: a total over the months makes sense. */
export const GST_COLUMNS: { key: Exclude<keyof GstRow, "month">; label: string; adds: boolean }[] = [
  { key: "collected", label: "Collected", adds: true },
  { key: "carriedIn", label: "Credit carried in", adds: false },
  { key: "purchase", label: "Credit on purchases", adds: true },
  { key: "used", label: "Credit used", adds: true },
  { key: "cash", label: "To pay in cash", adds: true },
  { key: "carried", label: "Credit carried forward", adds: false },
];
export const GST_NOTE = "Estimate. Your CA confirms the final amount.";
