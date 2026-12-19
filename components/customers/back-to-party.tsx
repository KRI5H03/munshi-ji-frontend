"use client";

import { useParams } from "next/navigation";
import { BackLink } from "@/components/shell/back-link";

/** "← Back" on Edit customer: to the party page it was opened from. Reads the id from the address. */
export function BackToParty() {
  const { id } = useParams<{ id: string }>();
  return <BackLink href={`/customers/${encodeURIComponent(id)}`} to="the party" />;
}
