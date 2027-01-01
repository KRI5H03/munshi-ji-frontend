import { PrintSheet } from "@/components/bills/print/print-sheet";
import { COPIES } from "@/lib/print";
import type { Business, SaleDetail } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Every copy of one bill, as it goes to paper. The bill page and New bill print the same thing. */
export function BillSheets({ firm, sale, className }: { firm: Business; sale: SaleDetail; className?: string }) {
  return (
    <div className={cn("sheets", className)}>
      {COPIES.map((copy) => (
        <PrintSheet key={copy} firm={firm} sale={sale} copy={copy} />
      ))}
    </div>
  );
}
