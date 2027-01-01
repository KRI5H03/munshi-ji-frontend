import { describe, expect, it } from "vitest";
import { previewReceipt } from "@/lib/payments";
import type { AccountBill } from "@/lib/types";

const bill = (id: string, date: string, total: number, paid = 0, cancelled = false): AccountBill => ({
  id,
  date,
  billNo: id,
  total,
  paid,
  due: cancelled ? 0 : total - paid,
  state: cancelled ? "cancelled" : paid === total ? "paid" : paid > 0 ? "part_paid" : "unpaid",
  paymentId: null,
});

// Oldest first: ₹10,000 paid (1 Apr), ₹5,000 with ₹1,000 paid (10 Apr), ₹2,000 (20 Apr).
const bills = [bill("a", "2026-04-01", 10_00_000, 10_00_000), bill("b", "2026-04-10", 5_00_000, 1_00_000), bill("c", "2026-04-20", 2_00_000)];

describe("previewReceipt", () => {
  it("₹5,000 clears the ₹4,000 left on b, then ₹1,000 of c", () => {
    const p = previewReceipt(bills, 5_00_000, 0);
    expect(p.lines).toEqual([
      { id: "b", billNo: "b", date: "2026-04-10", due: 4_00_000, paidNow: 4_00_000, clears: true },
      { id: "c", billNo: "c", date: "2026-04-20", due: 2_00_000, paidNow: 1_00_000, clears: false },
    ]);
    expect(p.toSurplus).toBe(0);
  });

  it("kasar counts: ₹3,900 + ₹100 kasar clears b exactly", () => {
    const p = previewReceipt(bills, 3_90_000, 10_000);
    expect(p.lines).toEqual([{ id: "b", billNo: "b", date: "2026-04-10", due: 4_00_000, paidNow: 4_00_000, clears: true }]);
  });

  it("more than owed: the rest is surplus", () => {
    expect(previewReceipt(bills, 7_00_000, 0).toSurplus).toBe(1_00_000);
  });

  it("skips cancelled bills", () => {
    const p = previewReceipt([bill("x", "2026-03-01", 9_000, 0, true), ...bills], 100, 0);
    expect(p.lines.map((l) => l.id)).toEqual(["b"]);
  });

  it("the opening balance is cleared before any bill", () => {
    const opening = { amount: 5_00_000, asOn: "2026-04-01", paid: 2_00_000, due: 3_00_000, state: "part_paid" as const };
    const p = previewReceipt(bills, 4_00_000, 0, opening);
    expect(p.lines).toEqual([
      { id: "opening", billNo: null, date: "2026-04-01", due: 3_00_000, paidNow: 3_00_000, clears: true },
      { id: "b", billNo: "b", date: "2026-04-10", due: 4_00_000, paidNow: 1_00_000, clears: false },
    ]);
    expect(previewReceipt([], 5_00_000, 0, opening).toSurplus).toBe(2_00_000);
  });

  it("nothing owed: all surplus", () => {
    expect(previewReceipt([], 500, 0)).toEqual({ lines: [], toSurplus: 500 });
  });
});

describe("usageText (why a party cannot be deleted)", async () => {
  const { usageText } = await import("@/lib/api/contacts");
  const u = { saleBills: 0, purchaseBills: 0, payments: 0, openings: 0, owesYou: 0, youOwe: 0, inUse: true };
  it("bills and dues, same words as the server", () => {
    expect(usageText({ ...u, saleBills: 12, owesYou: 5_292_000 })).toBe("has 12 bills and owes ₹52,920");
    expect(usageText({ ...u, purchaseBills: 1, youOwe: 52_550 })).toBe("has 1 bill and you owe them ₹525.50");
    expect(usageText({ ...u, saleBills: 3, payments: 2 })).toBe("has 3 bills and 2 payments");
    expect(usageText({ ...u, openings: 1, owesYou: 5_00_000 })).toBe("has an opening balance and owes ₹5,000");
  });
});
