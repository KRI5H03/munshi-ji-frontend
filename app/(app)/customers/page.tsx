import { Suspense } from "react";
import { CustomersList } from "@/components/customers/customers-list";

export const metadata = { title: "Customers — Munshi Ji" };

export default function CustomersPage() {
  // The list reads ?page and ?q (and ?type on Customers) from the URL.
  return (
    <Suspense>
      <CustomersList />
    </Suspense>
  );
}
