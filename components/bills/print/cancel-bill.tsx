"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormDialog } from "@/components/ui/form-dialog";
import { TextareaField, btn, btnDanger, btnOutline } from "@/components/ui/kit";
import { errorMessage, isApiError } from "@/lib/api/client";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { cancelSale } from "@/lib/api/sales";
import { formatRupees } from "@/lib/money";
import { keys } from "@/lib/query";
import type { Invoice, SaleDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

const reasonSchema = z.object({
  reason: z.string().trim().min(1, "Give a reason, like “Wrong party”").max(200, "At most 200 characters"),
});

/**
 * The reason box, quick picks and the two buttons, for cancelling a bill or a purchase.
 * A refusal from the server (like not enough stock to cancel) is shown inside the dialog.
 */
export function CancelReasonForm<T>({
  quickReasons,
  keepLabel,
  submitLabel,
  cancel,
  onCancelled,
  onAlreadyCancelled,
  onRefused,
  onDone,
}: {
  quickReasons: string[];
  keepLabel: string;
  submitLabel: string;
  cancel: (reason: string) => Promise<T>;
  onCancelled: (result: T) => void;
  /** Someone cancelled it first: refresh, and the dialog closes. */
  onAlreadyCancelled: () => void;
  /** Any other refusal, after its message is shown. */
  onRefused?: (error: unknown) => void;
  onDone: () => void;
}) {
  const [serverError, setServerError] = useState<string | null>(null);
  const form = useForm<{ reason: string }>({ resolver: zodResolver(reasonSchema), defaultValues: { reason: "" } });
  const { register, setValue, setError, formState } = form;

  const mutation = useMutation({
    mutationFn: cancel,
    onSuccess: (result) => {
      onCancelled(result);
      onDone();
    },
    onError: (error) => {
      if (applyFieldErrors(error, setError, ["reason"])) return;
      if (isApiError(error) && error.code === "ALREADY_CANCELLED") {
        onAlreadyCancelled();
        toast.error(error.message);
        onDone();
        return;
      }
      const message = errorMessage(error);
      setServerError(message);
      toast.error(message);
      onRefused?.(error);
    },
  });

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit((v) => {
        setServerError(null);
        mutation.mutate(v.reason.trim());
      })}
      className="grid gap-5"
    >
      <div>
        <TextareaField
          label="Reason"
          rows={2}
          data-autofocus
          maxLength={200}
          error={formState.errors.reason?.message}
          {...register("reason")}
        />
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick reasons">
          {quickReasons.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setValue("reason", r, { shouldValidate: formState.isSubmitted, shouldDirty: true })}
              className="h-10 rounded-full border border-input bg-card px-4 font-medium hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {r}
            </button>
          ))}
        </div>
      </div>
      {serverError && (
        <p
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 font-medium text-destructive"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          {serverError}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" disabled={mutation.isPending} onClick={onDone} className={btnOutline}>
          {keepLabel}
        </button>
        <button
          type="submit"
          disabled={mutation.isPending}
          className={cn(btn, "bg-destructive text-white hover:bg-destructive/90")}
        >
          {mutation.isPending ? "Cancelling" : submitLabel}
        </button>
      </div>
    </form>
  );
}

/** "Cancel bill" with a dialog asking for the reason. Only offered to the firm's owner. */
export function CancelBillButton({ firmId, invoice, movesStock }: { firmId: string; invoice: Invoice; movesStock: boolean }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnDanger}>
        Cancel bill
      </button>
      <FormDialog
        open={open}
        title={`Cancel bill ${invoice.invoiceNo}?`}
        description={
          <>
            {invoice.billedToName}, <span className="num">{formatRupees(invoice.grandTotal)}</span>. The bill keeps
            its number and stays in the list marked cancelled. {movesStock && "Its stock goes back. "}The customer’s account gets a
            matching credit. This cannot be undone.
          </>
        }
        onClose={() => setOpen(false)}
      >
        <CancelReasonForm
          quickReasons={["Wrong party", "Wrong rate or quantity", "Goods returned", "Made twice by mistake"]}
          keepLabel="Keep bill"
          submitLabel="Cancel bill"
          cancel={(reason) => cancelSale(invoice.id, reason)}
          onCancelled={(cancelled) => {
            // Show the cancelled bill at once, then refresh: the lists and today's totals change,
            // and every item on the bill got its stock back.
            queryClient.setQueryData<SaleDetail>(keys.sale(firmId, cancelled.id), (old) =>
              old ? { ...old, invoice: cancelled } : old,
            );
            void queryClient.invalidateQueries({ queryKey: keys.sales(firmId) });
            void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
            void queryClient.invalidateQueries({ queryKey: keys.accounts(firmId) });
            void queryClient.invalidateQueries({ queryKey: keys.contacts(firmId) });
            toast.success(`Bill ${cancelled.invoiceNo} cancelled.${movesStock ? " Its stock is back." : ""}`);
          }}
          onAlreadyCancelled={() => {
            void queryClient.invalidateQueries({ queryKey: keys.sale(firmId, invoice.id) });
            void queryClient.invalidateQueries({ queryKey: keys.sales(firmId) });
          }}
          onDone={() => setOpen(false)}
        />
      </FormDialog>
    </>
  );
}
