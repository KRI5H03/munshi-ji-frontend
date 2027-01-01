import Link from "next/link";
import { tdNum, th, thNum } from "@/components/summary/common";
import { Card, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import type { Gst, GstRow, YearSummary } from "@/lib/api/summary";
import { formatMonth, formatPaise, formatRupees } from "@/lib/money";
import { GST_COLUMNS, GST_NOTE, gstTotal, periodHref } from "@/lib/summary";
import { cn } from "@/lib/utils";

const TAXES: { key: keyof Gst; label: string }[] = [
  { key: "cgst", label: "CGST" },
  { key: "sgst", label: "SGST" },
  { key: "igst", label: "IGST" },
];

function StartText({ gst }: { gst: YearSummary["gst"] }) {
  const o = gst.opening;
  return (
    <p className="num">
      {o
        ? `Starts in ${formatMonth(o.month)} with your opening credit: CGST ${formatRupees(o.cgst)}, SGST ${formatRupees(o.sgst)}, IGST ${formatRupees(o.igst)}. Bills before that are not counted here. `
        : gst.startsIn
          ? `Starts in ${formatMonth(gst.startsIn)}, the month of your first bill, with no credit. `
          : ""}
      <Link href="/settings" className="no-print font-semibold text-accent-foreground underline-offset-4 hover:underline">
        {o ? "Change the opening credit" : "Set an opening credit"}
      </Link>
    </p>
  );
}

/** Each month in order: the month's total, then CGST, SGST and IGST under it. */
export function GstToPay({ data }: { data: YearSummary }) {
  const { rows } = data.gst;
  const first = "px-3 py-1 whitespace-nowrap";
  const sum = (pick: (r: GstRow) => Gst) => formatPaise(rows.reduce((s, r) => s + gstTotal(pick(r)), 0));
  return (
    <div className="grid grid-cols-1 gap-4">
      <StartText gst={data.gst} />
      {rows.length === 0 ? (
        <p className="text-muted-foreground">Nothing to count in this year.</p>
      ) : (
        <Card className="print-flat overflow-x-auto p-0 sm:p-0">
          <table className={`statement ${tableCls}`} aria-label="GST to pay">
            <thead className="border-b border-border bg-muted/60 text-muted-foreground">
              <tr>
                <th className={th}>Month</th>
                {GST_COLUMNS.map((c) => (
                  <th key={c.key} className={thNum}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            {rows.map((r) => (
              <tbody key={r.month} data-month={r.month} className="border-b border-border">
                <OpenRow href={periodHref(data.fy, r.month)} className="font-semibold">
                  <td className={first}>{formatMonth(r.month)}</td>
                  {GST_COLUMNS.map((c) => (
                    <td key={c.key} className={tdNum}>
                      {formatPaise(gstTotal(r[c.key]))}
                    </td>
                  ))}
                </OpenRow>
                {TAXES.map((t) => (
                  <tr key={t.key} className="text-muted-foreground">
                    <td className={cn(first, "py-0.5 pl-6")}>{t.label}</td>
                    {GST_COLUMNS.map((c) => (
                      <td key={c.key} className={cn(tdNum, "py-0.5")}>
                        {formatPaise(r[c.key][t.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot className="border-t-2 border-border font-bold">
              <tr data-testid="gst-total">
                <td className={first}>Total</td>
                {GST_COLUMNS.map((c) => (
                  // Credit carried in and forward are balances: adding the months up would mean nothing.
                  <td key={c.key} className={cn(tdNum, "py-1.5")}>
                    {c.adds ? sum((r) => r[c.key]) : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
      <p className="font-semibold">{GST_NOTE}</p>
      <p className="no-print text-muted-foreground">
        “Credit used” is beside the tax it paid: IGST credit can pay CGST and SGST too. Over the three together, carried in + on purchases − used = carried forward.
      </p>
    </div>
  );
}
