"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Pencil, Printer } from "lucide-react";
import { toast } from "sonner";
import { BackLink } from "@/components/shell/back-link";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, btnOutline, btnRow, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { ListError, NoSuchPage } from "@/components/ui/list-states";
import { OrderToggle } from "@/components/ui/order-toggle";
import { Pager } from "@/components/ui/pager";
import { MarkPaidButton } from "@/components/payments/mark-paid";
import { OpeningBalance } from "@/components/payments/opening-balance";
import { ReceivePaymentButton } from "@/components/payments/receive-payment";
import { StatementPrintHeader, StatementRange, StatementTable } from "@/components/customers/statement";
import { useFirmId } from "@/hooks/use-firm-id";
import { useListUrl } from "@/hooks/use-list-url";
import { errorMessage, isApiError } from "@/lib/api/client";
import { getProfile } from "@/lib/api/business";
import { getAccount, type AccountQuery } from "@/lib/api/payments";
import { formatDate, formatRupees } from "@/lib/money";
import { sortFromUrl } from "@/lib/paging";
import { STATE_LABEL } from "@/lib/payments";
import { keys } from "@/lib/query";
import { SHEET_WIDTHS, statementFilename, statementSheet } from "@/lib/statement";
import { downloadXlsx, makeXlsx } from "@/lib/xlsx";
import { currentBusiness, useSession } from "@/lib/session";
import type {
  AccountBill,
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
      <table className={tableCls} aria-label={which === "customer" ? "Sale bills" : "Purchases"}>
        <thead className="border-b border-border text-muted-foreground">
          <tr>
            <th className="py-1 pr-4 font-semibold">Date</th>
            <th className="px-4 py-1 font-semibold">Bill no.</th>
            <th className="px-4 py-1 text-right font-semibold">Amount</th>
            <th className="px-4 py-1 font-semibold">Status</th>
            {which === "supplier" && (
              <th className="py-1 pl-4">
                <span className="sr-only">Pay</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((b) => (
            <OpenRow key={b.id} href={href(b.id)} data-bill-no={b.billNo} className={cn(b.state === "cancelled" && "text-muted-foreground")}>
              <td className="num py-1 pr-4 whitespace-nowrap">{formatDate(b.date)}</td>
              <td className="px-4 py-1">
                <Link href={href(b.id)} className={cn("num font-semibold underline-offset-4 hover:underline", b.state === "cancelled" && "line-through")}>
                  {b.billNo}
                </Link>
              </td>
              <td className="num px-4 py-1 text-right whitespace-nowrap">{formatRupees(b.total)}</td>
              <td className="px-4 py-1">
                <StateBadge bill={b} />
              </td>
              {which === "supplier" && (
                <td className="py-1 pl-4 text-right">
                  {b.state === "unpaid" && (
                    <MarkPaidButton className={btnRow} firmId={firmId} bill={{ id: b.id, billNo: b.billNo, total: b.total, supplierName: contact.name, date: b.date }} />
                  )}
                </td>
              )}
            </OpenRow>
          ))}
        </tbody>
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
  const tab = tabFromUrl(url.get("tab"));
  const q: AccountQuery = {
    tab,
    side: sideFromUrl(url.get("side")),
    // A ledger always reads top to bottom, oldest first.
    sort: tab === "statement" ? "oldest" : sortFromUrl(url.get("sort")),
    page: url.page,
    from: url.get("from") || undefined,
    to: url.get("to") || undefined,
  };
  const account = useQuery({
    queryKey: keys.account(firmId, id, q),
    queryFn: ({ signal }) => getAccount(id, q, signal),
    placeholderData: keepPreviousData,
  });

  const firm = useQuery({ queryKey: keys.profile(firmId), queryFn: ({ signal }) => getProfile(signal), staleTime: 5 * 60_000 });

  // Print and Excel: every line of the dates shown, not only this page.
  const [printRows, setPrintRows] = useState<StatementRow[] | null>(null);
  const [preparing, setPreparing] = useState<"print" | "excel" | null>(null);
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
  const range = a.range;
  const which: AccountSideName = a.tab === "sales" ? "customer" : a.tab === "purchases" ? "supplier" : a.side;
  const pageHref = (n: number) => url.href({ page: n === 1 ? null : n });

  const wholeRange = async (what: "print" | "excel", then: (rows: StatementRow[], all: typeof a) => void) => {
    setPreparing(what);
    try {
      const whole: AccountQuery = { ...q, tab: "statement", side: a.side, sort: "oldest", page: 1, all: true };
      const all = await queryClient.fetchQuery({ queryKey: keys.account(firmId, id, whole), queryFn: ({ signal }) => getAccount(id, whole, signal) });
      then(all.list.rows as StatementRow[], all);
    } catch (e) {
      toast.error(`Could not load the statement. ${errorMessage(e)}`);
    } finally {
      setPreparing(null);
    }
  };
  const print = () => wholeRange("print", setPrintRows);
  const excel = () =>
    wholeRange("excel", (rows, all) => {
      const input = { firm: firm.data!, contact: c, which: all.side, range: all.range!, rows, totals: all.totals! };
      downloadXlsx(statementFilename(input), makeXlsx("Statement", statementSheet(input), SHEET_WIDTHS));
    });

  const rows = a.list.rows;
  let panel: React.ReactNode;
  if (rows.length === 0 && a.list.page > 1) {
    panel = <NoSuchPage page={a.list.page} firstPageHref={url.href({ page: null })} />;
  } else if (rows.length === 0 && a.tab !== "statement") {
    panel = (
      <p className="text-muted-foreground">
        {a.tab === "sales" ? "No sale bills yet." : "No purchases yet."}
      </p>
    );
  } else if (a.tab === "statement") {
    panel = (
      <StatementTable
        firmId={firmId}
        rows={printRows ?? (rows as StatementRow[])}
        payments={a.payments}
        totals={a.totals!}
        from={range!.from}
        firstPage={Boolean(printRows) || a.list.page === 1}
        which={which}
        isOwner={isOwner}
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

      <div className="no-print grid gap-4 sm:grid-cols-2">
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
              {a.tab === "statement" && range && (
                <StatementRange
                  range={range}
                  isDefault={!q.from && !q.to}
                  onChange={(r) => url.set({ from: r?.from ?? null, to: r?.to ?? null, page: null })}
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {a.tab !== "statement" && <OrderToggle value={a.order} onChange={(o) => url.set({ sort: o === "oldest" ? o : null, page: null })} />}
              {a.tab === "statement" && (
                <>
                  <button type="button" className={btnOutline} onClick={print} disabled={preparing !== null || !firm.data}>
                    <Printer className="size-5" aria-hidden />
                    {preparing === "print" ? "Getting ready…" : "Print"}
                  </button>
                  <button type="button" className={btnOutline} onClick={excel} disabled={preparing !== null || !firm.data}>
                    <FileSpreadsheet className="size-5" aria-hidden />
                    {preparing === "excel" ? "Getting ready…" : "Excel"}
                  </button>
                </>
              )}
            </div>
          </div>
          {a.tab === "statement" && <StatementPrintHeader firm={firm.data} contact={c} which={a.side} range={range!} />}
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
