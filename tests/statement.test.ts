import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { financialYearRange } from "@/lib/fy";
import { drCr, rowHref, statementFilename, statementSheet, type StatementInput } from "@/lib/statement";
import { makeXlsx } from "@/lib/xlsx";

const input = {
  firm: { name: "RAM & SONS", address: "12 Hing Ki Mandi", gstin: "09ABCDE1234F1Z5", msmeUdhyamNo: "UDYAM-UP-00-1234567" },
  contact: { name: "SHYAM / CO", city: "Agra", gstin: null, contactType: "customer" },
  which: "customer",
  range: { from: "2026-04-01", to: "2027-03-31" },
  rows: [
    { date: "2026-04-05", type: "sale", billNo: "1", details: "=1+1 <KURTA>", particulars: "", debit: 1_07_640_00, credit: 0, balance: 1_12_640_00, invoiceId: "i1", paymentId: null },
    { date: "2026-04-09", type: "receipt", billNo: "R-1", details: "UPI, HDFC", particulars: "", debit: 0, credit: 2_00_000_00, balance: -87_360_00, invoiceId: null, paymentId: "p1" },
  ],
  totals: { opening: 5_000_00, debit: 1_07_640_00, credit: 2_00_000_00, closing: -87_360_00 },
} as unknown as StatementInput;

describe("statement", () => {
  it("financial year runs 1 April to 31 March", () => {
    expect(financialYearRange("2026-12-25")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(financialYearRange("2027-03-31")).toEqual({ from: "2026-04-01", to: "2027-03-31" });
    expect(financialYearRange("2027-04-01")).toEqual({ from: "2027-04-01", to: "2028-03-31" });
  });

  it("Dr when they owe us, Cr when we owe them", () => {
    expect([drCr(5_000_00), drCr(-400_00), drCr(0)]).toEqual(["5,000.00 Dr", "400.00 Cr", "0.00"]);
  });

  it("a bill row opens its bill, a receipt opens nothing", () => {
    expect(rowHref(input.rows[0]!, "customer")).toBe("/bills/i1");
    expect(rowHref(input.rows[0]!, "supplier")).toBe("/purchases/i1");
    expect(rowHref(input.rows[1]!, "customer")).toBeNull();
  });

  it("the sheet has the firm on top, opening first, totals and closing last", () => {
    const sheet = statementSheet(input);
    expect(sheet.slice(0, 4).map((r) => r[0])).toEqual([{ text: "RAM & SONS", bold: true }, "12 Hing Ki Mandi", "GSTIN: 09ABCDE1234F1Z5", "MSME Udyam no.: UDYAM-UP-00-1234567"]);
    expect(sheet.at(-5)!.slice(3)).toEqual(["Opening balance", null, null, { paise: 5_000_00 }, "Dr"]);
    expect(sheet.at(-1)!.slice(6)).toEqual([{ paise: 87_360_00, bold: true }, { text: "Cr", bold: true }]);
    expect(statementFilename(input)).toBe("Statement SHYAM   CO 2026-04-01 to 2027-03-31.xlsx");
  });

  it("makes a sound .xlsx: text stays text, money and dates are numbers", () => {
    const file = join(mkdtempSync(join(tmpdir(), "xlsx-")), "s.xlsx");
    writeFileSync(file, makeXlsx("Statement", statementSheet(input), [10]));
    execFileSync("unzip", ["-tq", file]); // checks every size and checksum
    const xml = execFileSync("unzip", ["-p", file, "xl/worksheets/sheet1.xml"]).toString();
    expect(xml).toContain("RAM &amp; SONS");
    expect(xml).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;KURTA&gt;</t>');
    expect(xml).toContain("<v>107640</v>");
    expect(xml).toContain("<v>46117</v>"); // 5 Apr 2026
    expect(xml).not.toContain("<f>");
  });
});
