"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CancelReasonForm } from "@/components/bills/print/cancel-bill";
import { FormDialog } from "@/components/ui/form-dialog";
import { btnDanger } from "@/components/ui/kit";
import { isApiError } from "@/lib/api/client";
import { cancelPurchase } from "@/lib/api/purchases";
import { formatRupees } from "@/lib/money";
import { keys } from "@/lib/query";
import type { PurchaseDetail, PurchaseInvoice } from "@/lib/types";

/** "Cancel purchase" with a dialog asking for the reason. Only offered to the firm's owner. */
export function CancelPurchaseButton({ firmId, invoice }: { firmId: string; invoice: PurchaseInvoice }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={btnDanger}>
        Cancel purchase
      </button>
      <FormDialog
        open={open}
        title={`Cancel bill ${invoice.supplierInvoiceNo} from ${invoice.billedToName}?`}
        description={
          <>
            <span className="num">{formatRupees(invoice.grandTotal)}</span>. It stays in the list marked cancelled.
            Its pieces are taken back out of stock, and the supplier’s account gets a matching debit. If some of the
            pieces are already sold, it cannot be cancelled. This cannot be undone.
          </>
        }
        onClose={() => setOpen(false)}
      >
        <CancelReasonForm
          quickReasons={["Wrong supplier", "Wrong rate or quantity", "Goods returned", "Entered twice by mistake"]}
          keepLabel="Keep purchase"
          submitLabel="Cancel purchase"
          cancel={(reason) => cancelPurchase(invoice.id, reason)}
          onCancelled={(cancelled) => {
            // Show the cancelled purchase at once, then refresh the lists and the stock of every item on it.
            queryClient.setQueryData<PurchaseDetail>(keys.purchase(firmId, cancelled.id), (old) =>
              old ? { ...old, invoice: cancelled } : old,
            );
            void queryClient.invalidateQueries({ queryKey: keys.purchases(firmId) });
            void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
            toast.success(`Purchase ${cancelled.supplierInvoiceNo} cancelled. Its pieces are out of stock again.`);
          }}
          onAlreadyCancelled={() => {
            void queryClient.invalidateQueries({ queryKey: keys.purchase(firmId, invoice.id) });
            void queryClient.invalidateQueries({ queryKey: keys.purchases(firmId) });
          }}
          onRefused={(error) => {
            // "Cannot cancel: only 40 of BC-101 left, but this bill added 100." The stock shown elsewhere may be old.
            if (isApiError(error) && error.code === "INSUFFICIENT_STOCK") {
              void queryClient.invalidateQueries({ queryKey: keys.items(firmId) });
            }
          }}
          onDone={() => setOpen(false)}
        />
      </FormDialog>
    </>
  );
}
