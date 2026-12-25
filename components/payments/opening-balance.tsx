"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { refreshAfterPayment } from "@/components/payments/invalidate";
import { BankSelect, ModeSelect, useBankChoice } from "@/components/payments/mode-bank";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, btnDanger, btnOutline, btnPrimary } from "@/components/ui/kit";
import { errorMessage } from "@/lib/api/client";
import { payOpening, setOpening } from "@/lib/api/payments";
import { parseRupees } from "@/lib/bill/parse";
import { financialYearRange } from "@/lib/fy";
import { formatDate, formatPaise, formatRupees, todayIso } from "@/lib/money";
import type { AccountSide, AccountSideName, Contact, OpeningState, PaymentMode } from "@/lib/types";

const small = "h-9 rounded-md px-3 font-semibold text-accent-foreground hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

function Problem({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="font-medium text-destructive">
      {text}
    </p>
  ) : null;
}

/** Plain typed amount for an edit box: 500000 -> "5000", 50050 -> "500.50". */
const typed = (paise: number) => formatPaise(paise).replace(/,/g, "").replace(/\.00$/, "");

function OpeningForm({ firmId, contact, which, opening, onDone }: { firmId: string; contact: Contact; which: AccountSideName; opening: OpeningState | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const today = todayIso();
  const [amount, setAmount] = useState(opening ? typed(opening.amount) : "");
  const [asOn, setAsOn] = useState(opening?.asOn ?? financialYearRange(today).from);
  const [tried, setTried] = useState(false);
  const paise = parseRupees(amount);
  const amountError = paise === null || paise <= 0 ? "Enter the amount, more than ₹0" : undefined;
  const dateError = !asOn ? "Choose the date" : asOn > today ? "The date cannot be in the future" : undefined;
  const save = useMutation({
    mutationFn: (paiseToSave: number) => setOpening(contact.id, { side: which, amount: paiseToSave, asOn }),
    onSuccess: (saved) => {
      refreshAfterPayment(queryClient, firmId);
      toast.success(saved ? "Opening balance saved" : "Opening balance removed");
      onDone();
    },
  });
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!amountError && !dateError) save.mutate(paise!);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Amount (₹)"
          inputMode="decimal"
          autoComplete="off"
          data-autofocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={tried ? amountError : undefined}
        />
        <Field label="As on" type="date" max={today} value={asOn} onChange={(e) => setAsOn(e.target.value)} error={tried ? dateError : undefined} />
      </div>
      <Problem text={save.isError ? errorMessage(save.error) : null} />
      <div className="flex flex-wrap justify-end gap-3">
        {opening && (
          <button type="button" className={btnDanger} disabled={save.isPending} onClick={() => save.mutate(0)}>
            Remove
          </button>
        )}
        <button type="button" className={btnOutline} disabled={save.isPending} onClick={onDone}>
          Close
        </button>
        <button type="submit" className={btnPrimary} disabled={save.isPending}>
          {save.isPending ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

function PayOpeningForm({ firmId, contact, due, asOn, onDone }: { firmId: string; contact: Contact; due: number; asOn: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const today = todayIso();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const bank = useBankChoice(firmId, mode);
  const paise = parseRupees(amount);
  const amountError =
    paise === null || paise <= 0 ? "Enter the amount paid, more than ₹0" : paise > due ? `Only ${formatRupees(due)} is left` : undefined;
  const dateError = !date
    ? "Choose the date"
    : date > today
      ? "The date cannot be in the future"
      : date < asOn
        ? `Cannot be before the opening date, ${formatDate(asOn)}`
        : undefined;
  const save = useMutation({
    mutationFn: () => payOpening({ contactId: contact.id, date, amount: paise!, mode, bankId: bank.bankId, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: (p) => {
      refreshAfterPayment(queryClient, firmId);
      toast.success(`${formatRupees(p.amount)} paid to ${contact.name}`);
      onDone();
    },
  });
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (!amountError && !dateError) save.mutate();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Amount paid (₹)"
          inputMode="decimal"
          autoComplete="off"
          data-autofocus
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={tried || (paise ?? 0) > due ? amountError : undefined}
        />
        <Field label="Date" type="date" min={asOn} max={today} value={date} onChange={(e) => setDate(e.target.value)} error={tried ? dateError : undefined} />
        <ModeSelect value={mode} onChange={setMode} />
        <BankSelect choice={bank} />
        <Field label="Note" hint="Optional" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <p aria-live="polite" className="num rounded-lg bg-muted px-4 py-3">
        Left now {formatRupees(due)}
        {paise !== null && paise > 0 && paise <= due && `, after this ${formatRupees(due - paise)}`}
      </p>
      <Problem text={save.isError ? errorMessage(save.error) : null} />
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className={btnOutline} disabled={save.isPending} onClick={onDone}>
          Close
        </button>
        <button type="submit" className={btnPrimary} disabled={save.isPending}>
          {save.isPending ? "Saving" : "Save payment"}
        </button>
      </div>
    </form>
  );
}

/** On the party's card: the opening balance, how much is left, and the owner's Set / Edit. Suppliers: pay a part. */
export function OpeningBalance({ firmId, contact, which, side, isOwner }: { firmId: string; contact: Contact; which: AccountSideName; side: AccountSide; isOwner: boolean }) {
  const [open, setOpen] = useState<"set" | "pay" | null>(null);
  const o = side.opening;
  const close = () => setOpen(null);
  if (!o && !isOwner) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2" data-testid={`${which}-opening`}>
      <p>
        <span className="text-muted-foreground">Opening balance </span>
        {o ? (
          <span className="num font-semibold">
            {formatRupees(o.amount)} as on {formatDate(o.asOn)}
            {o.state === "paid" ? ", cleared" : o.state === "part_paid" ? `, ${formatRupees(o.due)} left` : ""}
          </span>
        ) : (
          "none"
        )}
      </p>
      <div className="flex gap-1">
        {which === "supplier" && o && o.due > 0 && (
          <button type="button" className={small} onClick={() => setOpen("pay")}>
            Pay opening balance
          </button>
        )}
        {isOwner && (
          <button type="button" className={small} onClick={() => setOpen("set")} aria-label={o ? "Edit opening balance" : "Set opening balance"}>
            {o ? "Edit" : "Set"}
          </button>
        )}
      </div>
      <FormDialog
        open={open === "set"}
        title={which === "customer" ? `What ${contact.name} owes us` : `What we owe ${contact.name}`}
        description="The amount from your old books, before this day starts. Bills and payments from this day on are counted on top."
        onClose={close}
      >
        <OpeningForm firmId={firmId} contact={contact} which={which} opening={o} onDone={close} />
      </FormDialog>
      {o && (
        <FormDialog open={open === "pay"} title={`Pay ${contact.name}'s opening balance`} description="Pay all of it or a part." onClose={close}>
          <PayOpeningForm firmId={firmId} contact={contact} due={o.due} asOn={o.asOn} onDone={close} />
        </FormDialog>
      )}
    </div>
  );
}
