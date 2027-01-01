// The CA's Excel file: Sales register, Purchase register, HSN summary (sales) and GST summary of a
// month, quarter or year. Every bill is in it, and the totals are the ones on the screen.
import type { Gst, PeriodSide, SummaryBill, SummaryExport } from "@/lib/api/summary";
import { formatBp, formatDate, formatMonth } from "@/lib/money";
import { stateName } from "@/lib/states";
import { firmLines } from "@/lib/statement";
import { GST_COLUMNS, GST_NOTE, gstTotal, periodTitle } from "@/lib/summary";
import type { Business } from "@/lib/types";
import type { Cell, Sheet } from "@/lib/xlsx";

const bold = (text: string): Cell => ({ text, bold: true });
const money = (paise: number): Cell => ({ paise });
const boldMoney = (paise: number): Cell => ({ paise, bold: true });
const sum = <T>(rows: T[], pick: (r: T) => number): number => rows.reduce((s, r) => s + pick(r), 0);

/** Firm name, address and GSTIN, then what the sheet is and for which dates. */
const top = (firm: Business, title: string, x: SummaryExport): Cell[][] => [
  [bold(firm.name)],
  ...firmLines(firm).map((l): Cell[] => [l]),
  [bold(`${title}, ${periodTitle(x.fy, x.period)}`)],
  [`${formatDate(x.from)} to ${formatDate(x.to)}. Cancelled bills are left out.`],
  [],
];

function register(firm: Business, x: SummaryExport, title: string, party: string, bills: SummaryBill[]): Sheet {
  return {
    name: title,
    widths: [12, 18, 34, 18, 22, 15, 13, 13, 13, 10, 16],
    rows: [
      ...top(firm, title, x),
      ["Date", "Bill no.", party, "GSTIN", "State", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total"].map(bold),
      ...bills.map((b): Cell[] => [
        { date: b.date },
        b.billNo,
        b.partyName,
        b.partyGstin,
        `${b.stateCode} ${stateName(b.stateCode)}`,
        money(b.taxable),
        money(b.cgst),
        money(b.sgst),
        money(b.igst),
        money(b.roundOff),
        money(b.total),
      ]),
      [
        bold("Total"),
        null,
        null,
        null,
        null,
        ...(["taxable", "cgst", "sgst", "igst", "roundOff", "total"] as const).map((k) => boldMoney(sum(bills, (b) => b[k]))),
      ],
    ],
  };
}

function hsnSheet(firm: Business, x: SummaryExport): Sheet {
  const taxes = ["taxable", "cgst", "sgst", "igst"] as const;
  return {
    name: "HSN summary",
    widths: [12, 10, 12, 16, 16, 14, 14, 14, 16],
    rows: [
      ...top(firm, "HSN summary of sales", x),
      ["HSN", "GST rate", "Quantity", "Unit", "Taxable", "CGST", "SGST", "IGST", "With GST"].map(bold),
      ...x.hsn.map((h): Cell[] => {
        // Almost always one unit. With more, a single number would add pieces to metres.
        const one = h.quantities.length === 1 ? h.quantities[0]! : null;
        return [
          h.hsnCode,
          formatBp(h.gstRateBp),
          one ? one.qty : null,
          one ? one.unit : h.quantities.map((q) => `${q.qty} ${q.unit}`).join(" + "),
          ...taxes.map((k) => money(h[k])),
          money(h.taxable + gstTotal(h)),
        ];
      }),
      [bold("Total"), null, null, null, ...taxes.map((k) => boldMoney(sum(x.hsn, (h) => h[k]))), boldMoney(sum(x.hsn, (h) => h.taxable + gstTotal(h)))],
    ],
  };
}

const TAXES: [keyof Gst, string][] = [
  ["cgst", "CGST"],
  ["sgst", "SGST"],
  ["igst", "IGST"],
];

function gstSheet(firm: Business, x: SummaryExport): Sheet {
  const side = (title: string, s: PeriodSide): Cell[][] => [
    [title, "Taxable", "CGST", "SGST", "IGST", "With GST"].map(bold),
    ...s.rates.map((r): Cell[] => [formatBp(r.gstRateBp), money(r.taxable), money(r.cgst), money(r.sgst), money(r.igst), money(r.taxable + gstTotal(r))]),
    ["Round off", null, null, null, null, money(s.roundOff)],
    [bold("Total"), boldMoney(s.taxable), boldMoney(s.cgst), boldMoney(s.sgst), boldMoney(s.igst), boldMoney(s.total)],
    [],
  ];
  return {
    name: "GST summary",
    widths: [24, 18, 18, 20, 16, 16, 22],
    rows: [
      ...top(firm, "GST summary", x),
      ...side("Sales by GST rate", x.sales),
      ...side("Purchases by GST rate", x.purchases),
      ["GST to pay", ...GST_COLUMNS.map((c) => c.label)].map(bold),
      ...x.gst.flatMap((m): Cell[][] => [
        [bold(formatMonth(m.month)), ...GST_COLUMNS.map((c) => boldMoney(gstTotal(m[c.key])))],
        ...TAXES.map(([k, label]): Cell[] => [label, ...GST_COLUMNS.map((c) => money(m[c.key][k]))]),
      ]),
      // As on the screen: the credit carried in and forward are balances, so they have no total.
      ...(x.gst.length > 1 ? [[bold("Total"), ...GST_COLUMNS.map((c): Cell => (c.adds ? boldMoney(sum(x.gst, (m) => gstTotal(m[c.key]))) : null))]] : []),
      ...(x.gst.length === 0 ? [["Nothing to count for these dates."]] : []),
      [GST_NOTE],
    ],
  };
}

export const summarySheets = (firm: Business, x: SummaryExport): Sheet[] => [
  register(firm, x, "Sales register", "Customer", x.saleBills),
  register(firm, x, "Purchase register", "Supplier", x.purchaseBills),
  hsnSheet(firm, x),
  gstSheet(firm, x),
];

/** "Summary BHOLA COLLECTION December 2026.xlsx", without characters Windows refuses. */
export const summaryFilename = (firm: Business, x: Pick<SummaryExport, "fy" | "period">): string =>
  `Summary ${firm.name.replace(/[\\/:*?"<>|]/g, " ").trim()} ${periodTitle(x.fy, x.period)}.xlsx`;
