import { Suspense } from "react";
import { BillsList } from "@/components/bills/bills-list";

export const metadata = { title: "Bills — Munshi Ji" };

export default function BillsPage() {
  // The list reads ?page, ?q and ?sort from the URL.
  return (
    <Suspense>
      <BillsList />
    </Suspense>
  );
}
