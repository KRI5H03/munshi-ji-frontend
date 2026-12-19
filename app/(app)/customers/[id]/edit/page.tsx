import { Suspense } from "react";
import { CustomerFormPlaceholder, EditCustomer } from "@/components/customers/customer-screens";
import { BackLink } from "@/components/shell/back-link";
import { PageHeader } from "@/components/ui/kit";

export const metadata = { title: "Edit customer — Munshi Ji" };

// Opened from Edit on the party page. After saving: back to /customers with a "Saved" toast.
// Delete is at the bottom of the form.
export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <PageHeader title="Edit customer" back={<BackLink href={`/customers/${encodeURIComponent(id)}`} to="the party" />} />
      <Suspense fallback={<CustomerFormPlaceholder />}>
        <EditCustomer />
      </Suspense>
    </>
  );
}
