import { describe, expect, it } from "vitest";
import { livePreview } from "@/lib/bill/live-preview";
import {
  purchaseFieldFor,
  purchaseSchema,
  toCreatePurchaseBody,
  type PurchaseFormValues,
} from "@/lib/schemas/purchase";
import type { Contact, Item } from "@/lib/types";

const supplier = { id: "c1", contactType: "supplier", stateCode: "24" } as Contact;
const item = { id: "i1", hsnCode: "62114290", designNo: "BC-101", stockQty: 0 } as Item;

function values(over: Partial<PurchaseFormValues> = {}): PurchaseFormValues {
  return {
    date: "2026-11-16",
    supplier,
    supplierInvoiceNo: " sv/42 ",
    lines: [{ key: "k", item, qty: "100", rate: "850" }],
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
    const { preview } = livePreview(values(), true);
    expect(preview).toMatchObject({ taxable: 8500000, igst: 425000, cgst: 0, sgst: 0, grandTotal: 8925000 });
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
      lines: [{ itemId: "i1", qty: 100, rate: 85000 }],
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
    const without = livePreview(values(), true).preview!.grandTotal;
    const withShipping = livePreview(values({ shippingCost: "5000" }), true).preview!.grandTotal;
    expect(withShipping).toBe(without);
  });

  it("puts API field errors under the right form field", () => {
    expect(purchaseFieldFor("supplierContactId")).toBe("supplier");
    expect(purchaseFieldFor("supplierInvoiceNo")).toBe("supplierInvoiceNo");
    expect(purchaseFieldFor("lines.2.itemId")).toBe("lines.2.qty");
    expect(purchaseFieldFor("shippingCost")).toBe("shippingCost");
    expect(purchaseFieldFor("billedToContactId")).toBeUndefined();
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
