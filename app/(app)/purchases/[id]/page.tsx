import { Suspense } from "react";
import { PurchaseView, PurchaseViewPlaceholder } from "@/components/purchases/purchase-view";
import { BackLink } from "@/components/shell/back-link";

export const metadata = { title: "Purchase — Munshi Ji" };

// "Open" on the purchases list, and where a new purchase lands after saving.
export default function PurchasePage() {
  return (
    <>
      <div className="mb-3">
        <BackLink href="/purchases" to="purchases" />
      </div>
      <Suspense fallback={<PurchaseViewPlaceholder />}>
        <PurchaseView />
      </Suspense>
    </>
  );
}
