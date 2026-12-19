import { Suspense } from "react";
import { PurchasesList } from "@/components/purchases/purchases-list";

export const metadata = { title: "Purchases — Munshi Ji" };

export default function PurchasesPage() {
  // The list reads ?page, ?q and ?sort from the URL.
  return (
    <Suspense>
      <PurchasesList />
    </Suspense>
  );
}
