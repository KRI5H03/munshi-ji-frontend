"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Pencil, Printer } from "lucide-react";
import { BackLink } from "@/components/shell/back-link";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, btnOutline } from "@/components/ui/kit";
import { ListError } from "@/components/ui/list-states";
import { CancelPaymentButton } from "@/components/payments/cancel-payment";
import { MarkPaidButton } from "@/components/payments/mark-paid";
import { ReceivePaymentButton } from "@/components/payments/receive-payment";
import { useFirmId } from "@/hooks/use-firm-id";
import { isApiError } from "@/lib/api/client";
import { getAccount } from "@/lib/api/payments";
import { formatDate, formatPaise, formatRupees } from "@/lib/money";
import { STATE_LABEL } from "@/lib/payments";
import { keys } from "@/lib/query";
import { currentBusiness, useSession } from "@/lib/session";
import type { Account, AccountBill, AccountPayment, AccountSide, BillState, Contact, StatementRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type Order = "newest" | "oldest";
type Side = "customer" | "supplier";

function Placeholder() {
  return (
    <div role="status" aria-label="Loading party" className="grid gap-6">
      <Card className="h-32 animate-pulse" />
      <Card className="h-80 animate-pulse" />
    </div>
  );
}

/** Directly under the name: owed (or advance), last payment, oldest unpaid date. */
function Summary({ side, which }: { side: AccountSide; which: Side }) {
  const owedLabel = which === "customer" ? "Owes you" : "You owe";
  return (
    <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-3" aria-label={which === "customer" ? "Money owed by the customer" : "Money owed to the supplier"}>
      <div>
        <dt className="text-muted-foreground">{side.surplus > 0 ? "Advance with you" : owedLabel}</dt>
        <dd
          data-testid={`${which}-owed`}
          className={cn("num text-2xl font-bold", side.overdue && "text-destructive")}
        >
          {formatRupees(side.surplus > 0 ? side.surplus : side.owed)}
          {side.overdue && <span className="block text-base font-semibold">Unpaid for over 60 days</span>}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Last payment</dt>
        <dd data-testid={`${which}-last-payment`} className="num text-lg font-semibold">
          {side.lastPayment ? `${formatDate(side.lastPayment.date)}, ${formatRupees(side.lastPayment.amount)}` : "None yet"}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Oldest unpaid</dt>
        <dd data-testid={`${which}-oldest-unpaid`} className="num text-lg font-semibold">
          {side.oldestUnpaidDate ? formatDate(side.oldestUnpaidDate) : "Nothing unpaid"}
        </dd>
      </div>
    </dl>
  );
}

const STATE_CLS: Record<BillState, string> = {
  paid: "border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  part_paid: "border-amber-600/40 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  unpaid: "border-destructive/40 bg-destructive/5 text-destructive",
  cancelled: "border-border bg-muted text-muted-foreground",
};

function StateBadge({ bill }: { bill: AccountBill }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border px-2 text-sm font-semibold", STATE_CLS[bill.state])}>
      {STATE_LABEL[bill.state]}
      {bill.state === "part_paid" && <span className="num font-normal">, {formatRupees(bill.due)} due</span>}
    </span>
  );
}

function OrderToggle({ value, onChange }: { value: Order; onChange: (o: Order) => void }) {
  return (
    <div role="radiogroup" aria-label="Order" className="inline-flex rounded-lg border border-input bg-card p-1">
      {(["newest", "oldest"] as const).map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "h-10 rounded-md px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === o ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {o === "newest" ? "Newest first" : "Oldest first"}
        </button>
      ))}
    </div>
  );
}

function BillsTab({
  firmId,
  side,
  which,
  contact,
  order,
  onOrder,
}: {
  firmId: string;
  side: AccountSide;
  which: Side;
  contact: Contact;
  order: Order;
  onOrder: (o: Order) => void;
}) {
  const href = (id: string) => (which === "customer" ? `/bills/${id}` : `/purchases/${id}`);
  return (
    <>
      <div className="mb-4 flex justify-end">
        <OrderToggle value={order} onChange={onOrder} />
      </div>
      {side.bills.length === 0 ? (
        <p className="text-muted-foreground">{which === "customer" ? "No sale bills yet." : "No purchases yet."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left" aria-label={which === "customer" ? "Sale bills" : "Purchases"}>
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">Bill no.</th>
                <th className="px-4 py-2 text-right font-semibold">Amount</th>
                <th className="px-4 py-2 font-semibold">Status</th>
                {which === "supplier" && (
                  <th className="py-2 pl-4">
                    <span className="sr-only">Pay</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {side.bills.map((b) => (
                <tr key={b.id} data-bill-no={b.billNo} className={cn(b.state === "cancelled" && "text-muted-foreground")}>
                  <td className="num py-3 pr-4 whitespace-nowrap">{formatDate(b.date)}</td>
                  <td className="px-4 py-3">
                    <Link href={href(b.id)} className={cn("num font-semibold underline-offset-4 hover:underline", b.state === "cancelled" && "line-through")}>
                      {b.billNo}
                    </Link>
                  </td>
                  <td className="num px-4 py-3 text-right whitespace-nowrap">{formatRupees(b.total)}</td>
                  <td className="px-4 py-3">
                    <StateBadge bill={b} />
                  </td>
                  {which === "supplier" && (
                    <td className="py-2 pl-4 text-right">
                      {b.state === "unpaid" && (
                        <MarkPaidButton firmId={firmId} bill={{ id: b.id, billNo: b.billNo, total: b.total, supplierName: contact.name, date: b.date }} />
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** Busy-style balance: amount with Dr (they owe us) or Cr (we owe them / advance). */
function drCr(balance: number): string {
  if (balance === 0) return "0.00";
  return `${formatPaise(Math.abs(balance))} ${balance > 0 ? "Dr" : "Cr"}`;
}

function StatementTab({
  firmId,
  side,
  which,
  contact,
  isOwner,
  today,
}: {
  firmId: string;
  side: AccountSide;
  which: Side;
  contact: Contact;
  isOwner: boolean;
  today: string;
}) {
  const payById = new Map<string, AccountPayment>(side.payments.map((p) => [p.id, p]));
  // The first row of a payment (not its kasar line, not its cancel line) carries the Cancel button.
  const seen = new Set<string>();
  const cancelFor = (r: StatementRow) => {
    if (!isOwner || !r.paymentId || seen.has(r.paymentId)) return null;
    const p = payById.get(r.paymentId);
    if (!p || p.status !== "active") return null;
    seen.add(r.paymentId);
    const what = p.receiptNo ? `receipt ${p.receiptNo}` : `payment for bill ${p.billNo ?? ""}`;
    return <CancelPaymentButton compact firmId={firmId} payment={p} what={what} />;
  };
  const debitTotal = side.statement.reduce((a, r) => a + r.debit, 0);
  const creditTotal = side.statement.reduce((a, r) => a + r.credit, 0);
  return (
    <div className="statement">
      <div className="no-print mb-4 flex justify-end">
        <button type="button" className={btnOutline} onClick={() => window.print()}>
          <Printer className="size-5" aria-hidden />
          Print
        </button>
      </div>
      <div className="print-only mb-4">
        <p className="text-xl font-bold">
          Statement of {contact.name}
          {which === "supplier" && contact.contactType === "both" ? " (as supplier)" : ""}
          {which === "customer" && contact.contactType === "both" ? " (as customer)" : ""}
        </p>
        <p>
          {contact.city}. Printed {formatDate(today)}.
        </p>
      </div>
      {side.statement.length === 0 ? (
        <p className="text-muted-foreground">Nothing yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left" aria-label="Statement">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">Particulars</th>
                <th className="px-4 py-2 text-right font-semibold">Debit</th>
                <th className="px-4 py-2 text-right font-semibold">Credit</th>
                <th className="px-4 py-2 text-right font-semibold">Balance</th>
                {isOwner && (
                  <th className="no-print py-2 pl-2">
                    <span className="sr-only">Cancel</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {side.statement.map((r, i) => (
                <tr key={i}>
                  <td className="num py-2 pr-4 whitespace-nowrap">{formatDate(r.date)}</td>
                  <td className="px-4 py-2">{r.particulars}</td>
                  <td className="num px-4 py-2 text-right whitespace-nowrap">{r.debit ? formatPaise(r.debit) : ""}</td>
                  <td className="num px-4 py-2 text-right whitespace-nowrap">{r.credit ? formatPaise(r.credit) : ""}</td>
                  <td className="num px-4 py-2 text-right whitespace-nowrap">{drCr(r.balance)}</td>
                  {isOwner && <td className="no-print py-1 pl-2 text-right">{cancelFor(r)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-border font-bold">
              <tr>
                <td className="py-2 pr-4" />
                <td className="px-4 py-2">Total</td>
                <td className="num px-4 py-2 text-right">{formatPaise(debitTotal)}</td>
                <td className="num px-4 py-2 text-right">{formatPaise(creditTotal)}</td>
                <td className="num px-4 py-2 text-right" data-testid={`${which}-closing`}>
                  {drCr(side.statement.at(-1)?.balance ?? 0)}
                </td>
                {isOwner && <td className="no-print" />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function SideSection({
  firmId,
  account,
  which,
  order,
  onOrder,
  isOwner,
  oldestFirstBills,
}: {
  firmId: string;
  account: Account;
  which: Side;
  order: Order;
  onOrder: (o: Order) => void;
  isOwner: boolean;
  oldestFirstBills: AccountBill[];
}) {
  const side = (which === "customer" ? account.asCustomer : account.asSupplier)!;
  const [tab, setTab] = useState<"bills" | "statement">("bills");
  const both = account.contact.contactType === "both";
  const title = which === "customer" ? "As customer" : "As supplier";
  return (
    <section aria-label={both ? title : undefined} className="grid gap-4">
      {both && <h2 className="no-print text-2xl font-bold tracking-tight">{title}</h2>}
      <Card className="no-print">
        <Summary side={side} which={which} />
        {which === "customer" && (
          <div className="mt-5">
            <ReceivePaymentButton firmId={firmId} contact={account.contact} billsOldestFirst={oldestFirstBills} />
          </div>
        )}
      </Card>
      <Card className={cn("party-card", tab === "statement" && "print-area")}>
        <div role="tablist" aria-label={`${title} tabs`} className="no-print mb-4 flex gap-2 border-b border-border">
          {(["bills", "statement"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "-mb-px h-11 border-b-2 px-4 text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t === "bills" ? "Bills" : "Statement"}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          {tab === "bills" ? (
            <BillsTab firmId={firmId} side={side} which={which} contact={account.contact} order={order} onOrder={onOrder} />
          ) : (
            <StatementTab firmId={firmId} side={side} which={which} contact={account.contact} isOwner={isOwner} today={account.today} />
          )}
        </div>
      </Card>
    </section>
  );
}

/** One row at the top: "← Back" on the left, Edit at the right end (once the party is loaded). */
function TopRow({ contact }: { contact?: Contact }) {
  return (
    <div className="no-print mb-3 flex items-center justify-between gap-3">
      <BackLink href="/customers" to="customers" />
      {contact && (
        <GuardedLink href={`/customers/${contact.id}/edit`} className={btnOutline} aria-label={`Edit ${contact.name}`}>
          <Pencil className="size-5" aria-hidden />
          Edit
        </GuardedLink>
      )}
    </div>
  );
}

function PartyLoaded({ firmId, id }: { firmId: string; id: string }) {
  const isOwner = currentBusiness(useSession())?.role === "owner";
  const [order, setOrder] = useState<Order>("newest");
  const account = useQuery({
    queryKey: keys.account(firmId, id, order),
    queryFn: ({ signal }) => getAccount(id, order, signal),
    placeholderData: keepPreviousData,
  });
  if (account.isError && !account.data) {
    const e = account.error;
    if (isApiError(e) && (e.status === 404 || e.code === "INVALID_ID")) {
      return (
        <>
          <TopRow />
          <Card className="flex max-w-2xl flex-col items-start gap-4">
          <p className="text-xl font-bold">This party was not found</p>
          <p className="text-muted-foreground">It may have been deleted, or the link is wrong.</p>
          <Link href="/customers" className={btnOutline}>
            Go to customers
          </Link>
          </Card>
        </>
      );
    }
    return (
      <>
        <TopRow />
        <ListError what="This party" error={e} onRetry={() => account.refetch()} />
      </>
    );
  }
  if (!account.data) {
    return (
      <>
        <TopRow />
        <Placeholder />
      </>
    );
  }
  const a = account.data;
  const c = a.contact;
  const oldestFirst = (s: AccountSide | null) => (s ? (order === "oldest" ? s.bills : [...s.bills].reverse()) : []);
  return (
    <div className="grid gap-6">
      <div className="no-print">
        <TopRow contact={c} />
        <h1 className="text-3xl font-bold tracking-tight">{c.name}</h1>
        <p className="mt-1 text-lg text-muted-foreground">
          {c.city}
          {c.gstin ? `, GSTIN ${c.gstin}` : ", no GSTIN"}
          {c.contactType === "both" ? ". Customer and supplier" : c.contactType === "supplier" ? ". Supplier" : ""}
        </p>
      </div>
      {a.asCustomer && (
        <SideSection firmId={firmId} account={a} which="customer" order={order} onOrder={setOrder} isOwner={isOwner} oldestFirstBills={oldestFirst(a.asCustomer)} />
      )}
      {a.asSupplier && (
        <SideSection firmId={firmId} account={a} which="supplier" order={order} onOrder={setOrder} isOwner={isOwner} oldestFirstBills={oldestFirst(a.asSupplier)} />
      )}
    </div>
  );
}

/** /customers/:id — the party page. */
export function PartyPage() {
  const firmId = useFirmId();
  const { id } = useParams<{ id: string }>();
  return (
    <>
      {firmId ? (
        <PartyLoaded key={firmId} firmId={firmId} id={id} />
      ) : (
        <>
          <TopRow />
          <Placeholder />
        </>
      )}
    </>
  );
}
