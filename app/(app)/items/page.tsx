import { Suspense } from "react";
import { ItemsList } from "@/components/items/items-list";

export const metadata = { title: "Items — Munshi Ji" };

export default function ItemsPage() {
  // The list reads ?page and ?q (and ?type on Customers) from the URL.
  return (
    <Suspense>
      <ItemsList />
    </Suspense>
  );
}
