"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, SelectField, btnOutline, btnPrimary } from "@/components/ui/kit";
import { refreshAfterPayment } from "@/components/payments/invalidate";
import { errorMessage } from "@/lib/api/client";
import { PAYMENT_MODES, receivePayment } from "@/lib/api/payments";
import { parseRupees } from "@/lib/bill/parse";
import { formatDate, formatRupees, todayIso } from "@/lib/money";
import { previewReceipt } from "@/lib/payments";
import type { AccountBill, Contact, PaymentMode } from "@/lib/types";

/**
 * "Receive payment": amount, optional kasar, date, mode, note. Below the fields it shows which
 * bills the money clears (oldest first) before anything is saved.
 */
export function ReceivePaymentButton({
  firmId,
  contact,
  billsOldestFirst,
}: {
  firmId: string;
  contact: Contact;
  billsOldestFirst: AccountBill[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btnPrimary} onClick={() => setOpen(true)}>
        Receive payment
      </button>
      <ReceiveDialog
        open={open}
        onClose={() => setOpen(false)}
        firmId={firmId}
        contact={contact}
        bills={billsOldestFirst}
      />
    </>
  );
}

function ReceiveDialog({
  open,
  onClose,
  firmId,
  contact,
  bills,
}: {
  open: boolean;
  onClose: () => void;
  firmId: string;
  contact: Contact;
  bills: AccountBill[];
}) {
  const queryClient = useQueryClient();
  const today = todayIso();
  const [amount, setAmount] = useState("");
  const [kasar, setKasar] = useState("");
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const amountPaise = parseRupees(amount);
  const kasarPaise = kasar.trim() === "" ? 0 : parseRupees(kasar);
  const amountError = amountPaise === null || amountPaise <= 0 ? "Enter the amount received, more than ₹0" : undefined;
  const kasarError = kasarPaise === null ? "Enter kasar in rupees, or leave it empty" : undefined;
  const dateError = !date ? "Choose the date" : date > today ? "The date cannot be in the future" : undefined;
  const ok = !amountError && !kasarError && !dateError;
  const preview = amountPaise && amountPaise > 0 && kasarPaise !== null ? previewReceipt(bills, amountPaise, kasarPaise) : null;

  const save = useMutation({
    mutationFn: () =>
      receivePayment({
        contactId: contact.id,
        date,
        amount: amountPaise!,
        kasar: kasarPaise ?? 0,
        mode,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (p) => {
      refreshAfterPayment(queryClient, firmId);
      toast.success(`Receipt ${p.receiptNo} saved: ${formatRupees(p.amount)} from ${contact.name}`);
      reset();
      onClose();
    },
    onError: (error) => setServerError(errorMessage(error)),
  });

  function reset() {
    setAmount("");
    setKasar("");
    setDate(today);
    setMode("cash");
    setNote("");
    setTried(false);
    setServerError(null);
  }

  return (
    <FormDialog
      open={open}
      title={`Receive payment from ${contact.name}`}
      description="It clears the oldest unpaid bills first. Extra money is kept as an advance."
      busy={save.isPending}
      onClose={() => {
        reset();
        onClose();
      }}
    >
      <form
        noValidate
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (ok) save.mutate();
        }}
      >
        <Field
          label="Amount received (₹)"
          inputMode="decimal"
          autoComplete="off"
          data-autofocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={tried ? amountError : undefined}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Kasar (₹)"
            hint="Optional. Written off, clears bills like money."
            inputMode="decimal"
            autoComplete="off"
            value={kasar}
            onChange={(e) => setKasar(e.target.value)}
            error={tried ? kasarError : undefined}
          />
          <Field label="Date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} error={tried ? dateError : undefined} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Mode" value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)}>
            {PAYMENT_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </SelectField>
          <Field label="Note" hint="Optional" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>

        <section aria-label="What this payment clears" aria-live="polite" className="rounded-lg border border-border bg-muted/40 p-4">
          {!preview ? (
            <p className="text-muted-foreground">Type the amount to see which bills it clears.</p>
          ) : (
            <ul className="grid gap-1">
              {preview.lines.map((l) => (
                <li key={l.id} className="flex justify-between gap-3">
                  <span>
                    Bill {l.billNo} <span className="text-muted-foreground">({formatDate(l.date)})</span>
                  </span>
                  <span className="num font-semibold">
                    {l.clears ? `Clears ${formatRupees(l.paidNow)}` : `${formatRupees(l.paidNow)} of ${formatRupees(l.due)}`}
                  </span>
                </li>
              ))}
              {preview.toSurplus > 0 && (
                <li className="flex justify-between gap-3">
                  <span>Kept as advance</span>
                  <span className="num font-semibold">{formatRupees(preview.toSurplus)}</span>
                </li>
              )}
            </ul>
          )}
        </section>

        {serverError && (
          <p role="alert" className="font-medium text-destructive">
            {serverError}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={btnOutline} disabled={save.isPending} onClick={() => { reset(); onClose(); }}>
            Close
          </button>
          <button type="submit" className={btnPrimary} disabled={save.isPending}>
            {save.isPending ? "Saving" : "Save receipt"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}
