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
export function CancelPurchaseButton({
  firmId,
  invoice,
  movesStock,
}: {
  firmId: string;
  invoice: PurchaseInvoice;
  /** The bill moved stock (and stock is tracked), so cancelling takes their pieces back out of stock. */
  movesStock: boolean;
}) {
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
            <span className="num">{formatRupees(invoice.grandTotal)}</span>. It stays in the list marked cancelled, and
            the supplier’s account gets a matching debit.
            {movesStock && " Its item pieces are taken back out of stock."} This cannot be undone.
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
            void queryClient.invalidateQueries({ queryKey: keys.accounts(firmId) });
            void queryClient.invalidateQueries({ queryKey: keys.contacts(firmId) });
            toast.success(
              movesStock
                ? `Purchase ${cancelled.supplierInvoiceNo} cancelled. Its item pieces are out of stock again.`
                : `Purchase ${cancelled.supplierInvoiceNo} cancelled.`,
            );
          }}
          onAlreadyCancelled={() => {
            void queryClient.invalidateQueries({ queryKey: keys.purchase(firmId, invoice.id) });
            void queryClient.invalidateQueries({ queryKey: keys.purchases(firmId) });
          }}
          onRefused={(error) => {
            // Only the server knows the stock now. Its message ("Cannot cancel: only 40 of BC-101 left, but this
            // bill added 100.") is shown as it comes; the stock shown elsewhere may be old, so refresh it.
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
