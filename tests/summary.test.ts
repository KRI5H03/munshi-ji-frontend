import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sectionsFor } from "@/components/shell/nav";
import type { SummaryExport } from "@/lib/api/summary";
import { backFromPeriod, chartTicks, periodTitle, shortRupees, viewFromUrl } from "@/lib/summary";
import { summaryFilename, summarySheets } from "@/lib/summary-excel";
import type { Business } from "@/lib/types";
import { makeWorkbook, type Cell } from "@/lib/xlsx";

describe("summary names and addresses", () => {
  it("names months, quarters and the year", () => {
    expect(["2026-12", "q1", "q4", "year"].map((p) => periodTitle("2026-27", p))).toEqual(["December 2026", "April to June 2026", "January to March 2027", "Full year 2026-27"]);
  });
  it("Back goes to the view that lists the period", () => {
    expect(["2026-12", "q1", "year"].map((p) => backFromPeriod("2026-27", p))).toEqual(["/summary/2026-27", "/summary/2026-27?view=quarter", "/summary/2026-27?view=year"]);
    expect([viewFromUrl("gst"), viewFromUrl("x"), viewFromUrl(null)]).toEqual(["gst", "month", "month"]);
  });
  it("staff do not get Summary in the menu", () => {
    const has = (role: "owner" | "staff" | undefined) => sectionsFor(role).some((s) => s.href === "/summary");
    expect([has("owner"), has("staff"), has(undefined)]).toEqual([true, false, false]);
  });
});

describe("chart scale", () => {
  it("round steps that reach the highest bar, also with no sales", () => {
    expect(chartTicks(43_000_000).map(shortRupees)).toEqual(["₹0", "₹2 L", "₹4 L", "₹6 L"]);
    for (const max of [0, 1, 99, 12_345, 1_05_000, 9_99_99_999, 7_77_77_77_777]) {
      const t = chartTicks(max);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(max);
      expect(t.length).toBeLessThanOrEqual(6);
      expect(t.every(Number.isSafeInteger)).toBe(true);
    }
  });
  it("lakh and crore", () => expect([50_000_00, 2_50_000_00, 3_00_00_000_00].map(shortRupees)).toEqual(["₹50,000", "₹2.5 L", "₹3 Cr"]));
});

describe("the CA's Excel file", () => {
  const bill = (over: object) => ({ id: "x", docType: "sale", date: "2026-12-05", billNo: "1/2026-27", partyId: "p", partyName: "A & B", partyGstin: "09ABCDE1234F1Z5", stateCode: "09", taxable: 100_00, cgst: 2_50, sgst: 2_50, igst: 0, roundOff: 0, total: 105_00, ...over });
  const gst = { cgst: 5_00, sgst: 5_00, igst: 0 };
  const side = { bills: 2, taxable: 200_00, cgst: 5_00, sgst: 5_00, igst: 0, roundOff: -10, total: 209_90 };
  const x = {
    fy: "2026-27",
    period: "2026-12",
    from: "2026-12-01",
    to: "2026-12-31",
    sales: { ...side, rates: [{ gstRateBp: 500, taxable: 200_00, ...gst }] },
    purchases: { ...side, bills: 0, taxable: 0, cgst: 0, sgst: 0, roundOff: 0, total: 0, rates: [] },
    saleBills: [bill({}), bill({ billNo: "2/2026-27", partyGstin: null, roundOff: -10, total: 104_90 })],
    purchaseBills: [],
    hsn: [
      { hsnCode: "6211", gstRateBp: 500, taxable: 150_00, cgst: 3_75, sgst: 3_75, igst: 0, quantities: [{ unit: "PCS", qty: 7 }] },
      { hsnCode: "6212", gstRateBp: 500, taxable: 50_00, cgst: 1_25, sgst: 1_25, igst: 0, quantities: [{ unit: "MTR", qty: 2 }, { unit: "PCS", qty: 3 }] },
    ],
    gst: [{ month: "2026-12", collected: gst, carriedIn: gst, purchase: gst, used: gst, cash: { cgst: 0, sgst: 0, igst: 0 }, carried: gst }],
  } as unknown as SummaryExport;
  const firm = { name: "RAM / SONS", address: "Agra", gstin: "09ABCDE1234F1Z5", msmeUdhyamNo: null } as Business;
  const sheets = summarySheets(firm, x);
  const totalRow = (rows: Cell[][]) => rows.findLast((r) => typeof r[0] === "object" && r[0] !== null && "text" in r[0] && r[0].text === "Total")!;

  it("four sheets, with totals that match", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Sales register", "Purchase register", "HSN summary", "GST summary"]);
    const b = (paise: number) => ({ paise, bold: true });
    expect(totalRow(sheets[0]!.rows).slice(5)).toEqual([b(200_00), b(5_00), b(5_00), b(0), b(-10), b(209_90)]);
    expect(totalRow(sheets[1]!.rows).slice(5)).toEqual([0, 0, 0, 0, 0, 0].map(b));
    expect(totalRow(sheets[2]!.rows).slice(4)).toEqual([b(200_00), b(5_00), b(5_00), b(0), b(210_00)]);
    expect(sheets[2]!.rows.at(-2)!.slice(2, 4)).toEqual([null, "2 MTR + 3 PCS"]);
    expect(sheets[3]!.rows.at(-1)).toEqual(["Estimate. Your CA confirms the final amount."]);
    expect(summaryFilename(firm, x)).toBe("Summary RAM   SONS December 2026.xlsx");
  });

  it("makes a sound file with every sheet in it", () => {
    const file = join(mkdtempSync(join(tmpdir(), "summary-")), "s.xlsx");
    writeFileSync(file, makeWorkbook(sheets));
    execFileSync("unzip", ["-tq", file]);
    const part = (name: string) => execFileSync("unzip", ["-p", file, name]).toString();
    expect(part("xl/workbook.xml").match(/<sheet name="[^"]+"/g)).toHaveLength(4);
    expect(part("xl/worksheets/sheet1.xml")).toContain("A &amp; B");
    expect(part("xl/worksheets/sheet1.xml")).toContain("<v>-0.1</v>");
    expect(part("xl/worksheets/sheet4.xml")).toContain("To pay in cash");
    for (const p of ["[Content_Types].xml", "xl/_rels/workbook.xml.rels"]) expect(execFileSync("unzip", ["-p", file, p.replace("[", "\\[")]).toString()).toContain("sheet4.xml");
  });
});
