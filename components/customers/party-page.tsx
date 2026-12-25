"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Printer } from "lucide-react";
import { toast } from "sonner";
import { BackLink } from "@/components/shell/back-link";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, btnOutline } from "@/components/ui/kit";
import { ListError, NoSuchPage } from "@/components/ui/list-states";
import { OrderToggle } from "@/components/ui/order-toggle";
import { Pager } from "@/components/ui/pager";
import { CancelPaymentButton } from "@/components/payments/cancel-payment";
import { MarkPaidButton } from "@/components/payments/mark-paid";
import { OpeningBalance } from "@/components/payments/opening-balance";
import { ReceivePaymentButton } from "@/components/payments/receive-payment";
import { useFirmId } from "@/hooks/use-firm-id";
import { useListUrl } from "@/hooks/use-list-url";
import { errorMessage, isApiError } from "@/lib/api/client";
import { getAccount, type AccountQuery } from "@/lib/api/payments";
import { formatDate, formatPaise, formatRupees } from "@/lib/money";
import { sortFromUrl } from "@/lib/paging";
import { STATE_LABEL } from "@/lib/payments";
import { keys } from "@/lib/query";
import { currentBusiness, useSession } from "@/lib/session";
import type {
  Account,
  AccountBill,
  AccountPayment,
  AccountSide,
  AccountSideName,
  AccountTab,
  BillState,
  Contact,
  StatementRow,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const TAB_LABEL: Record<AccountTab, string> = { sales: "Sales bills", purchases: "Purchases", statement: "Statement" };

function Placeholder() {
  return (
    <div role="status" aria-label="Loading party" className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="h-44 animate-pulse" />
      </div>
      <Card className="h-80 animate-pulse" />
    </div>
  );
}

/**
 * "Owes you" (customer side) or "You owe" (supplier side): owed (or advance), last payment and oldest unpaid.
 * Owed and dates are over every bill, not the page below.
 */
function SummaryCard({ side, which, opening, children }: { side: AccountSide; which: AccountSideName; opening: React.ReactNode; children?: React.ReactNode }) {
  const title = which === "customer" ? "Owes you" : "You owe";
  return (
    <Card className="no-print flex flex-col gap-4" aria-label={which === "customer" ? "Money owed by the customer" : "Money owed to the supplier"}>
      <dl className="grid gap-3">
        <div>
          <dt className="text-lg font-semibold">{side.surplus > 0 ? "Advance with you" : title}</dt>
          <dd data-testid={`${which}-owed`} className={cn("num text-3xl font-bold", side.overdue && "text-destructive")}>
            {formatRupees(side.surplus > 0 ? side.surplus : side.owed)}
            {side.overdue && <span className="block text-base font-semibold">Unpaid for over 60 days</span>}
          </dd>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-muted-foreground">Last payment</dt>
            <dd data-testid={`${which}-last-payment`} className="num font-semibold">
              {side.lastPayment ? `${formatDate(side.lastPayment.date)}, ${formatRupees(side.lastPayment.amount)}` : "None yet"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Oldest unpaid</dt>
            <dd data-testid={`${which}-oldest-unpaid`} className="num font-semibold">
              {side.oldestUnpaidDate ? formatDate(side.oldestUnpaidDate) : "Nothing unpaid"}
            </dd>
          </div>
        </div>
      </dl>
      {opening}
      {children && <div className="mt-auto">{children}</div>}
    </Card>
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

function BillsTable({ firmId, rows, which, contact }: { firmId: string; rows: AccountBill[]; which: AccountSideName; contact: Contact }) {
  const href = (id: string) => (which === "customer" ? `/bills/${id}` : `/purchases/${id}`);
  return (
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
          {rows.map((b) => (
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
  );
}

/** Busy-style balance: amount with Dr (they owe us) or Cr (we owe them / advance). */
function drCr(balance: number): string {
  if (balance === 0) return "0.00";
  return `${formatPaise(Math.abs(balance))} ${balance > 0 ? "Dr" : "Cr"}`;
}

function StatementTable({
  firmId,
  rows,
  payments,
  totals,
  which,
  isOwner,
  newestFirst,
}: {
  firmId: string;
  rows: StatementRow[];
  payments: AccountPayment[];
  totals: NonNullable<Account["totals"]>;
  which: AccountSideName;
  isOwner: boolean;
  newestFirst: boolean;
}) {
  const payById = new Map(payments.map((p) => [p.id, p]));
  // A payment's Cancel button sits on its first line in date order (the money line, not its kasar line).
  const buttonRow = new Map<string, number>();
  const order = newestFirst ? rows.map((_, i) => rows.length - 1 - i) : rows.map((_, i) => i);
  for (const i of order) {
    const id = rows[i]!.paymentId;
    if (id && !buttonRow.has(id)) buttonRow.set(id, i);
  }
  const cancelFor = (r: StatementRow, i: number) => {
    if (!isOwner || !r.paymentId || buttonRow.get(r.paymentId) !== i) return null;
    const p = payById.get(r.paymentId);
    if (!p || p.status !== "active") return null;
    const what = p.receiptNo ? `receipt ${p.receiptNo}` : p.billNo ? `payment for bill ${p.billNo}` : "payment towards opening balance";
    return <CancelPaymentButton compact firmId={firmId} payment={p} what={what} />;
  };
  return (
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
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="num py-2 pr-4 whitespace-nowrap">{formatDate(r.date)}</td>
              <td className="px-4 py-2">{r.particulars}</td>
              <td className="num px-4 py-2 text-right whitespace-nowrap">{r.debit ? formatPaise(r.debit) : ""}</td>
              <td className="num px-4 py-2 text-right whitespace-nowrap">{r.credit ? formatPaise(r.credit) : ""}</td>
              <td className="num px-4 py-2 text-right whitespace-nowrap">{drCr(r.balance)}</td>
              {isOwner && <td className="no-print py-1 pl-2 text-right">{cancelFor(r, i)}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-border font-bold">
          <tr>
            <td className="py-2 pr-4" />
            <td className="px-4 py-2">Total</td>
            <td className="num px-4 py-2 text-right">{formatPaise(totals.debit)}</td>
            <td className="num px-4 py-2 text-right">{formatPaise(totals.credit)}</td>
            <td className="num px-4 py-2 text-right" data-testid={`${which}-closing`}>
              {drCr(totals.closing)}
            </td>
            {isOwner && <td className="no-print" />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** A "both" party keeps two ledgers; the Statement shows one at a time. */
function SideSwitch({ value, onChange }: { value: AccountSideName; onChange: (s: AccountSideName) => void }) {
  return (
    <div role="radiogroup" aria-label="Which account" className="inline-flex rounded-lg border border-input bg-card p-1">
      {(["customer", "supplier"] as const).map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          onClick={() => onChange(s)}
          className={cn(
            "h-10 rounded-md px-4 font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === s ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {s === "customer" ? "As customer" : "As supplier"}
        </button>
      ))}
    </div>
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

const tabFromUrl = (raw: string | null): AccountTab | undefined =>
  raw === "sales" || raw === "purchases" || raw === "statement" ? raw : undefined;
const sideFromUrl = (raw: string | null): AccountSideName | undefined =>
  raw === "customer" || raw === "supplier" ? raw : undefined;

function PartyLoaded({ firmId, id }: { firmId: string; id: string }) {
  const isOwner = currentBusiness(useSession())?.role === "owner";
  const queryClient = useQueryClient();
  const url = useListUrl();
  const q: AccountQuery = {
    tab: tabFromUrl(url.get("tab")),
    side: sideFromUrl(url.get("side")),
    sort: sortFromUrl(url.get("sort")),
    page: url.page,
  };
  const account = useQuery({
    queryKey: keys.account(firmId, id, q),
    queryFn: ({ signal }) => getAccount(id, q, signal),
    placeholderData: keepPreviousData,
  });

  // Print: the whole statement, oldest first (a printed ledger reads top to bottom), then the print dialog.
  const [printRows, setPrintRows] = useState<StatementRow[] | null>(null);
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    if (!printRows) return;
    const done = () => setPrintRows(null);
    window.addEventListener("afterprint", done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printRows]);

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
  const tabs: AccountTab[] = [...(a.asCustomer ? ["sales" as const] : []), ...(a.asSupplier ? ["purchases" as const] : []), "statement"];
  const both = Boolean(a.asCustomer && a.asSupplier);
  // Tab, side and page change together; Back steps back through tabs.
  const goTab = (t: AccountTab) => url.set({ tab: t === tabs[0] ? null : t, page: null }, "push");
  const which: AccountSideName = a.tab === "sales" ? "customer" : a.tab === "purchases" ? "supplier" : a.side;
  const pageHref = (n: number) => url.href({ page: n === 1 ? null : n });

  const print = async () => {
    setPrinting(true);
    try {
      const all = await queryClient.fetchQuery({
        queryKey: keys.account(firmId, id, { tab: "statement", side: a.side, sort: "oldest", page: 1, all: true }),
        queryFn: ({ signal }) => getAccount(id, { tab: "statement", side: a.side, sort: "oldest", page: 1, all: true }, signal),
      });
      setPrintRows(all.list.rows as StatementRow[]);
    } catch (e) {
      toast.error(`Could not load the statement to print. ${errorMessage(e)}`);
    } finally {
      setPrinting(false);
    }
  };

  const rows = a.list.rows;
  let panel: React.ReactNode;
  if (rows.length === 0 && a.list.page > 1) {
    panel = <NoSuchPage page={a.list.page} firstPageHref={url.href({ page: null })} />;
  } else if (rows.length === 0) {
    panel = (
      <p className="text-muted-foreground">
        {a.tab === "sales" ? "No sale bills yet." : a.tab === "purchases" ? "No purchases yet." : "Nothing yet."}
      </p>
    );
  } else if (a.tab === "statement") {
    panel = (
      <StatementTable
        firmId={firmId}
        rows={printRows ?? (rows as StatementRow[])}
        payments={a.payments}
        totals={a.totals!}
        which={which}
        isOwner={isOwner}
        newestFirst={!printRows && a.order === "newest"}
      />
    );
  } else {
    panel = <BillsTable firmId={firmId} rows={rows as AccountBill[]} which={which} contact={c} />;
  }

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

      <div className="grid gap-4 sm:grid-cols-2">
        {a.asCustomer && (
          <SummaryCard side={a.asCustomer} which="customer" opening={<OpeningBalance firmId={firmId} contact={c} which="customer" side={a.asCustomer} isOwner={isOwner} />}>
            <ReceivePaymentButton firmId={firmId} contact={c} side={a.asCustomer} />
          </SummaryCard>
        )}
        {a.asSupplier && (
          <SummaryCard side={a.asSupplier} which="supplier" opening={<OpeningBalance firmId={firmId} contact={c} which="supplier" side={a.asSupplier} isOwner={isOwner} />} />
        )}
      </div>

      <Card className={cn("party-card", a.tab === "statement" && "print-area")}>
        <div role="tablist" aria-label="Party tabs" className="no-print mb-4 flex gap-2 overflow-x-auto border-b border-border">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={a.tab === t}
              onClick={() => goTab(t)}
              className={cn(
                "-mb-px h-11 shrink-0 border-b-2 px-4 text-lg font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                a.tab === t ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
        <div role="tabpanel" aria-label={TAB_LABEL[a.tab]} className={cn("transition-opacity duration-150", account.isPlaceholderData && "opacity-60")}>
          <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              {a.tab === "statement" && both && (
                <SideSwitch value={a.side} onChange={(s) => url.set({ side: s === "customer" ? null : s, page: null })} />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <OrderToggle value={a.order} onChange={(o) => url.set({ sort: o === "oldest" ? o : null, page: null })} />
              {a.tab === "statement" && rows.length > 0 && (
                <button type="button" className={btnOutline} onClick={print} disabled={printing}>
                  <Printer className="size-5" aria-hidden />
                  {printing ? "Getting ready…" : "Print"}
                </button>
              )}
            </div>
          </div>
          {a.tab === "statement" && (
            <div className="print-only mb-4">
              <p className="text-xl font-bold">
                Statement of {c.name}
                {both ? (a.side === "supplier" ? " (as supplier)" : " (as customer)") : ""}
              </p>
              <p>
                {c.city}. Printed {formatDate(a.today)}.
              </p>
            </div>
          )}
          {panel}
          <div className="no-print">
            <Pager paged={a.list} label={TAB_LABEL[a.tab]} hrefFor={pageHref} />
          </div>
        </div>
      </Card>
    </div>
  );
}

/** /customers/:id — the party page. ?tab=, ?side=, ?sort= and ?page= keep its place for Back. */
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
