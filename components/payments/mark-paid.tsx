"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PartyLink } from "@/components/customers/party-link";
import { BankSelect, ModeSelect, useBankChoice } from "@/components/payments/mode-bank";
import { FormDialog } from "@/components/ui/form-dialog";
import { Field, btnOutline, btnPrimary } from "@/components/ui/kit";
import { refreshAfterPayment } from "@/components/payments/invalidate";
import { errorMessage, isApiError } from "@/lib/api/client";
import { markPurchasePaid } from "@/lib/api/payments";
import { formatDate, formatRupees, todayIso } from "@/lib/money";
import type { PaymentMode } from "@/lib/types";

/** "Mark as paid" on an unpaid purchase: the whole bill, on a date, by a mode. */
export function MarkPaidButton({
  firmId,
  bill,
  className,
}: {
  firmId: string;
  bill: { id: string; billNo: string; total: number; supplierId: string; supplierName: string; date: string };
  className?: string;
}) {
  const queryClient = useQueryClient();
  const today = todayIso();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("cash");
  const bank = useBankChoice(firmId, mode);
  const [serverError, setServerError] = useState<string | null>(null);
  const dateError = !date
    ? "Choose the date"
    : date > today
      ? "The date cannot be in the future"
      : date < bill.date
        ? `Cannot be before the bill date, ${formatDate(bill.date)}`
        : undefined;
  const [tried, setTried] = useState(false);

  const close = () => {
    setOpen(false);
    setDate(today);
    setMode("cash");
    setServerError(null);
    setTried(false);
  };
  const save = useMutation({
    mutationFn: () => markPurchasePaid(bill.id, { date, mode, bankId: bank.bankId }),
    onSuccess: () => {
      refreshAfterPayment(queryClient, firmId);
      toast.success(`Bill ${bill.billNo} marked as paid`);
      close();
    },
    onError: (error) => {
      if (isApiError(error) && error.code === "ALREADY_PAID") refreshAfterPayment(queryClient, firmId);
      setServerError(errorMessage(error));
    },
  });

  return (
    <>
      <button type="button" className={className ?? btnOutline} onClick={() => setOpen(true)} aria-label={`Mark bill ${bill.billNo} as paid`}>
        Mark as paid
      </button>
      <FormDialog
        open={open}
        title={`Mark bill ${bill.billNo} as paid?`}
        description={
          <>
            The whole bill, <span className="num">{formatRupees(bill.total)}</span>, paid to{" "}
            <PartyLink id={bill.supplierId} name={bill.supplierName} className="font-semibold text-foreground" onOpen={close} />.
          </>
        }
        busy={save.isPending}
        onClose={close}
      >
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (!dateError) save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Paid on"
              type="date"
              min={bill.date}
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={tried ? dateError : undefined}
              data-autofocus
            />
            <ModeSelect value={mode} onChange={setMode} />
            <BankSelect choice={bank} />
          </div>
          {serverError && (
            <p role="alert" className="font-medium text-destructive">
              {serverError}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className={btnOutline} disabled={save.isPending} onClick={close}>
              Close
            </button>
            <button type="submit" className={btnPrimary} disabled={save.isPending}>
              {save.isPending ? "Saving" : "Mark as paid"}
            </button>
          </div>
        </form>
      </FormDialog>
    </>
  );
}
