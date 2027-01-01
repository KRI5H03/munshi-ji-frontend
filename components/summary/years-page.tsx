"use client";

import { useQuery } from "@tanstack/react-query";
import { OwnerOnly, PrintButton, SummaryPlaceholder, SummaryPrintHeader, tdNum, th, thNum } from "@/components/summary/common";
import { GuardedLink } from "@/components/shell/navigation-guard";
import { Card, PageHeader, tableCls } from "@/components/ui/kit";
import { ListError, ListMessage } from "@/components/ui/list-states";
import { OpenRow } from "@/components/ui/open-row";
import { getYears, type Figures } from "@/lib/api/summary";
import { formatPaise } from "@/lib/money";
import { keys } from "@/lib/query";
import { FIGURES, yearHref } from "@/lib/summary";

const SHOWN = FIGURES.filter((f) => f.key !== "received" && f.key !== "paid");

function Years({ firmId }: { firmId: string }) {
  const q = useQuery({ queryKey: keys.summary(firmId, "years"), queryFn: ({ signal }) => getYears(signal), staleTime: 0 });
  if (q.isError && !q.data) return <ListError what="The summary" error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <SummaryPlaceholder />;
  const { years, total } = q.data;
  const cells = (f: Figures) =>
    SHOWN.map(({ key }) => (
      <td key={key} className={tdNum}>
        {formatPaise(f[key])}
      </td>
    ));
  if (years.length === 0) {
    return (
      <ListMessage title="Nothing to add up yet">
        <p className="text-muted-foreground">Save a bill or a purchase, and its year shows here.</p>
      </ListMessage>
    );
  }
  return (
    <>
      <div className="no-print">
        <PageHeader title="Summary" sub="Each year is 1 April to 31 March. Amounts in ₹, GST included in sales and purchases." actions={<PrintButton onClick={() => window.print()} />} />
      </div>
      <div className="print-area">
        <SummaryPrintHeader firmId={firmId} title="Summary of all years" note="Amounts in ₹. Sales and purchases include GST." />
        <Card className="print-flat overflow-x-auto p-0 sm:p-0">
          <table className={`statement ${tableCls}`} aria-label="Financial years">
            <thead className="border-b border-border bg-muted/60 text-muted-foreground">
              <tr>
                <th className={th}>Year</th>
                {SHOWN.map((f) => (
                  <th key={f.key} className={thNum}>
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {years.map((y) => (
                <OpenRow key={y.fy} href={yearHref(y.fy)}>
                  <td className="num px-3 py-1 font-semibold whitespace-nowrap">
                    <GuardedLink href={yearHref(y.fy)} className="underline-offset-4 hover:underline">
                      {y.fy}
                    </GuardedLink>
                  </td>
                  {cells(y)}
                </OpenRow>
              ))}
            </tbody>
            {years.length > 1 && (
              <tfoot className="border-t-2 border-border font-bold">
                <tr>
                  <td className="px-3 py-1.5">All years</td>
                  {cells(total)}
                </tr>
              </tfoot>
            )}
          </table>
        </Card>
      </div>
    </>
  );
}

/** /summary — the financial years, newest first. */
export function YearsPage() {
  return <OwnerOnly>{(firmId) => <Years firmId={firmId} />}</OwnerOnly>;
}
