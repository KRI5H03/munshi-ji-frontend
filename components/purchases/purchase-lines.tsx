"use client";

// The lines of New purchase. Each line is an item from the list (whole pieces, stock goes up)
// or raw material (description, HSN, qty to 3 decimals, unit; no stock). Both carry the GST %
// printed on the supplier's bill.

import { Package, Plus, Scissors, Trash2 } from "lucide-react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { ItemOption } from "@/components/bills/new-bill/parts";
import { Card, Field, SelectField, btnOutline } from "@/components/ui/kit";
import { SearchSelect } from "@/components/ui/search-select";
import { PURCHASE_GST_RATES_BP } from "@/lib/api/purchases";
import { useTrackStock } from "@/hooks/use-track-stock";
import { listItems } from "@/lib/api/items";
import { purchaseLineGross } from "@/lib/bill/calc";
import { parseRupees } from "@/lib/bill/parse";
import { itemMeta, itemText } from "@/lib/item";
import { formatBp, formatPaise } from "@/lib/money";
import { keys } from "@/lib/query";
import {
  UNIT_SUGGESTIONS,
  lineQtyMilli,
  type PurchaseFormValues,
  type PurchaseLineKind,
  type PurchaseLineValues,
} from "@/lib/schemas/purchase";
import type { Item } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ADD_PURCHASE_ITEM_ID = "add-purchase-item";
const UNITS_LIST_ID = "purchase-unit-suggestions";

const KINDS: { kind: PurchaseLineKind; label: string; icon: typeof Package }[] = [
  { kind: "item", label: "Item from list", icon: Package },
  { kind: "free", label: "Raw material", icon: Scissors },
];

/** Two buttons that switch a line between an item and raw material. */
function KindToggle({
  index,
  kind,
  onChange,
}: {
  index: number;
  kind: PurchaseLineKind;
  onChange: (kind: PurchaseLineKind) => void;
}) {
  return (
    <div role="radiogroup" aria-label={`Line ${index + 1} is`} className="inline-flex rounded-lg border border-input bg-muted/40 p-1">
      {KINDS.map(({ kind: k, label, icon: Icon }) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={kind === k}
          tabIndex={-1}
          onClick={() => kind !== k && onChange(k)}
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-md px-3 @xl:h-7 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            kind === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * The GST % from the supplier's bill. An item line may follow the garment rule instead.
 * Always the same controlled select, showing the form's value: locking only disables it and
 * shows 0%, so the line's own choice is still there when the lock lifts.
 */
function GstSelect({
  index,
  line,
  ruleRate,
  locked,
  error,
  onChange,
}: {
  index: number;
  line: PurchaseLineValues;
  ruleRate: number | undefined;
  locked: boolean;
  error?: string;
  onChange: (value: string) => void;
}) {
  const blank =
    line.kind === "item" ? (ruleRate === undefined ? "As per rule" : `As per rule (${formatBp(ruleRate)})`) : "Choose";
  return (
    <SelectField
      label="GST %"
      aria-label={`GST, line ${index + 1}`}
      name={`lines.${index}.gst`}
      disabled={locked}
      value={locked ? "0" : line.gst}
      onChange={(event) => onChange(event.target.value)}
      hint={locked ? "Supplier has no GSTIN" : undefined}
      error={locked ? undefined : error}
    >
      <option value="">{blank}</option>
      {PURCHASE_GST_RATES_BP.map((bp) => (
        <option key={bp} value={String(bp)}>
          {formatBp(bp)}
        </option>
      ))}
    </SelectField>
  );
}

export function PurchaseLines({
  firmId,
  fields,
  lines,
  maxLines,
  locked,
  register,
  errors,
  ruleRate,
  onGstChange,
  onKindChange,
  onPickItem,
  onRemove,
  onAddItem,
  onAddRawMaterial,
}: {
  firmId: string;
  /** useFieldArray's fields, for a stable id per line. */
  fields: { id: string }[];
  /** The lines as typed, same order as `fields`. */
  lines: PurchaseLineValues[];
  maxLines: number;
  /** Supplier chosen and without GSTIN: every line shows 0%, disabled. */
  locked: boolean;
  register: UseFormRegister<PurchaseFormValues>;
  errors: FieldErrors<PurchaseFormValues>;
  /** The garment-rule rate of each counted item line, for "As per rule (5%)". */
  ruleRate: Map<number, number | undefined>;
  onGstChange: (index: number, value: string) => void;
  onKindChange: (index: number, kind: PurchaseLineKind) => void;
  onPickItem: (index: number, item: Item | null) => void;
  onRemove: (index: number) => void;
  onAddItem: (item: Item) => void;
  onAddRawMaterial: () => void;
}) {
  const trackStock = useTrackStock();
  const addError = errors.lines?.message ?? errors.lines?.root?.message;
  return (
    <Card className="@container p-0 sm:p-0">
      <h2 className="sr-only">Lines</h2>
      <datalist id={UNITS_LIST_ID}>
        {UNIT_SUGGESTIONS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>

      <ol>
        {fields.map((field, index) => {
          const line = lines[index];
          if (!line) return null;
          const lineErrors = errors.lines?.[index];
          const qtyMilli = lineQtyMilli(line);
          const rate = parseRupees(line.rate);
          const amount = qtyMilli !== null && rate !== null ? purchaseLineGross(qtyMilli, rate) : null;
          const isItem = line.kind === "item";
          return (
            <li key={field.id} className="grid gap-4 border-b border-border px-4 py-5 @xl:gap-2 @xl:py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="num text-lg font-bold text-muted-foreground">{index + 1}</span>
                  <KindToggle index={index} kind={line.kind} onChange={(k) => onKindChange(index, k)} />
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => onRemove(index)}
                  aria-label={`Remove line ${index + 1}`}
                  className="flex size-12 items-center justify-center rounded-lg text-destructive @xl:size-9 hover:bg-destructive/5"
                >
                  <Trash2 className="size-5" aria-hidden />
                </button>
              </div>

              {isItem ? (
                line.item ? (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-bold">{line.item.description}</p>
                      <p className="num text-muted-foreground">
                        {itemMeta(line.item, trackStock)}
                      </p>
                    </div>
                    <button type="button" tabIndex={-1} onClick={() => onPickItem(index, null)} className={cn(btnOutline, "h-10")}>
                      Change item
                    </button>
                  </div>
                ) : (
                  <SearchSelect<Item>
                    label="Item"
                    placeholder="Search item by name or design no."
                    enabled
                    autoFocus
                    queryKey={(s) => keys.itemsSearch(firmId, s)}
                    fetch={listItems}
                    getKey={(i) => i.id}
                    getText={(i) => itemText(i, trackStock)}
                    renderOption={(i) => <ItemOption item={i} />}
                    onSelect={(i) => onPickItem(index, i)}
                    emptyText={(s) => (s ? `No item matches “${s}”` : "No items yet. Add one under Items.")}
                    error={lineErrors?.item?.message}
                  />
                )
              ) : (
                <div className="grid gap-4 @xl:grid-cols-[minmax(0,1fr)_9rem]">
                  <Field
                    label="Description"
                    aria-label={`Description, line ${index + 1}`}
                    autoComplete="off"
                    placeholder="e.g. Cotton fabric 58 inch"
                    maxLength={200}
                    error={lineErrors?.description?.message}
                    {...register(`lines.${index}.description`)}
                  />
                  <Field
                    label="HSN"
                    aria-label={`HSN code, line ${index + 1}`}
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={8}
                    inputClassName="num"
                    error={lineErrors?.hsnCode?.message}
                    {...register(`lines.${index}.hsnCode`)}
                  />
                </div>
              )}

              <div
                className={cn(
                  "grid grid-cols-2 items-start gap-4",
                  isItem ? "@xl:grid-cols-[8rem_9rem_13rem_minmax(0,1fr)]" : "@xl:grid-cols-[8rem_7rem_9rem_13rem_minmax(0,1fr)]",
                )}
              >
                <Field
                  label={isItem ? "Pieces" : "Qty"}
                  aria-label={`${isItem ? "Pieces" : "Qty"}, line ${index + 1}`}
                  inputMode={isItem ? "numeric" : "decimal"}
                  autoComplete="off"
                  placeholder={isItem ? undefined : "e.g. 45.5"}
                  inputClassName="num text-right"
                  error={lineErrors?.qty?.message}
                  {...register(`lines.${index}.qty`)}
                />
                {!isItem && (
                  <Field
                    label="Unit"
                    aria-label={`Unit, line ${index + 1}`}
                    autoComplete="off"
                    autoCapitalize="characters"
                    list={UNITS_LIST_ID}
                    placeholder="MTR"
                    maxLength={10}
                    inputClassName="uppercase"
                    error={lineErrors?.unit?.message}
                    {...register(`lines.${index}.unit`)}
                  />
                )}
                <Field
                  label={isItem ? "Rate (₹)" : "Rate per unit (₹)"}
                  aria-label={`Rate in rupees, line ${index + 1}`}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  inputClassName="num text-right"
                  error={lineErrors?.rate?.message}
                  {...register(`lines.${index}.rate`)}
                />
                <GstSelect
                  index={index}
                  line={line}
                  ruleRate={isItem ? ruleRate.get(index) : undefined}
                  locked={locked}
                  error={lineErrors?.gst?.message}
                  onChange={(value) => onGstChange(index, value)}
                />
                <div className="col-span-2 text-right @xl:col-span-1 @xl:pt-9">
                  <p className="num text-lg font-bold">
                    <span className="font-normal text-muted-foreground">Amount </span>
                    {amount === null ? "—" : formatPaise(amount)}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-3 p-4 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:items-end @xl:px-6">
        {fields.length < maxLines ? (
          <>
            <SearchSelect<Item>
              label={fields.length ? "Add another item" : "Add item"}
              placeholder="Search item by name or design no."
              enabled
              queryKey={(s) => keys.itemsSearch(firmId, s)}
              fetch={listItems}
              getKey={(i) => i.id}
              getText={(i) => itemText(i, trackStock)}
              renderOption={(i) => <ItemOption item={i} />}
              onSelect={onAddItem}
              emptyText={(s) => (s ? `No item matches “${s}”` : "No items yet. Add one under Items.")}
              error={addError}
              inputClassName="border-dashed"
              id={ADD_PURCHASE_ITEM_ID}
            />
            <button type="button" onClick={onAddRawMaterial} className={btnOutline}>
              <Plus className="size-5" aria-hidden />
              Add raw material
            </button>
          </>
        ) : (
          <p className="text-muted-foreground">A bill can have at most {maxLines} lines.</p>
        )}
      </div>
    </Card>
  );
}
