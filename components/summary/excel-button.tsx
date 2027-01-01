"use client";

import { useMutation } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { useFirm } from "@/components/summary/common";
import { btnOutline } from "@/components/ui/kit";
import { getExport } from "@/lib/api/summary";
import { errorMessage } from "@/lib/api/client";
import { summaryFilename, summarySheets } from "@/lib/summary-excel";
import { downloadXlsx, makeWorkbook } from "@/lib/xlsx";

/** The file for the CA: every bill of this month, quarter or year. */
export function ExcelButton({ firmId, fy, period, label = "Excel" }: { firmId: string; fy: string; period: string; label?: string }) {
  const firm = useFirm(firmId);
  const make = useMutation({
    mutationFn: async () => {
      const x = await getExport(fy, period);
      downloadXlsx(summaryFilename(firm!, x), makeWorkbook(summarySheets(firm!, x)));
    },
    onError: (e) => toast.error(`Could not make the Excel file. ${errorMessage(e)}`),
  });
  return (
    <button type="button" className={btnOutline} onClick={() => make.mutate()} disabled={!firm || make.isPending}>
      <FileSpreadsheet className="size-5" aria-hidden />
      {make.isPending ? "Getting ready…" : label}
    </button>
  );
}
