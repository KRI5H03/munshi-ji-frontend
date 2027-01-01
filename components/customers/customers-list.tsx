"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { PrimaryAction } from "@/components/shell/list-actions";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { openedRow } from "@/lib/opened-row";
import { Card, PageHeader, btnOutline, btnPrimary, selectCls, tableCls } from "@/components/ui/kit";
import { OpenRow } from "@/components/ui/open-row";
import { ListError, ListMessage, ListPlaceholder, ListSearch, NoSuchPage } from "@/components/ui/list-states";
import { Pager } from "@/components/ui/pager";
import { useListUrl, useUrlSearch } from "@/hooks/use-list-url";
import { useFirmId } from "@/hooks/use-firm-id";
import { listContactsWithDues } from "@/lib/api/payments";
import { formatRupees } from "@/lib/money";
import { CONTACT_SORTS, contactSortFromUrl, showingText, type ContactSort } from "@/lib/paging";
import { keys } from "@/lib/query";
import { contactTypeLabel, type ContactFilter as Filter } from "@/lib/schemas/contact";
import type { Contact, ContactWithDues } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Only suppliers and "both" get a label; a plain customer is the usual case. */
function TypeLabel({ contact }: { contact: Contact }) {
  if (contact.contactType === "customer") return null;
  return (
    <span className="inline-flex items-center rounded-md border border-border bg-muted px-2 text-sm font-semibold text-muted-foreground">
      {contactTypeLabel(contact.contactType)}
    </span>
  );
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "customers", label: "Customers" },
  { value: "suppliers", label: "Suppliers" },
];

function FilterTabs({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  return (
    <div role="radiogroup" aria-label="Show" className="inline-flex rounded-lg border border-input bg-card p-1">
      {FILTERS.map((f) => (
        <button
          key={f.value}
          type="button"
          role="radio"
          aria-checked={value === f.value}
          onClick={() => onChange(f.value)}
          className={cn(
            "h-10 rounded-md px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === f.value ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

function SortBy({ value, onChange }: { value: ContactSort; onChange: (s: ContactSort) => void }) {
  return (
    <label className="inline-flex items-center gap-2 whitespace-nowrap">
      Sort by
      <select className={cn(selectCls, "w-auto")} value={value} onChange={(e) => onChange(contactSortFromUrl(e.target.value))}>
        {CONTACT_SORTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** "12 bills this month", only when the list is sorted by it. */
function MonthBills({ contact }: { contact: ContactWithDues }) {
  const n = contact.billsThisMonth;
  if (n === undefined) return null;
  return (
    <span className="num text-sm font-normal text-muted-foreground">
      {n === 0 ? "No bills" : n === 1 ? "1 bill" : `${n.toLocaleString("en-IN")} bills`} this month
    </span>
  );
}

/**
 * What the party owes, or we owe them. Customers: red when the oldest unpaid bill is over 60 days old.
 * A "both" party shows both lines.
 */
function Owed({ contact }: { contact: ContactWithDues }) {
  const d = contact.dues;
  const asCustomer = contact.contactType !== "supplier";
  const asSupplier = contact.contactType !== "customer";
  const lines: React.ReactNode[] = [];
  if (asCustomer) {
    if (d.owed > 0) {
      lines.push(
        <span key="c" className={cn("block font-bold", d.overdue && "text-destructive")}>
          {formatRupees(d.owed)}
          {d.overdue && <span className="sr-only"> (over 60 days)</span>}
        </span>,
      );
    } else if (d.surplus > 0) {
      lines.push(
        <span key="c" className="block text-muted-foreground">
          Advance {formatRupees(d.surplus)}
        </span>,
      );
    }
  }
  if (asSupplier && d.supplierOwed > 0) {
    lines.push(
      <span key="s" className="block">
        We owe {formatRupees(d.supplierOwed)}
      </span>,
    );
  }
  return lines.length ? <>{lines}</> : <span className="text-muted-foreground">—</span>;
}

function ContactsTable({ contacts }: { contacts: ContactWithDues[] }) {
  return (
    <Card className="hidden overflow-hidden p-0 sm:block sm:p-0">
      <table className={tableCls}>
        <thead className="border-b border-border bg-muted/60 text-muted-foreground">
          <tr>
            <th className="px-4 py-1 font-semibold">Name</th>
            <th className="px-4 py-1 font-semibold">City</th>
            <th className="px-4 py-1 text-right font-semibold">Owed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {contacts.map((c) => (
            <OpenRow key={c.id} href={`/customers/${c.id}`}>
              <td className="px-4 py-1">
                <span className="flex flex-wrap items-center gap-2 font-bold">
                  <GuardedLink href={`/customers/${c.id}`} className="underline-offset-4 hover:underline">
                    {c.name}
                  </GuardedLink>
                  <TypeLabel contact={c} />
                  <MonthBills contact={c} />
                </span>
              </td>
              <td className="px-4 py-1">{c.city}</td>
              <td className="num px-4 py-1 text-right whitespace-nowrap">
                <Owed contact={c} />
              </td>
            </OpenRow>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ContactCards({ contacts }: { contacts: ContactWithDues[] }) {
  return (
    <ul className="grid gap-3 sm:hidden">
      {contacts.map((c) => (
        <li key={c.id}>
          <GuardedLink
            href={`/customers/${c.id}`} onNavigate={() => openedRow.set(`/customers/${c.id}`)}
            className="flex items-start justify-between gap-3 rounded-xl border border-border bg-card p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span>
              <span className="flex flex-wrap items-center gap-2 text-lg font-bold">
                {c.name}
                <TypeLabel contact={c} />
                <MonthBills contact={c} />
              </span>
              <span className="mt-1 block">{c.city}</span>
            </span>
            <span className="num text-right">
              <Owed contact={c} />
            </span>
          </GuardedLink>
        </li>
      ))}
    </ul>
  );
}

const filterFromUrl = (raw: string | null): Filter => (raw === "customers" || raw === "suppliers" ? raw : "all");

export function CustomersList() {
  const firmId = useFirmId();
  const url = useListUrl();
  const { text, setText, search, typing } = useUrlSearch(url);
  const filter = filterFromUrl(url.get("type"));
  const sort = contactSortFromUrl(url.get("sort"));
  const page = url.page;
  const { data: paged, error, isError, isPending, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: [...keys.contactsPage(firmId ?? "", { q: search, type: filter, sort, page }), "dues"],
    queryFn: ({ signal }) => listContactsWithDues({ q: search, type: filter, sort, page }, signal),
    enabled: Boolean(firmId),
    placeholderData: keepPreviousData,
  });
  const data = paged?.rows;
  const kind = filter === "suppliers" ? "supplier" : filter === "customers" ? "customer" : "party";

  let body: React.ReactNode;
  if (isError && !data) {
    body = <ListError what="Customers" error={error} onRetry={() => refetch()} />;
  } else if (isPending || !data) {
    body = <ListPlaceholder label="Loading customers" columns={["flex-1", "w-28", "w-32"]} />;
  } else if (data.length === 0 && search) {
    body = (
      <ListMessage title={`No ${kind} matches “${search}”`}>
        <p className="text-muted-foreground">Search by name or city.</p>
        <button type="button" className={btnOutline} onClick={() => setText("")}>
          Clear search
        </button>
      </ListMessage>
    );
  } else if (data.length === 0 && page > 1) {
    body = <NoSuchPage page={page} firstPageHref={url.href({ page: null })} />;
  } else if (data.length === 0 && filter !== "all") {
    body = (
      <ListMessage title={filter === "suppliers" ? "No suppliers yet" : "No customers yet"}>
        {filter === "suppliers" ? (
          <GuardedLink href="/customers/new?type=supplier" className={btnPrimary}>
            <Plus className="size-5" aria-hidden />
            Add a supplier
          </GuardedLink>
        ) : (
          <GuardedLink href="/customers/new" className={btnPrimary}>
            <Plus className="size-5" aria-hidden />
            Add a customer
          </GuardedLink>
        )}
      </ListMessage>
    );
  } else if (data.length === 0) {
    body = (
      <ListMessage title="No customers yet">
        <p className="text-muted-foreground">Add the parties you bill. Suppliers can be added here too.</p>
        <GuardedLink href="/customers/new" className={btnPrimary}>
          <Plus className="size-5" aria-hidden />
          Add your first customer
        </GuardedLink>
      </ListMessage>
    );
  } else {
    body = (
      <div className={cn("transition-opacity duration-150", isPlaceholderData && "opacity-60")}>
        <ContactsTable contacts={data} />
        <ContactCards contacts={data} />
        {paged && <Pager paged={paged} label="Customers" hrefFor={(n) => url.href({ page: n === 1 ? null : n })} />}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Customers"
        sub="Customers and suppliers. Red: unpaid for over 60 days."
        actions={
          <>
            <GuardedLink href="/customers/new?type=supplier" className={btnOutline}>
              <Plus className="size-5" aria-hidden />
              Add supplier
            </GuardedLink>
            <PrimaryAction sectionHref="/customers" />
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <ListSearch value={text} onChange={setText} label="Search customers and suppliers" placeholder="Search name or city" />
        </div>
        <FilterTabs value={filter} onChange={(f) => url.set({ type: f === "all" ? null : f, page: null })} />
        <SortBy value={sort} onChange={(s) => url.set({ sort: s === "name" ? null : s, page: null })} />
      </div>
      <p className="sr-only" role="status">
        {typing || (isFetching && isPlaceholderData) ? "Searching" : paged ? showingText(paged) : ""}
      </p>
      <div className="mt-4">{body}</div>
    </>
  );
}
