"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CircleCheck } from "lucide-react";
import { toast } from "sonner";
import { CUSTOMER_SEARCH_ID, NewBillForm } from "@/components/bills/new-bill/new-bill-form";
import { BillSheets } from "@/components/bills/print/bill-sheets";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card } from "@/components/ui/kit";
import { useFirmId } from "@/hooks/use-firm-id";
import { getProfile } from "@/lib/api/business";
import { getSale } from "@/lib/api/sales";
import { formatRupees, todayIso } from "@/lib/money";
import { printTitle } from "@/lib/print";
import { keys } from "@/lib/query";
import type { Business, Invoice, SaleDetail } from "@/lib/types";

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

type PrintJob = { firm: Business; sale: SaleDetail };

/**
 * One blank bill after another: each saved bill is replaced by a new form with the same date.
 * "Save and print" does the same, and then prints the saved bill from here. By then the form is
 * already blank, so a print that fails or is cancelled can never save the bill again.
 */
function BillAfterBill({ firmId, header }: { firmId: string; header: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [round, setRound] = useState(0);
  const [date, setDate] = useState(todayIso);
  const [last, setLast] = useState<Invoice | null>(null);
  const [job, setJob] = useState<PrintJob | null>(null);
  const dirty = useRef(false);
  const onScreen = useRef(false);
  const printed = useRef<PrintJob | null>(null);

  // Next.js keeps a page you leave, hidden. A half-typed bill waits there; otherwise start again
  // with today's date, so tomorrow's first bill does not get yesterday's.
  useLayoutEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
      setJob(null);
      if (dirty.current) return;
      setRound((n) => n + 1);
      setDate(todayIso());
      setLast(null);
    };
  }, []);
  // Shown again, maybe the next day.
  useEffect(() => {
    if (!dirty.current) setDate(todayIso());
  }, []);

  async function print(invoice: Invoice) {
    try {
      const [sale, firm] = await Promise.all([
        queryClient.fetchQuery({ queryKey: keys.sale(firmId, invoice.id), queryFn: ({ signal }) => getSale(invoice.id, signal) }),
        queryClient.fetchQuery({ queryKey: keys.profile(firmId), queryFn: ({ signal }) => getProfile(signal), staleTime: 5 * 60_000 }),
      ]);
      if (onScreen.current) setJob({ sale, firm });
    } catch {
      toast.error(`Bill ${invoice.invoiceNo} is saved, but it could not be printed. Open it to print.`);
    }
  }

  // The sheets are on the page now: print them, once.
  useEffect(() => {
    if (!job || printed.current === job) return;
    printed.current = job;
    const title = document.title;
    const after = () => {
      document.title = title;
      if (document.activeElement === document.body) document.getElementById(CUSTOMER_SEARCH_ID)?.focus();
    };
    window.addEventListener("afterprint", after, { once: true });
    document.title = printTitle(job.sale.invoice.invoiceNo);
    try {
      window.print();
    } catch {
      window.removeEventListener("afterprint", after);
      after();
      toast.error(`Bill ${job.sale.invoice.invoiceNo} is saved, but it could not be printed. Open it to print.`);
    }
  }, [job]);

  return (
    <>
      {job && <BillSheets firm={job.firm} sale={job.sale} className="print-only" />}
      <div className={job ? "no-print" : undefined}>
        {header}
        {last && <LastBill bill={last} />}
        <NewBillForm
          key={`${round}:${date}`}
          firmId={firmId}
          startDate={date}
          afterSave={last !== null}
          onDirty={(value) => {
            dirty.current = value;
          }}
          onSaved={(invoice, andPrint) => {
            dirty.current = false;
            setLast(invoice);
            setJob(null);
            setDate(invoice.date);
            setRound((n) => n + 1);
            window.scrollTo({ top: 0 });
            if (andPrint) void print(invoice);
          }}
        />
      </div>
    </>
  );
}

/** The form needs the open firm (and today's date), so it renders only in the browser once the firm is known. */
export function NewBill({ header }: { header: React.ReactNode }) {
  const firmId = useFirmId();

  if (!firmId) {
    return (
      <>
        {header}
        <div role="status" aria-label="Loading" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid gap-6">
            <Card className="h-32 animate-pulse" />
            <Card className="h-40 animate-pulse" />
          </div>
          <Card className="h-72 animate-pulse" />
        </div>
      </>
    );
  }
  return <BillAfterBill key={firmId} firmId={firmId} header={header} />;
}
