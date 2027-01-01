"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { PartyLink } from "@/components/customers/party-link";
import { CancelPurchaseButton } from "@/components/purchases/cancel-purchase";
import { SHIPPING_NOTE } from "@/components/purchases/new-purchase";
import { CancelPaymentButton } from "@/components/payments/cancel-payment";
import { MarkPaidButton } from "@/components/payments/mark-paid";
import { modeLabel } from "@/lib/api/payments";
import { Card, btnOutline } from "@/components/ui/kit";
import { ListError } from "@/components/ui/list-states";
import { useTrackStock } from "@/hooks/use-track-stock";
import { useFirmId } from "@/hooks/use-firm-id";
import { isApiError } from "@/lib/api/client";
import { getPurchase } from "@/lib/api/purchases";
import { amountInWords } from "@/lib/amount-in-words";
import { formatQtyMilli } from "@/lib/bill/parse";
import { formatBp, formatDate, formatPaise, formatPercentMilli, formatRupees, formatSigned } from "@/lib/money";
import { keys } from "@/lib/query";
import { currentBusiness, useSession } from "@/lib/session";
import { stateName } from "@/lib/states";
import type { PurchaseDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

export function PurchaseViewPlaceholder() {
  return (
    <div role="status" aria-label="Loading purchase" className="grid gap-6">
      <Card className="h-24 animate-pulse" />
      <Card className="h-40 animate-pulse" />
      <Card className="h-64 animate-pulse" />
    </div>
  );
}

/** When it was cancelled, in the person's own time zone. */
function cancelledOn(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", strong && "font-semibold")}>
      <dt>{label}</dt>
      <dd className="num text-right whitespace-nowrap">{value}</dd>
    </div>
  );
}

/** A purchase's place of supply is the firm's state; a supplier in another state means IGST. */
function isInterState({ invoice }: PurchaseDetail): boolean {
  return invoice.billedToStateCode !== invoice.placeOfSupply;
}

function Details({ data }: { data: PurchaseDetail }) {
  const { invoice } = data;
  const transport = [
    ["Transport type", invoice.transportType],
    ["Transport", invoice.transport],
    ["GR/RR no.", invoice.grRrNo],
    ["Vehicle no.", invoice.vehicleNo],
    ["Station", invoice.station],
  ].filter((pair): pair is [string, string] => Boolean(pair[1]));

  return (
    <Card className="grid gap-6 md:grid-cols-2">
      <div>
        <h2 className="text-xl font-bold">Supplier</h2>
        <p className="mt-3 text-lg font-bold">
          <PartyLink id={invoice.billedToContactId} name={invoice.billedToName} />
        </p>
        {invoice.billedToAddress && <p className="whitespace-pre-line">{invoice.billedToAddress}</p>}
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Detail label="State" value={`${invoice.billedToStateCode} ${stateName(invoice.billedToStateCode)}`} />
          <Detail label="GSTIN" value={<span className="num">{invoice.billedToGstin?.trim() || "—"}</span>} />
          {invoice.billedToPan && <Detail label="PAN" value={<span className="num">{invoice.billedToPan}</span>} />}
          {invoice.billedToPhone && <Detail label="Phone" value={<span className="num">{invoice.billedToPhone}</span>} />}
        </dl>
      </div>
      <div>
        <h2 className="text-xl font-bold">Bill</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <Detail label="Supplier bill no." value={<span className="num">{invoice.supplierInvoiceNo}</span>} />
          <Detail label="Bill date" value={<span className="num">{formatDate(invoice.date)}</span>} />
          <Detail label="Financial year" value={<span className="num">{invoice.fy}</span>} />
          <Detail label="GST" value={isInterState(data) ? "IGST, other state" : "CGST and SGST, same state"} />
          {transport.map(([label, value]) => (
            <Detail key={label} label={label} value={value} />
          ))}
        </dl>
      </div>
    </Card>
  );
}

function Lines({ data }: { data: PurchaseDetail }) {
  const showStock = useTrackStock() && data.stockMoved;
  const itemPieces = data.lines.reduce((sum, l) => (l.itemId === null ? sum : sum + l.qtyMilli / 1000), 0);
  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <h2 className="sr-only">Items</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-[15px] leading-5">
          <thead className="border-b border-border bg-muted/60 text-muted-foreground">
            <tr>
              <th className="px-6 py-1 font-semibold">#</th>
              <th className="px-4 py-1 font-semibold">Item</th>
              <th className="px-4 py-1 font-semibold">HSN</th>
              <th className="px-4 py-1 text-right font-semibold">Qty</th>
              <th className="px-4 py-1 text-right font-semibold">Rate (₹)</th>
              <th className="px-4 py-1 text-right font-semibold">GST</th>
              <th className="px-6 py-1 text-right font-semibold">Amount (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.lines.map((l) => (
              <tr key={l.id}>
                <td className="num px-6 py-1 text-muted-foreground">{l.lineNo}</td>
                <td className="px-4 py-1">
                  <span className="font-bold">{l.description}</span>
                  <span className="num ml-2 text-muted-foreground">{l.itemId === null ? "Raw material" : l.designNo}</span>
                </td>
                <td className="num px-4 py-1">{l.hsnCode}</td>
                <td className="num px-4 py-1 text-right whitespace-nowrap">
                  {formatQtyMilli(l.qtyMilli)} {l.unit.toLowerCase()}
                </td>
                <td className="num px-4 py-1 text-right">{formatPaise(l.rate)}</td>
                <td className="num px-4 py-1 text-right">{formatBp(l.gstRateBp)}</td>
                <td className="num px-6 py-1 text-right font-bold">{formatPaise(l.gross)}</td>
              </tr>
            ))}
          </tbody>
          {showStock && (
            <tfoot className="border-t border-border">
              <tr>
                <td className="px-6 py-1" />
                <td className="px-4 py-1 font-semibold" colSpan={2}>
                  Item pieces added to stock
                </td>
                <td className="num px-4 py-1 text-right font-semibold">{itemPieces}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

function Totals({ data }: { data: PurchaseDetail }) {
  const { invoice, taxSummary } = data;
  // Tax by rate, from the saved HSN table.
  const byRate = new Map<number, { cgst: number; sgst: number; igst: number }>();
  for (const t of taxSummary) {
    const row = byRate.get(t.gstRateBp) ?? { cgst: 0, sgst: 0, igst: 0 };
    row.cgst += t.cgst;
    row.sgst += t.sgst;
    row.igst += t.igst;
    byRate.set(t.gstRateBp, row);
  }
  const rates = [...byRate.entries()].sort((a, b) => a[0] - b[0]);
  const interState = isInterState(data);

  return (
    <Card className="xl:sticky xl:top-6" aria-labelledby="purchase-total-title">
      <h2 id="purchase-total-title" className="text-xl font-bold">
        Total
      </h2>
      <dl className="mt-4 grid gap-3 text-lg">
        <Row label="Gross" value={formatRupees(invoice.gross)} />
        {invoice.discounts.map((d) => (
          <Row key={d.seq} label={`Discount ${formatPercentMilli(d.percentMilli)}`} value={formatRupees(-d.amount)} />
        ))}
        <Row label="Taxable" value={formatRupees(invoice.taxable)} strong />
        {rates.flatMap(([bp, r]) =>
          interState
            ? [<Row key={`i${bp}`} label={`IGST ${formatBp(bp)}`} value={formatRupees(r.igst)} />]
            : [
                <Row key={`c${bp}`} label={`CGST ${formatBp(bp / 2)}`} value={formatRupees(r.cgst)} />,
                <Row key={`s${bp}`} label={`SGST ${formatBp(bp / 2)}`} value={formatRupees(r.sgst)} />,
              ],
        )}
        <Row label="Round off" value={formatSigned(invoice.roundOff)} />
      </dl>
      <div className="mt-4 flex items-baseline justify-between gap-4 border-t border-border pt-4">
        <span className="text-lg font-bold">Grand total</span>
        <span className="num text-3xl font-bold">{formatRupees(invoice.grandTotal)}</span>
      </div>
      <p className="mt-2 text-muted-foreground">{amountInWords(invoice.grandTotal)}</p>

      <div className="mt-4 border-t border-border pt-4">
        <div className="flex items-baseline justify-between gap-4 text-lg">
          <span>Shipping{invoice.transportType ? ` (${invoice.transportType})` : ""}</span>
          <span className="num whitespace-nowrap">{formatRupees(invoice.shippingCost)}</span>
        </div>
        <p className="mt-1 text-muted-foreground">{SHIPPING_NOTE}</p>
      </div>
    </Card>
  );
}

function PurchaseViewLoaded({ firmId, id }: { firmId: string; id: string }) {
  const trackStock = useTrackStock();
  const isOwner = currentBusiness(useSession())?.role === "owner";
  const purchase = useQuery({ queryKey: keys.purchase(firmId, id), queryFn: ({ signal }) => getPurchase(id, signal) });

  const title = purchase.data && `${purchase.data.invoice.supplierInvoiceNo} ${purchase.data.invoice.billedToName}`;
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = `Purchase ${title} — Munshi Ji`;
    return () => {
      document.title = before;
    };
  }, [title]);

  if (purchase.error) {
    const e = purchase.error;
    if (isApiError(e) && (e.status === 404 || e.code === "INVALID_ID")) {
      return (
        <Card className="flex max-w-2xl flex-col items-start gap-4">
          <p className="text-xl font-bold">This purchase was not found</p>
          <p className="text-muted-foreground">The link may be wrong, or the purchase belongs to another firm.</p>
          <Link href="/purchases" className={btnOutline}>
            Go to purchases
          </Link>
        </Card>
      );
    }
    return <ListError what="This purchase" error={e} onRetry={() => purchase.refetch()} />;
  }
  if (!purchase.data) return <PurchaseViewPlaceholder />;

  const { invoice, payment } = purchase.data;
  const cancelled = invoice.status === "cancelled";
  const paid = payment?.status === "active";

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">
            Purchase <span className="num">{invoice.supplierInvoiceNo}</span>
          </h1>
          <p className="mt-1 text-lg text-muted-foreground">
            <PartyLink id={invoice.billedToContactId} name={invoice.billedToName} />, {formatDate(invoice.date)}, <span className="num">{formatRupees(invoice.grandTotal)}</span>
          </p>
        </div>
        {isOwner && !cancelled && !paid && (
          <div className="flex flex-wrap items-center gap-3">
            <CancelPurchaseButton firmId={firmId} invoice={invoice} movesStock={trackStock && purchase.data.stockMoved} />
          </div>
        )}
      </div>

      {!cancelled && invoice.grandTotal > 0 && (
        <div
          role="status"
          aria-label="Payment"
          className={cn(
            "mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3",
            paid ? "border-emerald-600/30 bg-emerald-50 dark:bg-emerald-950" : "border-border bg-muted/40",
          )}
        >
          <span className="text-lg font-semibold">
            {paid && payment
              ? `Paid on ${formatDate(payment.date)} by ${modeLabel(payment.mode)}${payment.bankName ? `, ${payment.bankName}` : ""}`
              : "Not paid yet"}
            {paid && isOwner && <span className="block text-base font-normal text-muted-foreground">To cancel this purchase, cancel its payment first.</span>}
          </span>
          {paid && payment && isOwner && (
            <CancelPaymentButton firmId={firmId} payment={payment} what={`payment for bill ${invoice.supplierInvoiceNo}`} />
          )}
          {!paid && (
            <MarkPaidButton
              firmId={firmId}
              bill={{ id: invoice.id, billNo: invoice.supplierInvoiceNo, total: invoice.grandTotal, supplierId: invoice.billedToContactId, supplierName: invoice.billedToName, date: invoice.date }}
            />
          )}
        </div>
      )}

      {cancelled && (
        <p
          role="status"
          className="mb-6 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 font-medium text-destructive"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <span>
            Cancelled on {cancelledOn(invoice.cancelledAt)}
            {invoice.cancelReason ? `. Reason: ${invoice.cancelReason}` : ""}.
            {trackStock && purchase.data.stockMoved && " Its item pieces were taken back out of stock."}
          </span>
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-6">
          <Details data={purchase.data} />
          <Lines data={purchase.data} />
        </div>
        <Totals data={purchase.data} />
      </div>
    </>
  );
}

/** Reads the purchase id from the address. Rendered inside Suspense, since the id is only known when the page opens. */
export function PurchaseView() {
  const firmId = useFirmId();
  const { id } = useParams<{ id: string }>();
  if (!firmId) return <PurchaseViewPlaceholder />;
  return <PurchaseViewLoaded key={firmId} firmId={firmId} id={id} />;
}
