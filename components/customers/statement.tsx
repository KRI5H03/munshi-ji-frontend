"use client";

import { useState } from "react";
import { CancelPaymentButton } from "@/components/payments/cancel-payment";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { STATEMENT_TYPE, drCr, firmLines, rowHref } from "@/lib/statement";
import { formatDate, formatPaise } from "@/lib/money";
import type { Account, AccountPayment, AccountSideName, Business, Contact, StatementRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type Range = { from: string; to: string };

const problemWith = (r: Range): string | null =>
  !r.from || !r.to || r.from < "2000-01-01" || r.to < "2000-01-01" ? "Enter both dates" : r.from > r.to ? "From cannot be after To" : null;

const dateCls = "num h-10 rounded-lg border border-input bg-card px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** From and To. A complete, sensible pair applies at once. */
export function StatementRange({ range, isDefault, onChange }: { range: Range; isDefault: boolean; onChange: (r: Range | null) => void }) {
  // While a box is being typed in, show the typing; afterwards show the dates in use.
  const [draft, setDraft] = useState<Range | null>(null);
  const shown = draft ?? range;
  const problem = draft ? problemWith(draft) : null;
  const edit = (patch: Partial<Range>) => {
    const next = { ...shown, ...patch };
    setDraft(next);
    if (!problemWith(next)) onChange(next);
  };
  return (
    <div
      className="flex flex-wrap items-center gap-2"
      onBlur={(e) => {
        if (!problem && !e.currentTarget.contains(e.relatedTarget)) setDraft(null);
      }}
    >
      <label className="flex items-center gap-2">
        From
        <input type="date" className={dateCls} value={shown.from} aria-invalid={Boolean(problem)} onChange={(e) => edit({ from: e.target.value })} />
      </label>
      <label className="flex items-center gap-2">
        To
        <input type="date" className={dateCls} value={shown.to} aria-invalid={Boolean(problem)} onChange={(e) => edit({ to: e.target.value })} />
      </label>
      {(!isDefault || problem) && (
        <button
          type="button"
          className="h-10 rounded-lg px-3 font-semibold text-accent-foreground hover:bg-accent"
          onClick={() => {
            setDraft(null);
            onChange(null);
          }}
        >
          This financial year
        </button>
      )}
      {problem && (
        <p role="alert" className="font-medium text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

/** On paper only: who the statement is from, and for whom. */
export function StatementPrintHeader({ firm, contact, which, range }: { firm: Business | undefined; contact: Contact; which: AccountSideName; range: Range }) {
  return (
    <div className="print-only mb-3">
      {firm && (
        <div className="border-b border-black pb-2 text-center">
          <p className="text-xl font-bold">{firm.name}</p>
          {firmLines(firm).map((l) => (
            <p key={l} className="whitespace-pre-line">
              {l}
            </p>
          ))}
        </div>
      )}
      <p className="mt-2 text-lg font-bold">
        Statement of {contact.name}
        {contact.contactType === "both" ? ` (as ${which})` : ""}
      </p>
      <p>
        {contact.city}
        {contact.gstin ? `, GSTIN ${contact.gstin}` : ""}. {formatDate(range.from)} to {formatDate(range.to)}
      </p>
    </div>
  );
}

/** An accounting ledger, oldest first: Date, Type, Bill no., Details, Debit, Credit, Balance (Dr/Cr). */
export function StatementTable({
  firmId,
  rows,
  payments,
  totals,
  from,
  firstPage,
  which,
  isOwner,
}: {
  firmId: string;
  rows: StatementRow[];
  payments: AccountPayment[];
  totals: NonNullable<Account["totals"]>;
  from: string;
  /** The opening row belongs above the first line of the range. */
  firstPage: boolean;
  which: AccountSideName;
  isOwner: boolean;
}) {
  const payById = new Map(payments.map((p) => [p.id, p]));
  // A payment's Cancel button sits on its first line (the money line, not its kasar line).
  const buttonRow = new Map<string, number>();
  rows.forEach((r, i) => {
    if (r.paymentId && !buttonRow.has(r.paymentId)) buttonRow.set(r.paymentId, i);
  });
  const cancelFor = (r: StatementRow, i: number) => {
    if (!isOwner || !r.paymentId || buttonRow.get(r.paymentId) !== i) return null;
    const p = payById.get(r.paymentId);
    if (!p || p.status !== "active") return null;
    const what = p.receiptNo ? `receipt ${p.receiptNo}` : p.billNo ? `payment for bill ${p.billNo}` : "payment towards opening balance";
    return <CancelPaymentButton compact firmId={firmId} payment={p} what={what} />;
  };
  const num = "num px-3 py-1 text-right whitespace-nowrap";
  return (
    <div className="overflow-x-auto">
      <table className={cn("statement", tableCls)} aria-label="Statement">
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className="py-1.5 pr-3 font-semibold">Date</th>
            <th className="px-3 py-1.5 font-semibold">Type</th>
            <th className="px-3 py-1.5 font-semibold">Bill no.</th>
            <th className="w-full px-3 py-1.5 font-semibold">Details</th>
            <th className="px-3 py-1.5 text-right font-semibold">Debit</th>
            <th className="px-3 py-1.5 text-right font-semibold">Credit</th>
            <th className="px-3 py-1.5 text-right font-semibold">Balance</th>
            {isOwner && (
              <th className="no-print py-1.5 pl-2">
                <span className="sr-only">Cancel</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {firstPage && (
            <tr className="font-semibold" data-testid={`${which}-opening-row`}>
              <td className="num py-1 pr-3 whitespace-nowrap">{formatDate(from)}</td>
              <td className="px-3 py-1" />
              <td className="px-3 py-1" />
              <td className="px-3 py-1 whitespace-nowrap">Opening balance</td>
              <td className={num} />
              <td className={num} />
              <td className={num}>{drCr(totals.opening)}</td>
              {isOwner && <td className="no-print" />}
            </tr>
          )}
          {rows.map((r, i) => {
            const href = rowHref(r, which);
            return (
              <OpenRow key={i} href={href}>
                <td className="num py-1 pr-3 whitespace-nowrap">{formatDate(r.date)}</td>
                <td className="px-3 py-1 whitespace-nowrap">{STATEMENT_TYPE[r.type]}</td>
                <td className="num px-3 py-1 whitespace-nowrap">
                  {href && r.billNo ? (
                    <GuardedLink href={href} className="font-semibold underline-offset-4 hover:underline">
                      {r.billNo}
                    </GuardedLink>
                  ) : (
                    r.billNo
                  )}
                </td>
                <td className="px-3 py-1">{r.details}</td>
                <td className={num}>{r.debit ? formatPaise(r.debit) : ""}</td>
                <td className={num}>{r.credit ? formatPaise(r.credit) : ""}</td>
                <td className={num}>{drCr(r.balance)}</td>
                {isOwner && <td className="no-print pl-2 text-right">{cancelFor(r, i)}</td>}
              </OpenRow>
            );
          })}
        </tbody>
        <tfoot className="border-t-2 border-border font-bold">
          <tr>
            <td colSpan={3} />
            <td className="px-3 py-1.5">Total</td>
            <td className={num} data-testid={`${which}-total-debit`}>
              {formatPaise(totals.debit)}
            </td>
            <td className={num} data-testid={`${which}-total-credit`}>
              {formatPaise(totals.credit)}
            </td>
            <td />
            {isOwner && <td className="no-print" />}
          </tr>
          <tr>
            <td colSpan={3} />
            <td className="px-3 py-1.5 whitespace-nowrap">Closing balance</td>
            <td />
            <td />
            <td className={num} data-testid={`${which}-closing`}>
              {drCr(totals.closing)}
            </td>
            {isOwner && <td className="no-print" />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
