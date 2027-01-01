import { NewBill } from "@/components/bills/new-bill/new-bill";
import { BackLink } from "@/components/shell/back-link";
import { PageHeader } from "@/components/ui/kit";

export const metadata = { title: "New bill — Munshi Ji" };

// After saving, the next blank bill opens here.
export default function NewBillPage() {
  return (
    <NewBill
      header={
        <PageHeader
          title="New bill"
          sub="The bill number is given when you save"
          back={<BackLink href="/bills" to="bills" />}
        />
      }
    />
  );
}
