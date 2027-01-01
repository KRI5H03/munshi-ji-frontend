import { Suspense } from "react";
import { SummaryPlaceholder } from "@/components/summary/common";
import { PeriodPage } from "@/components/summary/period-page";

export const metadata = { title: "Summary — Munshi Ji" };

// A month (2026-12), a quarter (q3) or year. ?type=, ?sort= and ?page= keep its place for Back.
export default function SummaryPeriodPage() {
  return (
    <Suspense fallback={<SummaryPlaceholder />}>
      <PeriodPage />
    </Suspense>
  );
}
