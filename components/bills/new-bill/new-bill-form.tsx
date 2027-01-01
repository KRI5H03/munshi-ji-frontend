"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useFieldArray, useForm, useWatch, type Path } from "react-hook-form";
import { toast } from "sonner";
import {
  ADD_ITEM_ID,
  ChosenParty,
  ContactOption,
  ItemLines,
  moveToNextField,
  newLineKey,
  sameText,
  useSaveShortcut,
} from "@/components/bills/new-bill/parts";
import { TotalsPanel } from "@/components/bills/new-bill/totals-panel";
import { CustomerForm } from "@/components/customers/customer-form";
import { ItemForm } from "@/components/items/item-form";
import { useUnsavedChanges } from "@/components/shell/navigation-guard";
import { FormDialog, POPUP_SAVE_KEY } from "@/components/ui/form-dialog";
import { Card, Field } from "@/components/ui/kit";
import { SearchSelect } from "@/components/ui/search-select";
import { useTrackStock } from "@/hooks/use-track-stock";
import { getProfile } from "@/lib/api/business";
import { errorMessage, isApiError } from "@/lib/api/client";
import { canBeBilled, listContacts, listCustomers } from "@/lib/api/contacts";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { createSale, lastRates, type CreateSaleBody, type LastRate } from "@/lib/api/sales";
import { livePreview } from "@/lib/bill/live-preview";
import { paiseToInput } from "@/lib/bill/parse";
import { formatRupees } from "@/lib/money";
import { keys } from "@/lib/query";
import {
  MAX_LINES,
  billFieldFor,
  billSchemaFor,
  discountProblem,
  stockProblems,
  toCreateSaleBody,
  type BillFormValues,
} from "@/lib/schemas/sale";
import type { Contact, Invoice, Item } from "@/lib/types";
import { newUuid } from "@/lib/uuid";

/** After React has drawn the change (and closed a popup). */
const focusLater = (id: string) => window.setTimeout(() => document.getElementById(id)?.focus(), 0);

/** A popup over the bill with an existing form in it. Esc closes only the popup; while it saves it stays open. */
function AddDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const busy = useIsMutating({ mutationKey: POPUP_SAVE_KEY }) > 0;
  return (
    <FormDialog open wide title={title} busy={busy} onClose={onClose}>
      {children}
    </FormDialog>
  );
}

export const CUSTOMER_SEARCH_ID = "customer-search";

export function NewBillForm({
  firmId,
  startDate,
  afterSave,
  onDirty,
  onSaved,
}: {
  firmId: string;
  startDate: string;
  /** This blank bill follows one saved just now. */
  afterSave: boolean;
  /** Told when something is typed (true), and when it is thrown away (false). */
  onDirty: (dirty: boolean) => void;
  /** The bill is saved: the parent puts a blank form here. */
  onSaved: (invoice: Invoice, print: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const shippingRef = useRef<HTMLDetailsElement>(null);
  const [popup, setPopup] = useState<{ add: "customer" | "item"; name: string } | null>(null);
  // Goes up with each item made here: a fresh search box, without the name typed for it.
  const [newItems, setNewItems] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  // Set at once, before any redraw: a second key press in the same moment finds it taken.
  const saving = useRef(false);
  // The server saves one bill per key, so a save sent again after a lost reply is not a second bill.
  const [saveKey] = useState(newUuid);
  const isMac = useMemo(() => /Mac|iPhone|iPad/.test(navigator.userAgent), []);

  const profile = useQuery({
    queryKey: keys.profile(firmId),
    queryFn: ({ signal }) => getProfile(signal),
    staleTime: 5 * 60_000,
  });

  const trackStock = useTrackStock();
  const form = useForm<BillFormValues>({
    resolver: zodResolver(billSchemaFor(trackStock)),
    defaultValues: {
      date: startDate,
      billedTo: null,
      shippedTo: null,
      lines: [],
      discounts: ["", ""],
      grRrNo: "",
      transport: "",
      vehicleNo: "",
      station: "",
    },
  });
  const { control, register, setValue, setError, clearErrors, formState } = form;
  const { errors, isDirty } = formState;
  const lines = useFieldArray({ control, name: "lines" });
  const values = useWatch({ control }) as BillFormValues;

  useUnsavedChanges(isDirty, () => onDirty(false));
  useEffect(() => {
    onDirty(isDirty);
  }, [isDirty, onDirty]);

  // Each time the page is shown with no customer yet, start in the customer search.
  // (Effects run again when Next.js shows a hidden page; autoFocus does not.)
  useEffect(() => {
    if (!form.getValues("billedTo")) customerSearchRef.current?.focus();
  }, [form]);

  // A mistake in a folded-away shipping field must be visible.
  const shippingError = Boolean(
    errors.shippedTo || errors.transport || errors.grRrNo || errors.vehicleNo || errors.station,
  );
  useEffect(() => {
    if (shippingError && shippingRef.current) shippingRef.current.open = true;
  }, [shippingError]);

  // Ctrl+S saves the bill, Ctrl+P saves and prints it (Cmd on a Mac).
  useSaveShortcut(formRef, { print: true });

  const save = useMutation({
    mutationFn: ({ body }: { body: CreateSaleBody; print: boolean }) => createSale(body),
    onSuccess: (invoice, { print }) => {
      // The list and today's totals change, and so does the stock of every item sold.
      void queryClient.invalidateQueries({ queryKey: keys.sales(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.accounts(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.contacts(firmId) });
      toast.success(`Bill ${invoice.invoiceNo} saved, ${formatRupees(invoice.grandTotal)}`);
      onSaved(invoice, print);
    },
    onError: (error) => {
      saving.current = false;
      const placed = applyFieldErrors(error, setError, (field) => billFieldFor(field) as Path<BillFormValues>);
      if (placed) return;
      if (isApiError(error) && error.code === "INSUFFICIENT_STOCK") {
        // Stock changed since the item was picked (another bill was saved meanwhile).
        void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
      }
      const message =
        isApiError(error) && error.code === "VALIDATION_FAILED"
          ? "Some details are not right. Check the fields marked in red."
          : errorMessage(error);
      setServerError(message);
      toast.error(message);
    },
  });

  // ---- Live preview, integer maths only ----
  const interState = Boolean(values.billedTo && profile.data && values.billedTo.stateCode !== profile.data.stateCode);
  const { preview, completeLines, lineRate, dateHasNoRule } = livePreview(values, interState);
  const liveStock = new Map((trackStock ? stockProblems(values.lines) : []).map((p) => [p.index, p.message]));

  /** The other customer's rates go at once, so a quick save cannot use them. Typed rates stay. */
  function clearFilledRates() {
    form.getValues("lines").forEach((line, index) => {
      if (line.rateTyped || !line.lastRateOn) return;
      setValue(`lines.${index}.rate`, "");
      setValue(`lines.${index}.lastRateOn`, undefined);
    });
  }

  /** Fills each rate the user has not typed with what this customer last paid. Never bought: it stays empty. */
  async function fillLastRates() {
    const customerId = form.getValues("billedTo")?.id;
    const open = form.getValues("lines").filter((line) => !line.rateTyped && !line.lastRateOn);
    if (!customerId || open.length === 0) return;
    let rates: LastRate[];
    try {
      rates = await lastRates(customerId, open.map((line) => line.item.id));
    } catch {
      toast.error("The last rate could not be loaded. Please type the rate.");
      return;
    }
    // While waiting, the customer may have changed, a line may be gone, or a rate typed.
    if (form.getValues("billedTo")?.id !== customerId) return;
    form.getValues("lines").forEach((line, index) => {
      const last = rates.find((r) => r.itemId === line.item.id);
      if (!last || line.rateTyped || line.lastRateOn) return;
      setValue(`lines.${index}.rate`, paiseToInput(last.rate), { shouldDirty: true });
      setValue(`lines.${index}.lastRateOn`, last.date);
      clearErrors(`lines.${index}.rate`);
      const box = document.activeElement;
      if (box instanceof HTMLInputElement && box.name === `lines.${index}.rate`) box.select();
    });
  }

  function chooseCustomer(contact: Contact) {
    setValue("billedTo", contact, { shouldDirty: true });
    clearErrors("billedTo");
    clearFilledRates();
    void fillLastRates();
    // Pieces and rate come next.
    focusLater(ADD_ITEM_ID);
  }

  function addItem(item: Item) {
    if (lines.fields.length >= MAX_LINES) return;
    clearErrors("lines");
    lines.append({ key: newLineKey(), item, qty: "", rate: "" }, { focusName: `lines.${lines.fields.length}.qty` });
    void fillLastRates();
  }

  const firm = profile.data;

  function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const print = (event.nativeEvent.submitter as HTMLButtonElement | null)?.value === "print";
    // One press too many after a save: nothing is typed yet, so there is nothing to complain about.
    if (afterSave && !isDirty) {
      customerSearchRef.current?.focus();
      return;
    }
    void form.handleSubmit(
      (v) => {
        if (saving.current) return;
        saving.current = true;
        setServerError(null);
        save.mutate({ body: { ...toCreateSaleBody(v), saveKey }, print });
      },
      () => setServerError(null),
    )(event);
  }

  return (
    <>
      <form
        ref={formRef}
        noValidate
        onKeyDown={(event) => moveToNextField(event, { stopAtButton: true })}
        onSubmit={submit}
        className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <div className="grid min-w-0 gap-6">
          <Card className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
            <div className="min-w-0">
              {values.billedTo ? (
                <>
                  <p className="mb-2 font-medium">Customer</p>
                  <ChosenParty
                    contact={values.billedTo}
                    firm={firm}
                    showTaxNote
                    changeLabel="Change"
                    onChange={() => {
                      setValue("billedTo", null, { shouldDirty: true });
                    clearFilledRates();
                      window.setTimeout(() => customerSearchRef.current?.focus(), 0);
                    }}
                  />
                </>
              ) : (
                <SearchSelect<Contact>
                  id={CUSTOMER_SEARCH_ID}
                  label="Customer"
                  placeholder="Search customer name or city"
                  inputRef={customerSearchRef}
                  enabled
                  queryKey={(s) => keys.customersSearch(firmId, s)}
                  fetch={listCustomers}
                  filter={canBeBilled}
                  getKey={(c) => c.id}
                  getText={(c) => `${c.name}, ${c.city}`}
                  renderOption={(c) => <ContactOption contact={c} />}
                  onSelect={chooseCustomer}
                  emptyText={(s) => (s ? `No customer matches “${s}”` : "No customers yet. Type a name to add one.")}
                  add={{
                    isSame: (c, text) => sameText(c.name, text),
                    onAdd: (name) => setPopup({ add: "customer", name }),
                  }}
                  error={errors.billedTo?.message}
                />
              )}
            </div>
            <Field label="Bill date" type="date" error={errors.date?.message} {...register("date")} />
          </Card>

          <ItemLines
            firmId={firmId}
            fields={lines.fields}
            lines={values.lines}
            maxLines={MAX_LINES}
            registerLine={(index, field) =>
            register(`lines.${index}.${field}`, {
              onChange: () => {
                if (field !== "rate") return;
                setValue(`lines.${index}.rateTyped`, true);
                setValue(`lines.${index}.lastRateOn`, undefined);
              },
            })
          }
            lineErrors={(index) => ({
              qty: errors.lines?.[index]?.qty?.message ?? liveStock.get(index),
              rate: errors.lines?.[index]?.rate?.message,
            })}
            lineGst={(index) => lineRate.get(index)}
            onRemove={(index) => lines.remove(index)}
            onAdd={addItem}
            onAddNew={(name) => setPopup({ add: "item", name })}
            searchKey={newItems}
            addError={errors.lines?.message ?? errors.lines?.root?.message}
            canPickOutOfStock={false}
            removeLabel={(item) => `Remove ${item.description} from the bill`}
          />

          <Card>
            <h2 className="text-xl font-bold">Discount</h2>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <Field
                label="Discount 1 (%)"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 10"
                inputClassName="num"
                error={errors.discounts?.[0]?.message ?? discountProblem(values.discounts[0]) ?? undefined}
                {...register("discounts.0")}
              />
              <Field
                label="Discount 2 (%)"
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 4.762"
                inputClassName="num"
                hint="Optional. Taken off after discount 1."
                error={errors.discounts?.[1]?.message ?? discountProblem(values.discounts[1]) ?? undefined}
                {...register("discounts.1")}
              />
            </div>
          </Card>

          <Card className="p-0 sm:p-0">
            <details ref={shippingRef}>
              <summary className="flex min-h-14 cursor-pointer items-center px-5 text-lg font-semibold sm:px-6">
                Shipping and transport (optional)
              </summary>
              <div className="grid gap-5 border-t border-border p-5 sm:grid-cols-2 sm:p-6">
                <div className="sm:col-span-2">
                  {values.shippedTo ? (
                    <>
                      <p className="mb-2 font-medium">Ship to</p>
                      <ChosenParty
                        contact={values.shippedTo}
                        firm={firm}
                        changeLabel="Remove"
                        onChange={() => setValue("shippedTo", null, { shouldDirty: true })}
                      />
                    </>
                  ) : (
                    <SearchSelect<Contact>
                      label="Ship to"
                      placeholder="Search party name or city"
                      hint="Leave empty when goods go to the customer."
                      enabled
                      queryKey={(s) => keys.contactsSearch(firmId, s)}
                      fetch={listContacts}
                      getKey={(c) => c.id}
                      getText={(c) => `${c.name}, ${c.city}`}
                      renderOption={(c) => <ContactOption contact={c} />}
                      onSelect={(c) => setValue("shippedTo", c, { shouldDirty: true })}
                      emptyText={(s) => (s ? `No party matches “${s}”` : "No parties yet.")}
                      error={errors.shippedTo?.message}
                    />
                  )}
                </div>
                <Field label="Transport" autoComplete="off" error={errors.transport?.message} {...register("transport")} />
                <Field label="GR/RR no." autoComplete="off" error={errors.grRrNo?.message} {...register("grRrNo")} />
                <Field
                  label="Vehicle no."
                  autoComplete="off"
                  inputClassName="uppercase"
                  error={errors.vehicleNo?.message}
                  {...register("vehicleNo")}
                />
                <Field label="Station" autoComplete="off" error={errors.station?.message} {...register("station")} />
              </div>
            </details>
          </Card>
        </div>

        <TotalsPanel
          preview={preview}
          interState={interState}
          hasLines={lines.fields.length > 0}
          dateHasNoRule={dateHasNoRule}
          incompleteLines={lines.fields.length - completeLines}
          saving={save.isPending}
          shortcut={isMac ? "⌘S" : "Ctrl+S"}
          printShortcut={isMac ? "⌘P" : "Ctrl+P"}
          error={
            serverError && (
              <p
                role="alert"
                className="mt-4 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 font-medium text-destructive"
              >
                <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                {serverError}
              </p>
            )
          }
        />
      </form>
      {/* Outside the bill's <form>: keys pressed in the popup must not reach the bill. */}
      {popup?.add === "customer" && (
        <AddDialog
          title="Add customer"
          onClose={() => {
            setPopup(null);
            focusLater(CUSTOMER_SEARCH_ID);
          }}
        >
          <CustomerForm
            firmId={firmId}
            startName={popup.name}
            onFinished={() => {}}
            onSaved={(contact) => {
              setPopup(null);
              chooseCustomer(contact);
            }}
          />
        </AddDialog>
      )}
      {popup?.add === "item" && (
        <AddDialog
          title="Add item"
          onClose={() => {
            setPopup(null);
            focusLater(ADD_ITEM_ID);
          }}
        >
          <ItemForm
            firmId={firmId}
            startName={popup.name}
            onFinished={() => {}}
            onSaved={(item) => {
              setPopup(null);
              setNewItems((n) => n + 1);
              const line = lines.fields.length;
              addItem(item);
              window.setTimeout(() => form.setFocus(`lines.${line}.qty`), 0);
            }}
          />
        </AddDialog>
      )}
    </>
  );
}
