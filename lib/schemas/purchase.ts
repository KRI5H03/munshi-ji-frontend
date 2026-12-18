import { z } from "zod";
import type { CreatePurchaseBody } from "@/lib/api/purchases";
import { parsePercent, parseQty, parseRupees } from "@/lib/bill/parse";
import {
  MAX_LINES,
  discountProblem,
  fieldCheck,
  qtyProblem,
  rateProblem,
  type BillLineValues,
} from "@/lib/schemas/sale";
import type { Contact, Item } from "@/lib/types";

// The New purchase form, checked with the same limits as POST /api/purchases in docs/API.md.
// Lines and discounts follow New bill; a purchase adds stock, so there is no stock check.

export type PurchaseFormValues = {
  date: string;
  supplier: Contact | null;
  supplierInvoiceNo: string;
  lines: BillLineValues[];
  discounts: [string, string];
  /** Rupees as typed. Saved for records only: not part of the GST or the total. */
  shippingCost: string;
  transportType: string;
  grRrNo: string;
  transport: string;
  vehicleNo: string;
  station: string;
};

export function shippingCostProblem(text: string): string | null {
  if (!text.trim()) return null;
  return parseRupees(text) === null ? "Amount like 500 or 500.50" : null;
}

const line = z.object({
  key: z.string(),
  item: z.custom<Item>(),
  qty: fieldCheck(qtyProblem),
  rate: fieldCheck(rateProblem),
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
    lines: z.array(line).min(1, "Add at least one item").max(MAX_LINES, `A bill can have at most ${MAX_LINES} items`),
    discounts: z.tuple([fieldCheck(discountProblem), fieldCheck(discountProblem)]),
    shippingCost: fieldCheck(shippingCostProblem),
    transportType: z.string().trim().max(50, "At most 50 characters"),
    grRrNo: z.string().trim().max(50, "At most 50 characters"),
    transport: z.string().trim().max(100, "At most 100 characters"),
    vehicleNo: z.string().trim().max(20, "At most 20 characters"),
    station: z.string().trim().max(100, "At most 100 characters"),
  })
  .superRefine((bill, ctx) => {
    if (!bill.discounts[0].trim() && bill.discounts[1].trim()) {
      ctx.addIssue({ code: "custom", path: ["discounts", 0], message: "Fill discount 1 first" });
    }
  });

/** Call only with values that passed purchaseSchema. */
export function toCreatePurchaseBody(values: PurchaseFormValues): CreatePurchaseBody {
  const text = (value: string) => value.trim() || undefined;
  return {
    date: values.date,
    supplierContactId: values.supplier!.id,
    supplierInvoiceNo: values.supplierInvoiceNo.trim().toUpperCase(),
    lines: values.lines.map((l) => ({ itemId: l.item.id, qty: parseQty(l.qty)!, rate: parseRupees(l.rate)! })),
    discounts: values.discounts.filter((d) => d.trim()).map((d) => parsePercent(d)!),
    shippingCost: values.shippingCost.trim() ? parseRupees(values.shippingCost)! : 0,
    transportType: text(values.transportType),
    grRrNo: text(values.grRrNo),
    transport: text(values.transport),
    vehicleNo: text(values.vehicleNo)?.toUpperCase(),
    station: text(values.station),
  };
}

/** The API's field path (like "lines.0.qty") as a form field. */
export function purchaseFieldFor(apiField: string): string | undefined {
  if (apiField === "supplierContactId") return "supplier";
  if (/^lines\.\d+\.(qty|rate)$/.test(apiField)) return apiField;
  if (/^lines\.\d+\.itemId$/.test(apiField)) return apiField.replace(/itemId$/, "qty");
  if (apiField === "lines") return "lines";
  if (/^discounts\.[01]$/.test(apiField)) return apiField;
  if (apiField === "discounts") return "discounts.0";
  const same = ["date", "supplierInvoiceNo", "shippingCost", "transportType", "grRrNo", "transport", "vehicleNo", "station"];
  return same.includes(apiField) ? apiField : undefined;
}
