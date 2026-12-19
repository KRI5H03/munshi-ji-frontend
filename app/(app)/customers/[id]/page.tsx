import { Suspense } from "react";
import { PartyPage } from "@/components/customers/party-page";

export const metadata = { title: "Party — Munshi Ji" };

// Owed, last payment and oldest unpaid under the name; Bills and Statement tabs; Receive payment / Mark as paid.
export default function CustomerPage() {
  return (
    <Suspense>
      <PartyPage />
    </Suspense>
  );
}
