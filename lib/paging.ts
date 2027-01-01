/** Paging shared by every list. The server sends one page plus the total over all rows. */

/** Rows on one page of every list. */
export const PAGE_SIZE = 20;

/** How many matches a search box (customer, item) offers. Not a page: there is no Next there. */
export const PICKER_SIZE = 50;

export type Paged = { page: number; pageSize: number; total: number };

export type PageOf<T> = Paged & { rows: T[] };

export type Sort = "newest" | "oldest";

/** ?sort= from the URL: "oldest", else newest (the default, left out of the URL). */
export const sortFromUrl = (raw: string | null): Sort => (raw === "oldest" ? "oldest" : "newest");

/** Customers list: how the server sorts it. "name" is the default, left out of the URL. */
export type ContactSort = "name" | "bills" | "owes_us" | "we_owe";

export const CONTACT_SORTS: { value: ContactSort; label: string }[] = [
  { value: "name", label: "Name, A to Z" },
  { value: "bills", label: "Most bills this month" },
  { value: "owes_us", label: "Owes us most" },
  { value: "we_owe", label: "We owe most" },
];

export const contactSortFromUrl = (raw: string | null): ContactSort => CONTACT_SORTS.find((s) => s.value === raw)?.value ?? "name";

/** Which page numbers to show: always the first and last, the current one and its neighbours; null = "…". */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, 2, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages));
  if (page <= 3) [3, 4].forEach((n) => keep.add(n));
  if (page >= pages - 2) [pages - 3, pages - 2].forEach((n) => keep.add(n));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}

/** "Showing 21–40 of 5,653". */
export function showingText({ page, pageSize, total }: Paged): string {
  if (total === 0) return "Nothing to show";
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const n = (x: number) => x.toLocaleString("en-IN");
  return `Showing ${n(from)}–${n(to)} of ${n(total)}`;
}

/** A page number from the URL: a whole number from 1, else 1. */
export function pageFromUrl(raw: string | null): number {
  return raw && /^\d{1,6}$/.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
}
