"use client";

import { Switch } from "@/components/ui/switch";
import type { Sort } from "@/lib/paging";

const ORDERS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
] as const;

/** Newest first / Oldest first, on every dated list. */
export function OrderToggle({ value, onChange }: { value: Sort; onChange: (o: Sort) => void }) {
  return <Switch label="Order" options={ORDERS} value={value} onChange={onChange} />;
}
