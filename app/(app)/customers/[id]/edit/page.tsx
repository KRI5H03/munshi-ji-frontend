import { Suspense } from "react";
import { BackToParty } from "@/components/customers/back-to-party";
import { CustomerFormPlaceholder, EditCustomer } from "@/components/customers/customer-screens";
import { BackLink } from "@/components/shell/back-link";
import { PageHeader } from "@/components/ui/kit";

export const metadata = { title: "Edit customer — Munshi Ji" };

// Opened from Edit on the party page. After saving: back to the party page with a "Saved" toast.
// Delete is at the bottom of the form.
export default function EditCustomerPage() {
  return (
    <>
      <PageHeader
        title="Edit customer"
        back={
          <Suspense fallback={<BackLink href="/customers" to="customers" />}>
            <BackToParty />
          </Suspense>
        }
      />
      <Suspense fallback={<CustomerFormPlaceholder />}>
        <EditCustomer />
      </Suspense>
    </>
  );
}
