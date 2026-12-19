import { describe, expect, it } from "vitest";
import { livePurchasePreview } from "@/lib/bill/live-preview";
import { formatQtyMilli, parseQtyMilli } from "@/lib/bill/parse";
import {
  gstLocked,
  newPurchaseLine,
  purchaseFieldFor,
  purchaseSchema,
  toCreatePurchaseBody,
  type PurchaseFormValues,
} from "@/lib/schemas/purchase";
import type { PurchaseLineValues } from "@/lib/schemas/purchase";
import type { Contact, Item } from "@/lib/types";

const supplier = { id: "c1", contactType: "supplier", stateCode: "24", gstin: "24AAAAA0000A1Z5" } as Contact;
const unregistered = { id: "c2", contactType: "supplier", stateCode: "09", gstin: null } as Contact;
const item = { id: "i1", hsnCode: "62114290", designNo: "BC-101", stockQty: 0 } as Item;
const itemLine = (over: Partial<PurchaseLineValues> = {}): PurchaseLineValues => ({
  ...newPurchaseLine("k", "item", item),
  qty: "100",
  rate: "850",
  ...over,
});
const fabric = (over: Partial<PurchaseLineValues> = {}): PurchaseLineValues => ({
  ...newPurchaseLine("f", "free"),
  description: " Cotton fabric ",
  hsnCode: "5208",
  qty: "45.5",
  unit: "mtr",
  rate: "120.50",
  gst: "1200",
  ...over,
});
const preview = (v: PurchaseFormValues, interState: boolean) =>
  livePurchasePreview(v, interState, gstLocked(v.supplier));

function values(over: Partial<PurchaseFormValues> = {}): PurchaseFormValues {
  return {
    date: "2026-11-16",
    supplier,
    supplierInvoiceNo: " sv/42 ",
    lines: [itemLine()],
    discounts: ["", ""],
    shippingCost: "",
    transportType: "",
    grRrNo: "",
    transport: "",
    vehicleNo: "",
    station: "",
    ...over,
  };
}

describe("purchase form", () => {
  it("matches the API example: 100 x 850 from another state is 89,250 with IGST", () => {
    const { preview: p } = preview(values(), true);
    expect(p).toMatchObject({ taxable: 8500000, igst: 425000, cgst: 0, sgst: 0, grandTotal: 8925000 });
  });

  it("allows buying an item with no stock (a purchase adds stock)", () => {
    expect(purchaseSchema.safeParse(values()).success).toBe(true);
  });

  it("needs a supplier and the supplier's bill number", () => {
    const result = purchaseSchema.safeParse(values({ supplier: null, supplierInvoiceNo: "  " }));
    expect(result.success).toBe(false);
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["supplier", "supplierInvoiceNo"]));
  });

  it("refuses a shipping cost that is not an amount", () => {
    const result = purchaseSchema.safeParse(values({ shippingCost: "12.345" }));
    expect(result.success).toBe(false);
    expect(result.error!.issues[0].path).toEqual(["shippingCost"]);
  });

  it("builds the API body: paise, uppercased bill no., shipping kept apart", () => {
    const body = toCreatePurchaseBody(
      values({ shippingCost: "1,250.5", transportType: " Road ", vehicleNo: "up32 ab 1234", discounts: ["10", ""] }),
    );
    expect(body).toEqual({
      date: "2026-11-16",
      supplierContactId: "c1",
      supplierInvoiceNo: "SV/42",
      lines: [{ kind: "item", itemId: "i1", qtyMilli: 100000, rate: 85000 }],
      discounts: [10000],
      shippingCost: 125050,
      transportType: "Road",
      grRrNo: undefined,
      transport: undefined,
      vehicleNo: "UP32 AB 1234",
      station: undefined,
    });
  });

  it("sends shipping 0 when left empty, and shipping never changes the total", () => {
    expect(toCreatePurchaseBody(values()).shippingCost).toBe(0);
    const without = preview(values(), true).preview!.grandTotal;
    const withShipping = preview(values({ shippingCost: "5000" }), true).preview!.grandTotal;
    expect(withShipping).toBe(without);
  });

  it("puts API field errors under the right form field", () => {
    expect(purchaseFieldFor("supplierContactId")).toBe("supplier");
    expect(purchaseFieldFor("supplierInvoiceNo")).toBe("supplierInvoiceNo");
    expect(purchaseFieldFor("lines.2.itemId")).toBe("lines.2.qty");
    expect(purchaseFieldFor("lines.1.qtyMilli")).toBe("lines.1.qty");
    expect(purchaseFieldFor("lines.1.gstRateBp")).toBe("lines.1.gst");
    expect(purchaseFieldFor("lines.1.hsnCode")).toBe("lines.1.hsnCode");
    expect(purchaseFieldFor("shippingCost")).toBe("shippingCost");
    expect(purchaseFieldFor("billedToContactId")).toBeUndefined();
  });
});

describe("item and raw-material lines", () => {
  it("matches the API example: 10 x 850 by rule + 45.5 MTR x 120.50 at 12%, same state = 15,066", () => {
    const local = { ...supplier, stateCode: "09" };
    const { preview: p, lineRate } = preview(values({ supplier: local, lines: [itemLine({ qty: "10" }), fabric()] }), false);
    expect(p).toMatchObject({ taxable: 1398275, cgst: 54147, sgst: 54147, igst: 0, roundOff: 31, grandTotal: 1506600 });
    expect([...lineRate.values()]).toEqual([500, 1200]);
  });

  it("the GST % picked on an item line wins over the rule", () => {
    const { preview: p } = preview(values({ lines: [itemLine({ qty: "1", gst: "1200" })] }), true);
    expect(p).toMatchObject({ igst: 10200, grandTotal: 95200 });
  });

  it("supplier with no GSTIN: every line at 0%, and 0 is sent", () => {
    const v = values({ supplier: unregistered, lines: [itemLine({ qty: "1", rate: "3000" }), fabric({ gst: "" })] });
    expect(purchaseSchema.safeParse(v).success).toBe(true);
    const { preview: p } = preview(v, false);
    expect(p).toMatchObject({ taxable: 848275, cgst: 0, sgst: 0, grandTotal: 848300 });
    expect(toCreatePurchaseBody(v).lines.map((l) => l.gstRateBp)).toEqual([0, 0]);
  });

  it("a raw-material line needs description, HSN, qty, unit and GST %", () => {
    const result = purchaseSchema.safeParse(
      values({ lines: [fabric({ description: " ", hsnCode: "52A", qty: "1.2345", unit: "", gst: "" })] }),
    );
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(
      expect.arrayContaining(["lines.0.description", "lines.0.hsnCode", "lines.0.qty", "lines.0.unit", "lines.0.gst"]),
    );
    // Not counted in the total until it is complete.
    expect(preview(values({ lines: [fabric({ gst: "" })] }), true).completeLines).toBe(0);
  });

  it("an item line needs an item and whole pieces", () => {
    const result = purchaseSchema.safeParse(values({ lines: [itemLine({ item: null, qty: "2.5" })] }));
    const paths = result.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["lines.0.item", "lines.0.qty"]));
  });

  it("builds both line kinds for the API", () => {
    const body = toCreatePurchaseBody(values({ lines: [itemLine(), fabric()] }));
    expect(body.lines).toEqual([
      { kind: "item", itemId: "i1", qtyMilli: 100000, rate: 85000 },
      { kind: "free", description: "Cotton fabric", hsnCode: "5208", qtyMilli: 45500, unit: "MTR", rate: 12050, gstRateBp: 1200 },
    ]);
  });

  it("reads and shows qty to 3 decimals", () => {
    expect(parseQtyMilli("45.5")).toBe(45500);
    expect(parseQtyMilli("0.001")).toBe(1);
    expect(parseQtyMilli("1,200")).toBe(1200000);
    expect(parseQtyMilli("1.2345")).toBeNull();
    expect(parseQtyMilli("abc")).toBeNull();
    expect(formatQtyMilli(45500)).toBe("45.5");
    expect(formatQtyMilli(1)).toBe("0.001");
    expect(formatQtyMilli(12000)).toBe("12");
  });
});

describe("customers page filter", () => {
  it("shows Both under Customers and under Suppliers", async () => {
    const { matchesFilter } = await import("@/lib/schemas/contact");
    const types = ["customer", "supplier", "both"] as const;
    const shown = (filter: "all" | "customers" | "suppliers") =>
      types.filter((contactType) => matchesFilter({ contactType }, filter));
    expect(shown("all")).toEqual(["customer", "supplier", "both"]);
    expect(shown("customers")).toEqual(["customer", "both"]);
    expect(shown("suppliers")).toEqual(["supplier", "both"]);
  });
});
