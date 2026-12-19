import { Suspense } from "react";
import { NewCustomer, NewCustomerPlaceholder } from "@/components/customers/customer-screens";

export const metadata = { title: "Add customer — Munshi Ji" };

// /customers/new?type=supplier opens as Add supplier. After saving: back to /customers with a "Saved" toast.
export default function NewCustomerPage() {
  return (
    <Suspense fallback={<NewCustomerPlaceholder />}>
      <NewCustomer />
    </Suspense>
  );
}
