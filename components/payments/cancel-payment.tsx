"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CancelReasonForm } from "@/components/bills/print/cancel-bill";
import { FormDialog } from "@/components/ui/form-dialog";
import { btnDanger, btnRow } from "@/components/ui/kit";
import { cn } from "@/lib/utils";
import { refreshAfterPayment } from "@/components/payments/invalidate";
import { cancelPayment } from "@/lib/api/payments";
import { formatRupees } from "@/lib/money";

/** Owner only. The payment stays visible, marked cancelled; the party's account gets the opposite entry. */
export function CancelPaymentButton({
  firmId,
  payment,
  what,
  compact,
}: {
  firmId: string;
  payment: { id: string; amount: number; kasar: number };
  /** "receipt R-3" or "payment for bill SV-1" */
  what: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={compact ? cn(btnRow, "text-destructive hover:bg-destructive/5") : btnDanger}
        aria-label={`Cancel ${what}`}
      >
        {compact ? "Cancel" : "Cancel payment"}
      </button>
      <FormDialog
        open={open}
        title={`Cancel ${what}?`}
        description={
          <>
            <span className="num">{formatRupees(payment.amount)}</span>
            {payment.kasar > 0 && (
              <>
                {" "}+ kasar <span className="num">{formatRupees(payment.kasar)}</span>
              </>
            )}
            . It stays in the statement marked cancelled, and the bills it cleared become due again. This cannot be undone.
          </>
        }
        onClose={() => setOpen(false)}
      >
        <CancelReasonForm
          quickReasons={["Entered by mistake", "Wrong amount", "Wrong party", "Money not received"]}
          keepLabel="Keep payment"
          submitLabel="Cancel payment"
          cancel={(reason) => cancelPayment(payment.id, reason)}
          onCancelled={() => {
            refreshAfterPayment(queryClient, firmId);
            toast.success(`${what[0]!.toUpperCase()}${what.slice(1)} cancelled`);
          }}
          onAlreadyCancelled={() => refreshAfterPayment(queryClient, firmId)}
          onDone={() => setOpen(false)}
        />
      </FormDialog>
    </>
  );
}
