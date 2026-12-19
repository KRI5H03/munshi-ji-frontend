import { NewPurchase } from "@/components/purchases/new-purchase";
import { BackLink } from "@/components/shell/back-link";
import { PageHeader } from "@/components/ui/kit";

export const metadata = { title: "New purchase — Munshi Ji" };

// After saving, a new purchase opens its page (/purchases/[id]).
export default function NewPurchasePage() {
  return (
    <>
      <PageHeader
        title="New purchase"
        sub="Enter a bill from a supplier: items from your list or raw material. Item pieces are added to stock."
        back={<BackLink href="/purchases" to="purchases" />}
      />
      <NewPurchase />
    </>
  );
}
