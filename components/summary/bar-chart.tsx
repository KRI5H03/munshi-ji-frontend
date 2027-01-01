import { formatRupees } from "@/lib/money";
import { chartTicks, shortRupees } from "@/lib/summary";

const SERIES = [
  { key: "sales", label: "Sales", color: "#4f46e5" },
  { key: "purchases", label: "Purchases", color: "#d97706" },
] as const;

export type Bar = { label: string; title: string; sales: number; purchases: number };

/** Sales and purchases side by side. The table below has every figure; pointing at a pair shows its two. */
export function SalesPurchasesChart({ bars }: { bars: Bar[] }) {
  const ticks = chartTicks(Math.max(...bars.map((b) => Math.max(b.sales, b.purchases))));
  const top = ticks.at(-1)!;
  return (
    <figure className="chart" role="img" aria-label="Bar chart of sales and purchases. The table below has the same figures.">
      <figcaption className="mb-3 flex flex-wrap gap-5 font-medium">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <span className="chart-ink size-3 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-x-3">
        <div className="relative w-16 text-right text-sm text-muted-foreground">
          {ticks.map((t) => (
            <span key={t} className="num absolute right-0 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(t / top) * 100}%` }}>
              {shortRupees(t)}
            </span>
          ))}
        </div>
        <div className="relative h-52 border-b border-input">
          {ticks.slice(1).map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-border" style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex">
            {bars.map((b, i) => (
              <div key={b.title} data-bar={b.label} className="group relative flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-0.5 hover:bg-muted/60">
                {SERIES.map((s) => (
                  <div key={s.key} data-series={s.key} className="chart-ink w-full max-w-6 rounded-t-[4px]" style={{ height: `${(b[s.key] / top) * 100}%`, background: s.color }} />
                ))}
                {/* Near the right edge it opens to the left, so it is never cut off. */}
                <div
                  className={`pointer-events-none absolute top-1 z-10 hidden rounded-lg border border-border bg-popover px-3 py-2 text-sm whitespace-nowrap shadow-lg group-hover:block ${i < bars.length / 2 ? "left-1/2" : "right-1/2"}`}
                >
                  <p className="font-semibold">{b.title}</p>
                  {SERIES.map((s) => (
                    <p key={s.key} className="num flex items-center gap-2">
                      <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
                      {s.label} {formatRupees(b[s.key])}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <span />
        <div className="flex pt-1.5 text-[11px] sm:text-sm text-muted-foreground">
          {bars.map((b) => (
            <span key={b.title} className="min-w-0 flex-1 text-center">
              {b.label}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
