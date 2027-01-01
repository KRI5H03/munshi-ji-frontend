"use client";

// Pieces shared by New bill and New purchase: party and item pickers, the item lines,
// Enter-to-next-field and Ctrl+S. Both forms keep their lines as BillLineValues.

import { useEffect } from "react";
import { Trash2 } from "lucide-react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { Card, Field, btnOutline } from "@/components/ui/kit";
import { SearchSelect } from "@/components/ui/search-select";
import { useTrackStock } from "@/hooks/use-track-stock";
import { listItems } from "@/lib/api/items";
import { parseQty, parseRupees } from "@/lib/bill/parse";
import { itemMeta, itemText } from "@/lib/item";
import { formatBp, formatDate, formatPaise } from "@/lib/money";
import { keys } from "@/lib/query";
import type { BillLineValues } from "@/lib/schemas/sale";
import { stateName } from "@/lib/states";
import { stockLevel } from "@/lib/stock";
import type { Business, Contact, Item } from "@/lib/types";
import { cn } from "@/lib/utils";

export const ADD_ITEM_ID = "add-item-search";
const LINE_COLS = "@xl:gap-2 @xl:grid-cols-[1.25rem_minmax(0,1fr)_4.5rem_6.5rem_7rem_2.25rem] @3xl:grid-cols-[1.5rem_minmax(0,1fr)_6rem_8rem_8rem_2.25rem]";

export function ContactOption({ contact }: { contact: Contact }) {
  return (
    <span className="block">
      <span className="block text-lg font-bold">{contact.name}</span>
      <span className="num block text-muted-foreground">
        {contact.city}, {contact.gstin ? `GSTIN ${contact.gstin}` : "no GSTIN"}
      </span>
    </span>
  );
}

export function ItemOption({ item }: { item: Item }) {
  const trackStock = useTrackStock();
  const level = stockLevel(item.stockQty);
  const out = level === "out";
  const low = level === "low";
  return (
    <span className="flex items-start justify-between gap-4">
      <span className="min-w-0">
        <span className="block text-lg font-bold">{item.description}</span>
        <span className="num block text-muted-foreground">
          {itemMeta(item, false)}
        </span>
      </span>
      {trackStock && (
        <span
          className={cn(
            "num shrink-0 text-right whitespace-nowrap",
            out ? "font-semibold text-destructive" : low ? "font-semibold text-amber-800" : "text-muted-foreground",
          )}
        >
          {out ? "Out of stock" : `${item.stockQty} ${item.unit.toLowerCase()} in stock`}
        </span>
      )}
    </span>
  );
}

/** The chosen party, with a button to choose again. */
export function ChosenParty({
  contact,
  firm,
  onChange,
  changeLabel,
  showTaxNote,
}: {
  contact: Contact;
  firm: Business | undefined;
  onChange: () => void;
  changeLabel: string;
  showTaxNote?: boolean;
}) {
  const sameState = firm ? contact.stateCode === firm.stateCode : undefined;
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
      <div className="min-w-0">
        <p className="text-lg font-bold">{contact.name}</p>
        <p className="num text-muted-foreground">
          {contact.city}, {stateName(contact.stateCode)}, {contact.gstin ? `GSTIN ${contact.gstin}` : "no GSTIN"}
        </p>
        {showTaxNote && sameState !== undefined && (
          <p className="mt-1 font-medium">
            {sameState
              ? `Same state as your firm, so CGST and SGST.`
              : `Other state (${stateName(contact.stateCode)}), so IGST.`}
          </p>
        )}
      </div>
      <button type="button" onClick={onChange} className={cn(btnOutline, "h-11")}>
        {changeLabel}
      </button>
    </div>
  );
}

/** "ram  traders" typed for RAM TRADERS is the same name. */
export function sameText(a: string, b: string) {
  const plain = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  return plain(a) === plain(b);
}

export function newLineKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

/**
 * Enter moves to the next field instead of submitting, like Busy and Tally. After the last field it
 * goes to the save button, or with `stopAtButton` stays where it is, so that Enter alone never saves.
 */
export function moveToNextField(event: React.KeyboardEvent<HTMLFormElement>, { stopAtButton = false } = {}) {
  if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing) return;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const target = event.target;
  const typing = target instanceof HTMLInputElement && !["checkbox", "submit", "button"].includes(target.type);
  if (!typing && !(target instanceof HTMLSelectElement)) return;
  event.preventDefault();
  const fields = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      `input:not([type=hidden]):not([disabled]):not([readonly]), select:not([disabled])${stopAtButton ? "" : ", button[type=submit]"}`,
    ),
  ].filter((el) => el.checkVisibility());
  fields[fields.indexOf(target) + 1]?.focus();
}

/** The key itself, also on a Hindi keyboard, where Ctrl+S arrives as another letter. */
const latinKey = (e: KeyboardEvent) => (/^[a-z]$/i.test(e.key) ? e.key : e.code.replace(/^Key/, "")).toLowerCase();

/**
 * Ctrl+S (Cmd+S on a Mac) presses the form's save button. With `print`, Ctrl+P presses "Save and print",
 * and the browser's own print of the page never opens. While a popup is open, Ctrl+S saves the popup.
 */
export function useSaveShortcut(formRef: React.RefObject<HTMLFormElement | null>, { print = false } = {}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = latinKey(event);
      if (key !== "s" && !(print && key === "p")) return;
      event.preventDefault();
      if (event.repeat) return; // a key held down is one press
      const dialog = document.querySelector("dialog[open]");
      if (dialog) {
        if (key === "s") dialog.querySelector("form")?.requestSubmit();
        return;
      }
      const form = formRef.current;
      const button = form?.querySelector<HTMLButtonElement>(`button[type=submit][value=${key === "p" ? "print" : "save"}]`);
      if (button && !button.disabled) form?.requestSubmit(button);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formRef, print]);
}

/** The items card: one row per line (pieces, rate, amount, GST rate) and an item search to add another. */
export function ItemLines({
  firmId,
  fields,
  lines,
  maxLines,
  registerLine,
  lineErrors,
  lineGst,
  onRemove,
  onAdd,
  onAddNew,
  searchKey,
  addError,
  canPickOutOfStock,
  removeLabel,
}: {
  firmId: string;
  /** useFieldArray's fields: a stable id and the item picked. */
  fields: { id: string; item: Item }[];
  /** The lines as typed, same order as `fields`. */
  lines: BillLineValues[];
  maxLines: number;
  registerLine: (index: number, field: "qty" | "rate") => UseFormRegisterReturn;
  lineErrors: (index: number) => { qty?: string; rate?: string };
  lineGst: (index: number) => number | undefined;
  onRemove: (index: number) => void;
  onAdd: (item: Item) => void;
  /** "Add <typed name>" was chosen: no item has this name. */
  onAddNew: (name: string) => void;
  /** Change it to empty the search box. */
  searchKey: number;
  addError?: string;
  /** A purchase brings stock in, so an item with none left can still be picked. */
  canPickOutOfStock: boolean;
  removeLabel: (item: Item) => string;
}) {
  const trackStock = useTrackStock();
  return (
    <Card className="@container p-0 sm:p-0">
      <h2 className="sr-only">Items</h2>
      {fields.length > 0 && (
        <div
          aria-hidden
          className={cn(
            "hidden gap-3 border-b border-border bg-muted/60 px-4 py-1 font-semibold text-muted-foreground @xl:grid",
            LINE_COLS,
          )}
        >
          <span>#</span>
          <span>Item</span>
          <span className="text-right">Pieces</span>
          <span className="text-right">Rate (₹)</span>
          <span className="text-right">Amount (₹)</span>
          <span />
        </div>
      )}

      <ol>
        {fields.map((field, index) => {
          const line: Partial<BillLineValues> = lines[index] ?? {};
          const qty = parseQty(line.qty ?? "");
          const rate = parseRupees(line.rate ?? "");
          const amount = qty !== null && rate !== null ? qty * rate : null;
          const { qty: qtyError, rate: rateError } = lineErrors(index);
          const gst = lineGst(index);
          return (
            <li
              key={field.id}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3rem] items-start gap-3 border-b border-border px-4 py-4 @xl:px-4 @xl:py-1",
                LINE_COLS,
              )}
            >
              <span className="num hidden pt-1.5 text-muted-foreground @xl:block">{index + 1}</span>
              <div className="col-span-3 min-w-0 @xl:col-span-1 @xl:pt-0.5">
                <p className="text-lg font-bold @xl:text-base/5">{field.item.description}</p>
                <p className="num text-muted-foreground @xl:truncate @xl:text-sm" title={itemMeta(field.item, trackStock)}>
                  {itemMeta(field.item, trackStock)}
                </p>
              </div>
              <Field
                label="Pieces"
                aria-label={`Pieces, line ${index + 1}`}
                className="[&>label]:text-muted-foreground @xl:[&>label]:sr-only"
                inputMode="numeric"
                autoComplete="off"
                inputClassName="num text-right @xl:h-9 @xl:px-2"
                error={qtyError}
                {...registerLine(index, "qty")}
              />
              <Field
                label="Rate (₹)"
                aria-label={`Rate in rupees, line ${index + 1}`}
                className="[&>label]:text-muted-foreground @xl:[&>label]:sr-only"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                inputClassName="num text-right @xl:h-9 @xl:px-2"
                error={rateError}
                hint={line.lastRateOn && `Last rate, ${formatDate(line.lastRateOn)}`}
                hintClassName="mt-1 text-right text-xs/4"
                // Typing replaces the rate that was filled in.
                onFocus={(event) => event.currentTarget.select()}
                {...registerLine(index, "rate")}
              />
              <div className="order-last col-span-3 text-right @xl:order-none @xl:col-span-1 @xl:pt-0.5">
                <p className="num text-lg font-bold @xl:text-base/5">
                  <span className="font-normal text-muted-foreground @xl:hidden">Amount </span>
                  {amount === null ? "—" : formatPaise(amount)}
                </p>
                {gst !== undefined && <p className="num text-muted-foreground @xl:text-sm">GST {formatBp(gst)}</p>}
              </div>
              <button
                type="button"
                tabIndex={-1}
                onClick={() => onRemove(index)}
                aria-label={removeLabel(field.item)}
                className="flex size-12 items-center justify-center self-end rounded-lg text-destructive hover:bg-destructive/5 @xl:size-9 @xl:self-start"
              >
                <Trash2 className="size-5" aria-hidden />
              </button>
            </li>
          );
        })}
      </ol>

      <div className="p-4">
        {fields.length < maxLines ? (
          <SearchSelect<Item>
            key={searchKey}
            label={fields.length ? "Add another item" : "Add item"}
            placeholder="Search item by name or design no."
            enabled
            queryKey={(s) => keys.itemsSearch(firmId, s)}
            fetch={listItems}
            getKey={(i) => i.id}
            getText={(i) => itemText(i, trackStock)}
            isDisabled={canPickOutOfStock || !trackStock ? undefined : (i) => i.stockQty <= 0}
            renderOption={(i) => <ItemOption item={i} />}
            onSelect={onAdd}
            emptyText={(s) => (s ? `No item matches “${s}”` : "No items yet. Type a name to add one.")}
            add={{
              isSame: (i, text) => sameText(i.description, text) || sameText(i.designNo ?? "", text),
              onAdd: onAddNew,
            }}
            error={addError}
            inputClassName="border-dashed"
            id={ADD_ITEM_ID}
          />
        ) : (
          <p className="text-muted-foreground">A bill can have at most {maxLines} items.</p>
        )}
      </div>
    </Card>
  );
}
