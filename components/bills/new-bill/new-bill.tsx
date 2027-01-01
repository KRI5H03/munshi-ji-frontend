"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { NewBillForm } from "@/components/bills/new-bill/new-bill-form";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card } from "@/components/ui/kit";
import { useFirmId } from "@/hooks/use-firm-id";
import { formatRupees, todayIso } from "@/lib/money";
import type { Invoice } from "@/lib/types";

/** The bill saved a moment ago, above the next blank one. */
function LastBill({ bill }: { bill: Invoice }) {
  return (
    <p
      role="status"
      aria-label="Last bill"
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-accent px-4 py-2.5 text-accent-foreground"
    >
      <CircleCheck className="size-5 shrink-0" aria-hidden />
      <span className="num">
        Last bill <b>{bill.invoiceNo}</b>, {bill.billedToName}, <b>{formatRupees(bill.grandTotal)}</b>
      </span>
      <GuardedLink
        href={`/bills/${bill.id}`}
        className="rounded-sm font-semibold underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Open bill
      </GuardedLink>
    </p>
  );
}

/** One blank bill after another: each saved bill is replaced by a new form with the same date. */
function BillAfterBill({ firmId }: { firmId: string }) {
  const [round, setRound] = useState(0);
  const [date, setDate] = useState(todayIso);
  const [last, setLast] = useState<Invoice | null>(null);
  const dirty = useRef(false);

  // Next.js keeps a page you leave, hidden. A half-typed bill waits there; otherwise start again
  // with today's date, so tomorrow's first bill does not get yesterday's.
  useLayoutEffect(
    () => () => {
      if (dirty.current) return;
      setRound((n) => n + 1);
      setDate(todayIso());
      setLast(null);
    },
    [],
  );
  // Shown again, maybe the next day.
  useEffect(() => {
    if (!dirty.current) setDate(todayIso());
  }, []);

  return (
    <>
      {last && <LastBill bill={last} />}
      <NewBillForm
        key={`${round}:${date}`}
        firmId={firmId}
        startDate={date}
        afterSave={last !== null}
        onDirty={(value) => {
          dirty.current = value;
        }}
        onSaved={(invoice) => {
          dirty.current = false;
          setLast(invoice);
          setDate(invoice.date);
          setRound((n) => n + 1);
          window.scrollTo({ top: 0 });
        }}
      />
    </>
  );
}

/** The form needs the open firm (and today's date), so it renders only in the browser once the firm is known. */
export function NewBill() {
  const firmId = useFirmId();

  if (!firmId) {
    return (
      <div role="status" aria-label="Loading" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-6">
          <Card className="h-32 animate-pulse" />
          <Card className="h-40 animate-pulse" />
        </div>
        <Card className="h-72 animate-pulse" />
      </div>
    );
  }
  return <BillAfterBill key={firmId} firmId={firmId} />;
}
