import { z } from "zod";
import { todayIso } from "@/lib/money";
import type { CreatePurchaseBody, PurchaseLineBody } from "@/lib/api/purchases";
import { parsePercent, parseQty, parseQtyMilli, parseRupees } from "@/lib/bill/parse";
import { MAX_LINES, discountProblem, fieldCheck, qtyProblem, rateProblem } from "@/lib/schemas/sale";
import type { Contact, Item, PaymentMode } from "@/lib/types";

// The New purchase form, checked with the same limits as POST /api/purchases in docs/API.md.
// Discounts follow New bill; a purchase adds stock, so there is no stock check.
// A line is an item from the list (whole pieces, stock goes up) or raw material
// (description, HSN, qty to 3 decimals, unit; no stock).

export type PurchaseLineKind = "item" | "free";

export type PurchaseLineValues = {
  key: string;
  kind: PurchaseLineKind;
  /** Item lines only; null until one is picked. */
  item: Item | null;
  /** Raw-material lines only. */
  description: string;
  hsnCode: string;
  unit: string;
  qty: string;
  rate: string;
  /**
   * GST in basis points as text, from the supplier's bill. "" on an item line means
   * "as per the garment rule"; on a raw-material line it means not chosen yet.
   */
  gst: string;
};

/** Units offered on a raw-material line. Any other unit can be typed. */
export const UNIT_SUGGESTIONS = ["MTR", "KG", "PCS", "DOZ", "GROSS", "ROLL"];

const MAX_QTY_MILLI = 100_000_000; // 1,00,000

/**
 * GST is locked at 0% only when a supplier IS chosen and has no GSTIN (an unregistered
 * supplier cannot charge GST). With no supplier yet, nothing is locked: item lines follow
 * the rule and raw-material lines need a rate, as for a registered supplier.
 */
export function gstLocked(supplier: { gstin: string | null } | null): boolean {
  return supplier !== null && !supplier.gstin?.trim();
}

export function newPurchaseLine(key: string, kind: PurchaseLineKind, item: Item | null = null): PurchaseLineValues {
  return { key, kind, item, description: "", hsnCode: "", unit: "", qty: "", rate: "", gst: "" };
}

/** Raw-material qty: up to 3 decimals, above 0. */
export function freeQtyProblem(text: string): string | null {
  if (!text.trim()) return "Enter the qty";
  const milli = parseQtyMilli(text);
  if (milli === null) return "Qty like 45 or 45.5 (up to 3 decimals)";
  if (milli < 1) return "Qty must be above 0";
  if (milli > MAX_QTY_MILLI) return "At most 1,00,000";
  return null;
}

export function descriptionProblem(text: string): string | null {
  if (!text.trim()) return "Enter what was bought";
  return text.trim().length > 200 ? "At most 200 characters" : null;
}

export function hsnProblem(text: string): string | null {
  if (!text.trim()) return "Enter the HSN code";
  return /^\d{4,8}$/.test(text.trim()) ? null : "HSN is 4 to 8 digits";
}

export function unitProblem(text: string): string | null {
  if (!text.trim()) return "Enter the unit";
  return text.trim().length > 10 ? "At most 10 characters" : null;
}

/** Qty of a line in thousandths, or null while it is not valid. */
export function lineQtyMilli(line: PurchaseLineValues): number | null {
  if (line.kind === "item") {
    return qtyProblem(line.qty) ? null : parseQty(line.qty)! * 1000;
  }
  return freeQtyProblem(line.qty) ? null : parseQtyMilli(line.qty);
}

/** Every problem on one line, keyed by its form field. */
export function lineProblems(
  line: PurchaseLineValues,
  locked: boolean,
): Partial<Record<"item" | "description" | "hsnCode" | "unit" | "qty" | "rate" | "gst", string>> {
  const found: Partial<Record<"item" | "description" | "hsnCode" | "unit" | "qty" | "rate" | "gst", string>> = {};
  const add = (field: keyof typeof found, message: string | null) => {
    if (message) found[field] = message;
  };
  if (line.kind === "item") {
    add("item", line.item ? null : "Choose an item");
    add("qty", qtyProblem(line.qty));
  } else {
    add("description", descriptionProblem(line.description));
    add("hsnCode", hsnProblem(line.hsnCode));
    add("qty", freeQtyProblem(line.qty));
    add("unit", unitProblem(line.unit));
    add("gst", !locked && !line.gst ? "Choose the GST %" : null);
  }
  add("rate", rateProblem(line.rate));
  return found;
}

export type PurchaseFormValues = {
  date: string;
  supplier: Contact | null;
  supplierInvoiceNo: string;
  lines: PurchaseLineValues[];
  discounts: [string, string];
  /** Rupees as typed. Saved for records only: not part of the GST or the total. */
  shippingCost: string;
  transportType: string;
  grRrNo: string;
  transport: string;
  vehicleNo: string;
  station: string;
  /** "Paid" = paid in full on the bill date, by payMode. */
  paid: "no" | "yes";
  payMode: PaymentMode | "";
};

export function shippingCostProblem(text: string): string | null {
  if (!text.trim()) return null;
  return parseRupees(text) === null ? "Amount like 500 or 500.50" : null;
}

const line = z.object({
  key: z.string(),
  kind: z.enum(["item", "free"]),
  item: z.custom<Item | null>(),
  description: z.string(),
  hsnCode: z.string(),
  unit: z.string(),
  qty: z.string(),
  rate: z.string(),
  gst: z.string(),
});

export const purchaseSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the bill date"),
    supplier: z.custom<Contact | null>().refine((c) => c !== null, "Choose a supplier"),
    supplierInvoiceNo: z
      .string()
      .trim()
      .min(1, "Enter the bill number printed on the supplier’s bill")
      .max(50, "At most 50 characters"),
    lines: z.array(line).min(1, "Add at least one line").max(MAX_LINES, `A bill can have at most ${MAX_LINES} lines`),
    discounts: z.tuple([fieldCheck(discountProblem), fieldCheck(discountProblem)]),
    shippingCost: fieldCheck(shippingCostProblem),
    transportType: z.string().trim().max(50, "At most 50 characters"),
    grRrNo: z.string().trim().max(50, "At most 50 characters"),
    transport: z.string().trim().max(100, "At most 100 characters"),
    vehicleNo: z.string().trim().max(20, "At most 20 characters"),
    station: z.string().trim().max(100, "At most 100 characters"),
    paid: z.enum(["no", "yes"]),
    payMode: z.enum(["", "cash", "upi", "bank", "cheque"]),
  })
  .superRefine((bill, ctx) => {
    const locked = gstLocked(bill.supplier);
    bill.lines.forEach((l, index) => {
      for (const [field, message] of Object.entries(lineProblems(l, locked))) {
        ctx.addIssue({ code: "custom", path: ["lines", index, field], message });
      }
    });
    if (bill.paid === "yes" && !bill.payMode) {
      ctx.addIssue({ code: "custom", path: ["payMode"], message: "Choose how it was paid" });
    }
    if (bill.paid === "yes" && bill.date > todayIso()) {
      ctx.addIssue({ code: "custom", path: ["date"], message: "A paid bill cannot be dated in the future" });
    }
    if (!bill.discounts[0].trim() && bill.discounts[1].trim()) {
      ctx.addIssue({ code: "custom", path: ["discounts", 0], message: "Fill discount 1 first" });
    }
  });

/**
 * Locked (no GSTIN): every line goes at 0%; the server forces 0 anyway. An item line left
 * "as per rule" sends no rate. Each line's own choice is kept in the form while locked.
 */
function toLineBody(l: PurchaseLineValues, locked: boolean): PurchaseLineBody {
  const qtyMilli = lineQtyMilli(l)!;
  const rate = parseRupees(l.rate)!;
  const gstRateBp = locked ? 0 : l.gst ? Number(l.gst) : undefined;
  if (l.kind === "item") {
    return { kind: "item", itemId: l.item!.id, qtyMilli, rate, ...(gstRateBp === undefined ? {} : { gstRateBp }) };
  }
  return {
    kind: "free",
    description: l.description.trim(),
    hsnCode: l.hsnCode.trim(),
    qtyMilli,
    unit: l.unit.trim().toUpperCase(),
    rate,
    gstRateBp: gstRateBp!,
  };
}

/** Call only with values that passed purchaseSchema. */
/** `bankId`: for a bill paid by UPI, bank or cheque. */
export function toCreatePurchaseBody(values: PurchaseFormValues, bankId?: string): CreatePurchaseBody {
  const text = (value: string) => value.trim() || undefined;
  return {
    date: values.date,
    supplierContactId: values.supplier!.id,
    supplierInvoiceNo: values.supplierInvoiceNo.trim().toUpperCase(),
    lines: values.lines.map((l) => toLineBody(l, gstLocked(values.supplier))),
    discounts: values.discounts.filter((d) => d.trim()).map((d) => parsePercent(d)!),
    shippingCost: values.shippingCost.trim() ? parseRupees(values.shippingCost)! : 0,
    transportType: text(values.transportType),
    grRrNo: text(values.grRrNo),
    transport: text(values.transport),
    vehicleNo: text(values.vehicleNo)?.toUpperCase(),
    station: text(values.station),
    ...(values.paid === "yes" && values.payMode ? { paid: { mode: values.payMode, ...(bankId ? { bankId } : {}) } } : {}),
  };
}

/** The API's field path (like "lines.0.qty") as a form field. */
export function purchaseFieldFor(apiField: string): string | undefined {
  if (apiField === "supplierContactId") return "supplier";
  if (/^lines\.\d+\.(rate|description|hsnCode|unit)$/.test(apiField)) return apiField;
  if (/^lines\.\d+\.qtyMilli$/.test(apiField)) return apiField.replace(/qtyMilli$/, "qty");
  if (/^lines\.\d+\.gstRateBp$/.test(apiField)) return apiField.replace(/gstRateBp$/, "gst");
  if (/^lines\.\d+\.(itemId|kind)$/.test(apiField)) return apiField.replace(/(itemId|kind)$/, "qty");
  if (apiField === "lines") return "lines";
  if (/^discounts\.[01]$/.test(apiField)) return apiField;
  if (apiField === "discounts") return "discounts.0";
  const same = ["date", "supplierInvoiceNo", "shippingCost", "transportType", "grRrNo", "transport", "vehicleNo", "station"];
  return same.includes(apiField) ? apiField : undefined;
}
