import { Suspense } from "react";
import { SummaryPlaceholder } from "@/components/summary/common";
import { YearPage } from "@/components/summary/year-page";

export const metadata = { title: "Summary — Munshi Ji" };

// ?view=quarter|year|gst keeps the view for Back.
export default function SummaryYearPage() {
  return (
    <Suspense fallback={<SummaryPlaceholder />}>
      <YearPage />
    </Suspense>
  );
}
