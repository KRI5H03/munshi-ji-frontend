import { api } from "@/lib/api/client";
import { PAGE_SIZE, type PageOf, type Sort } from "@/lib/paging";

// Shapes copied from docs/API.md, section "Summary". Owner only. Money is whole paise.

export type Gst = { cgst: number; sgst: number; igst: number };
/** GST credit the firm already had on the 1st of `month` ("2026-04"). */
export type GstOpening = Gst & { month: string };

export async function getGstOpening(signal?: AbortSignal): Promise<GstOpening | null> {
  return (await api<{ opening: GstOpening | null }>("/businesses/gst-opening", { signal })).opening;
}

export async function setGstOpening(body: GstOpening): Promise<GstOpening> {
  return (await api<{ opening: GstOpening }>("/businesses/gst-opening", { method: "PUT", body })).opening;
}

export function removeGstOpening(): Promise<void> {
  return api<void>("/businesses/gst-opening", { method: "DELETE" });
}

/** sales and purchases are bill totals, GST included; received and paid leave out kasar. */
export type Figures = { sales: number; purchases: number; received: number; paid: number; gstCollected: number; gstPaid: number };

export type YearRow = Figures & { fy: string };

export function getYears(signal?: AbortSignal): Promise<{ years: YearRow[]; total: Figures }> {
  return api("/summary/years", { signal });
}

/** One month of "GST to pay". `used` is by the tax it paid, `carried` by the kind of credit. */
export type GstRow = { month: string; collected: Gst; carriedIn: Gst; purchase: Gst; used: Gst; cash: Gst; carried: Gst };

export type YearSummary = {
  fy: string;
  months: (Figures & { month: string })[];
  quarters: (Figures & { quarter: string })[];
  total: Figures;
  gst: { opening: GstOpening | null; startsIn: string | null; rows: GstRow[] };
};

export function getYear(fy: string, signal?: AbortSignal): Promise<YearSummary> {
  return api(`/summary/years/${encodeURIComponent(fy)}`, { signal });
}

export type RateSplit = Gst & { gstRateBp: number; taxable: number };
export type PeriodSide = Gst & { bills: number; taxable: number; roundOff: number; total: number; rates: RateSplit[] };

export type SummaryBill = Gst & {
  id: string;
  docType: "sale" | "purchase";
  date: string;
  billNo: string;
  partyId: string;
  partyName: string;
  partyGstin: string | null;
  stateCode: string;
  taxable: number;
  roundOff: number;
  total: number;
};

export type BillKind = "all" | "sales" | "purchases";
export type PeriodQuery = { type: BillKind; sort: Sort; page: number; all?: boolean };

type PeriodHead = { fy: string; period: string; from: string; to: string; sales: PeriodSide; purchases: PeriodSide };
export type PeriodSummary = PeriodHead & { bills: PageOf<SummaryBill> };

const periodPath = (fy: string, period: string) => `/summary/years/${encodeURIComponent(fy)}/periods/${encodeURIComponent(period)}`;

/** `period`: a month ("2026-12"), a quarter ("q3") or "year". `all` sends every bill, for Print. */
export function getPeriod(fy: string, period: string, q: PeriodQuery, signal?: AbortSignal): Promise<PeriodSummary> {
  return api(periodPath(fy, period), {
    query: { type: q.type, sort: q.sort, page: String(q.page), pageSize: String(PAGE_SIZE), all: q.all ? "1" : undefined },
    signal,
  });
}

export type SummaryExport = PeriodHead & {
  saleBills: SummaryBill[];
  purchaseBills: SummaryBill[];
  hsn: (Gst & { hsnCode: string; gstRateBp: number; taxable: number; quantities: { unit: string; qty: number }[] })[];
  gst: GstRow[];
};

/** Everything for the CA's Excel file, every bill included. */
export function getExport(fy: string, period: string, signal?: AbortSignal): Promise<SummaryExport> {
  return api(`${periodPath(fy, period)}/export`, { signal });
}
