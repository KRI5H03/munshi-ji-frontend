"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useFieldArray, useForm, useWatch, type Path } from "react-hook-form";
import { toast } from "sonner";
import { ChosenParty, ContactOption, moveToNextField, newLineKey, useSaveShortcut } from "@/components/bills/new-bill/parts";
import { TotalsPanel } from "@/components/bills/new-bill/totals-panel";
import { BankSelect, useBankChoice } from "@/components/payments/mode-bank";
import { PurchaseLines } from "@/components/purchases/purchase-lines";
import { useUnsavedChanges } from "@/components/shell/navigation-guard";
import { Card, Field, SelectField } from "@/components/ui/kit";
import { PAYMENT_MODES } from "@/lib/api/payments";
import { cn } from "@/lib/utils";
import { SearchSelect } from "@/components/ui/search-select";
import { useFirmId } from "@/hooks/use-firm-id";
import { useFreshForm } from "@/hooks/use-fresh-form";
import { useTrackStock } from "@/hooks/use-track-stock";
import { getProfile } from "@/lib/api/business";
import { errorMessage, isApiError } from "@/lib/api/client";
import { canBeBoughtFrom, listContacts } from "@/lib/api/contacts";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { createPurchase } from "@/lib/api/purchases";
import { livePurchasePreview } from "@/lib/bill/live-preview";
import { parseRupees } from "@/lib/bill/parse";
import { formatRupees, todayIso } from "@/lib/money";
import { keys } from "@/lib/query";
import {
  newPurchaseLine,
  purchaseFieldFor,
  purchaseSchema,
  shippingCostProblem,
  gstLocked,
  toCreatePurchaseBody,
  type PurchaseFormValues,
  type PurchaseLineKind,
} from "@/lib/schemas/purchase";
import { MAX_LINES, discountProblem } from "@/lib/schemas/sale";
import type { Contact, Item } from "@/lib/types";

export const SHIPPING_NOTE = "Saved for records. Not added to GST or total.";
export const NO_GSTIN_NOTE = "Supplier has no GSTIN, so every line is at 0% GST.";

function NewPurchaseForm({ firmId, onFinished }: { firmId: string; onFinished: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const supplierSearchRef = useRef<HTMLInputElement>(null);
  const transportRef = useRef<HTMLDetailsElement>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const isMac = useMemo(() => /Mac|iPhone|iPad/.test(navigator.userAgent), []);

  const profile = useQuery({
    queryKey: keys.profile(firmId),
    queryFn: ({ signal }) => getProfile(signal),
    staleTime: 5 * 60_000,
  });

  const trackStock = useTrackStock();
  const form = useForm<PurchaseFormValues>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: {
      date: todayIso(),
      supplier: null,
      supplierInvoiceNo: "",
      lines: [],
      discounts: ["", ""],
      shippingCost: "",
      transportType: "",
      grRrNo: "",
      transport: "",
      vehicleNo: "",
      station: "",
      paid: "no",
      payMode: "",
    },
  });
  const { control, register, setValue, setError, clearErrors, formState } = form;
  const { errors, isDirty } = formState;
  const lines = useFieldArray({ control, name: "lines" });
  const values = useWatch({ control }) as PurchaseFormValues;

  const bank = useBankChoice(firmId, values.payMode);

  useUnsavedChanges(isDirty && !saved, onFinished);

  // Each time the page is shown with no supplier yet, start in the supplier search.
  useEffect(() => {
    if (!form.getValues("supplier")) supplierSearchRef.current?.focus();
  }, [form]);

  // A mistake in a folded-away transport field must be visible.
  const transportError = Boolean(errors.transport || errors.grRrNo || errors.vehicleNo || errors.station);
  useEffect(() => {
    if (transportError && transportRef.current) transportRef.current.open = true;
  }, [transportError]);

  useSaveShortcut(formRef);

  const save = useMutation({
    mutationFn: createPurchase,
    onSuccess: (invoice) => {
      setSaved(true);
      onFinished();
      // The list changes, and so does the stock of every item bought.
      void queryClient.invalidateQueries({ queryKey: keys.purchases(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.accounts(firmId) });
      void queryClient.invalidateQueries({ queryKey: keys.contacts(firmId) });
      toast.success(`Purchase ${invoice.supplierInvoiceNo} saved, ${formatRupees(invoice.grandTotal)}`);
      router.push(`/purchases/${invoice.id}`);
    },
    onError: (error) => {
      const placed = applyFieldErrors(error, setError, (field) => purchaseFieldFor(field) as Path<PurchaseFormValues>);
      if (placed) return;
      if (isApiError(error) && error.code === "DUPLICATE_SUPPLIER_BILL") {
        // "Bill SV-1 from SURAT FABRICS is already entered."
        setError("supplierInvoiceNo", { type: "server", message: error.message }, { shouldFocus: true });
        toast.error(error.message);
        return;
      }
      if (isApiError(error) && error.code === "NOT_A_SUPPLIER") {
        setError("supplier", { type: "server", message: error.message });
        toast.error(error.message);
        return;
      }
      const message =
        isApiError(error) && error.code === "VALIDATION_FAILED"
          ? "Some details are not right. Check the fields marked in red."
          : errorMessage(error);
      setServerError(message);
      toast.error(message);
    },
  });

  // ---- Live preview: the same maths as New bill ----
  const firm = profile.data;
  const interState = Boolean(values.supplier && firm && values.supplier.stateCode !== firm.stateCode);
  const locked = gstLocked(values.supplier);
  const { preview, completeLines, ruleRate, dateHasNoRule } = livePurchasePreview(values, interState, locked);
  const shipping = shippingCostProblem(values.shippingCost) ? null : parseRupees(values.shippingCost);

  function chooseSupplier(contact: Contact) {
    setValue("supplier", contact, { shouldDirty: true });
    clearErrors("supplier");
    // The supplier's bill number comes next.
    window.setTimeout(() => form.setFocus("supplierInvoiceNo"), 0);
  }

  function addItem(item: Item) {
    if (lines.fields.length >= MAX_LINES) return;
    clearErrors("lines");
    lines.append(newPurchaseLine(newLineKey(), "item", item), { focusName: `lines.${lines.fields.length}.qty` });
  }

  function addRawMaterial() {
    if (lines.fields.length >= MAX_LINES) return;
    clearErrors("lines");
    lines.append(newPurchaseLine(newLineKey(), "free"), { focusName: `lines.${lines.fields.length}.description` });
  }

  /** Switching keeps qty and rate; the GST % goes back to blank, since a rule applies only to items. */
  function changeKind(index: number, kind: PurchaseLineKind) {
    setValue(`lines.${index}.kind`, kind, { shouldDirty: true });
    setValue(`lines.${index}.gst`, "", { shouldDirty: true });
    clearErrors(`lines.${index}`);
    if (kind === "free") window.setTimeout(() => form.setFocus(`lines.${index}.description`), 0);
  }

  function pickItem(index: number, item: Item | null) {
    setValue(`lines.${index}.item`, item, { shouldDirty: true });
    clearErrors(`lines.${index}.item`);
    if (item) window.setTimeout(() => form.setFocus(`lines.${index}.qty`), 0);
  }

  return (
    <form
      ref={formRef}
      noValidate
      onKeyDown={(event) => moveToNextField(event)}
      onSubmit={form.handleSubmit(
        (v) => {
          setServerError(null);
          save.mutate(toCreatePurchaseBody(v, bank.bankId));
        },
        () => setServerError(null),
      )}
      className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]"
    >
      <div className="grid min-w-0 gap-6">
        <Card className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="min-w-0">
            {values.supplier ? (
              <>
                <p className="mb-2 font-medium">Supplier</p>
                <ChosenParty
                  contact={values.supplier}
                  firm={firm}
                  showTaxNote
                  changeLabel="Change"
                  onChange={() => {
                    setValue("supplier", null, { shouldDirty: true });
                    window.setTimeout(() => supplierSearchRef.current?.focus(), 0);
                  }}
                />
                {locked && (
                  <p role="status" className="mt-2 font-medium text-amber-800">
                    {NO_GSTIN_NOTE}
                  </p>
                )}
                {errors.supplier?.message && (
                  <p className="mt-2 font-medium text-destructive">{errors.supplier.message}</p>
                )}
              </>
            ) : (
              <SearchSelect<Contact>
                label="Supplier"
                placeholder="Search supplier name or city"
                inputRef={supplierSearchRef}
                enabled
                queryKey={(s) => keys.contactsSearch(firmId, s)}
                fetch={listContacts}
                filter={canBeBoughtFrom}
                getKey={(c) => c.id}
                getText={(c) => `${c.name}, ${c.city}`}
                renderOption={(c) => <ContactOption contact={c} />}
                onSelect={chooseSupplier}
                emptyText={(s) =>
                  s ? `No supplier matches “${s}”` : "No suppliers yet. Add one under Customers, with type Supplier."
                }
                error={errors.supplier?.message}
              />
            )}
          </div>
          <div className="grid content-start gap-5">
            <Field
              label="Supplier bill no."
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={50}
              inputClassName="num uppercase"
              error={errors.supplierInvoiceNo?.message}
              {...register("supplierInvoiceNo")}
            />
            <Field label="Bill date" type="date" error={errors.date?.message} {...register("date")} />
            <fieldset>
              <legend className="mb-2 text-base font-medium">Payment</legend>
              <div role="radiogroup" aria-label="Payment" className="inline-flex rounded-lg border border-input bg-card p-1">
                {(["no", "yes"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={values.paid === v}
                    onClick={() => {
                      setValue("paid", v, { shouldDirty: true });
                      if (v === "no") setValue("payMode", "");
                      clearErrors("payMode");
                    }}
                    className={cn(
                      "h-10 rounded-md px-4 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      values.paid === v ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    {v === "no" ? "Not paid" : "Paid"}
                  </button>
                ))}
              </div>
              {values.paid === "yes" && (
                <SelectField
                  label="Paid by"
                  className="mt-3"
                  hint="The whole bill, on the bill date."
                  error={errors.payMode?.message}
                  {...register("payMode")}
                >
                  <option value="">Choose</option>
                  {PAYMENT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </SelectField>
              )}
              {values.paid === "yes" && <BankSelect choice={bank} className="mt-3" />}
            </fieldset>
          </div>
        </Card>

        <PurchaseLines
          firmId={firmId}
          fields={lines.fields}
          lines={values.lines}
          maxLines={MAX_LINES}
          locked={locked}
          register={register}
          errors={errors}
          ruleRate={ruleRate ?? new Map()}
          onGstChange={(index, value) => {
            setValue(`lines.${index}.gst`, value, { shouldDirty: true });
            clearErrors(`lines.${index}.gst`);
          }}
          onKindChange={changeKind}
          onPickItem={pickItem}
          onRemove={(index) => lines.remove(index)}
          onAddItem={addItem}
          onAddRawMaterial={addRawMaterial}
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

        <Card>
          <h2 className="text-xl font-bold">Shipping</h2>
          <p className="mt-1 text-muted-foreground">{SHIPPING_NOTE}</p>
          <div className="mt-4 grid gap-5 sm:grid-cols-2">
            <Field
              label="Shipping cost (₹)"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              inputClassName="num"
              error={errors.shippingCost?.message ?? shippingCostProblem(values.shippingCost) ?? undefined}
              {...register("shippingCost")}
            />
            <Field
              label="Transport type"
              autoComplete="off"
              placeholder="e.g. Road, Rail, Courier"
              maxLength={50}
              error={errors.transportType?.message}
              {...register("transportType")}
            />
          </div>
        </Card>

        <Card className="p-0 sm:p-0">
          <details ref={transportRef}>
            <summary className="flex min-h-14 cursor-pointer items-center px-5 text-lg font-semibold sm:px-6">
              Transport details (optional)
            </summary>
            <div className="grid gap-5 border-t border-border p-5 sm:grid-cols-2 sm:p-6">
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
        saving={save.isPending || saved}
        shortcut={isMac ? "⌘S" : "Ctrl+S"}
        saveLabel="Save purchase"
        emptyText={lines.fields.length ? "Fill in qty, rate and GST % to see the total." : "Add an item or raw material to see the total."}
        incompleteText={(n) => `${n === 1 ? "1 line is" : `${n} lines are`} not complete yet and not counted.`}
        note={`Saving ${trackStock ? "adds item pieces to stock (raw material is not stocked) and " : ""}opens the purchase. The saved purchase shows the final figures.`}
        afterTotal={
          shipping ? (
            <p className="mt-3 flex items-baseline justify-between gap-4 border-t border-border pt-3 text-muted-foreground">
              <span>Shipping, not in the total</span>
              <span className="num whitespace-nowrap">{formatRupees(shipping)}</span>
            </p>
          ) : null
        }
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
  );
}

/** The form needs the open firm (and today's date), so it renders only in the browser once the firm is known. */
export function NewPurchase() {
  const firmId = useFirmId();
  const { formKey, markFinished } = useFreshForm();

  if (!firmId) {
    return (
      <div role="status" aria-label="Loading" className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-6">
          <Card className="h-32 animate-pulse" />
          <Card className="h-40 animate-pulse" />
        </div>
        <Card className="h-72 animate-pulse" />
      </div>
    );
  }
  // A new firm, or a finished purchase, means a fresh form.
  return <NewPurchaseForm key={`${firmId}:${formKey}`} firmId={firmId} onFinished={markFinished} />;
}
