import { Card, btnOutline, btnPrimary } from "@/components/ui/kit";
import { amountInWords } from "@/lib/amount-in-words";
import type { BillPreview } from "@/lib/bill/calc";
import { formatBp, formatPercentMilli, formatRupees, formatSigned } from "@/lib/money";
import { cn } from "@/lib/utils";

const kbd = "ml-2 hidden rounded border px-1.5 font-sans text-sm font-medium sm:inline";

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", strong && "font-semibold")}>
      <dt>{label}</dt>
      <dd className="num text-right whitespace-nowrap">{value}</dd>
    </div>
  );
}

/** The bill's total as you type, worked out with the server's rules. The saved bill shows the server's figures. */
export function TotalsPanel({
  preview,
  interState,
  hasLines,
  dateHasNoRule,
  incompleteLines,
  saving,
  shortcut,
  printShortcut,
  error,
  saveLabel = "Save bill",
  note = "Saving gives the bill its number and opens the next blank bill.",
  afterTotal,
  emptyText,
  incompleteText,
}: {
  preview: BillPreview | null;
  interState: boolean;
  hasLines: boolean;
  dateHasNoRule: boolean;
  incompleteLines: number;
  saving: boolean;
  shortcut: string;
  /** Given on a sale bill: adds the "Save and print" button. */
  printShortcut?: string;
  error: React.ReactNode;
  saveLabel?: string;
  /** The line under the save button. */
  note?: string;
  /** Shown under the grand total, like a purchase's shipping cost (which is not part of it). */
  afterTotal?: React.ReactNode;
  /** Replaces "Enter pieces and rate…" / "Add an item…" when there is no total yet. */
  emptyText?: string;
  /** Replaces the "n items have no pieces or rate yet" warning. */
  incompleteText?: (count: number) => string;
}) {
  return (
    <Card className="xl:sticky xl:top-6" aria-labelledby="bill-total-title">
      <h2 id="bill-total-title" className="text-xl font-bold">
        Total
      </h2>

      {preview ? (
        <>
          <dl className="mt-4 grid gap-3 text-lg">
            <Row label="Gross" value={formatRupees(preview.gross)} />
            {preview.discounts.map((d) => (
              <Row
                key={d.seq}
                label={`Discount ${formatPercentMilli(d.percentMilli)}`}
                value={formatRupees(-d.amount)}
              />
            ))}
            <Row label="Taxable" value={formatRupees(preview.taxable)} strong />
            {preview.rates.flatMap((r) =>
              interState
                ? [<Row key={`i${r.gstRateBp}`} label={`IGST ${formatBp(r.gstRateBp)}`} value={formatRupees(r.igst)} />]
                : [
                    <Row key={`c${r.gstRateBp}`} label={`CGST ${formatBp(r.gstRateBp / 2)}`} value={formatRupees(r.cgst)} />,
                    <Row key={`s${r.gstRateBp}`} label={`SGST ${formatBp(r.gstRateBp / 2)}`} value={formatRupees(r.sgst)} />,
                  ],
            )}
            <Row label="Round off" value={formatSigned(preview.roundOff)} />
          </dl>
          <div className="mt-4 flex items-baseline justify-between gap-4 border-t border-border pt-4">
            <span className="text-lg font-bold">Grand total</span>
            <output className="num text-3xl font-bold" aria-live="polite">
              {formatRupees(preview.grandTotal)}
            </output>
          </div>
          <p className="mt-2 text-muted-foreground">{amountInWords(preview.grandTotal)}</p>
          {afterTotal}
          {incompleteLines > 0 && (
            <p className="mt-3 font-medium text-amber-800">
              {incompleteText ? (
                incompleteText(incompleteLines)
              ) : (
                <>
                  {incompleteLines === 1 ? "1 item has" : `${incompleteLines} items have`} no pieces or rate yet and
                  {incompleteLines === 1 ? " is" : " are"} not counted.
                </>
              )}
            </p>
          )}
        </>
      ) : (
        <p className="mt-3 text-lg text-muted-foreground">
          {dateHasNoRule
            ? "There is no GST rule for this date. Check the bill date."
            : (emptyText ??
              (hasLines ? "Enter pieces and rate to see the total." : "Add an item to see the total."))}
        </p>
      )}

      {error}

      <button type="submit" value="save" disabled={saving} className={cn(btnPrimary, "mt-6 h-14 w-full text-lg")}>
        {saving ? "Saving" : saveLabel}
        {!saving && <kbd className={cn(kbd, "border-primary-foreground/40")}>{shortcut}</kbd>}
      </button>
      {printShortcut && (
        <button type="submit" value="print" disabled={saving} className={cn(btnOutline, "mt-3 h-14 w-full text-lg")}>
          Save and print
          <kbd className={cn(kbd, "border-input")}>{printShortcut}</kbd>
        </button>
      )}
      <p className="mt-3 text-muted-foreground">{note}</p>
    </Card>
  );
}
