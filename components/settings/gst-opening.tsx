"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormDialog } from "@/components/ui/form-dialog";
import { Card, Field, SelectField, btnDanger, btnOutline, btnPrimary } from "@/components/ui/kit";
import { errorMessage } from "@/lib/api/client";
import { getGstOpening, removeGstOpening, setGstOpening, type GstOpening } from "@/lib/api/summary";
import { parseRupees } from "@/lib/bill/parse";
import { financialYearRange } from "@/lib/fy";
import { formatMonth, formatRupees, todayIso, typedRupees } from "@/lib/money";
import { keys } from "@/lib/query";

const TAXES = [
  ["cgst", "CGST"],
  ["sgst", "SGST"],
  ["igst", "IGST"],
] as const;
/** GST began in July 2017. */
const FIRST_YEAR = 2017;

function OpeningForm({ firmId, opening, onDone }: { firmId: string; opening: GstOpening | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const thisMonth = todayIso().slice(0, 7);
  const [month, setMonth] = useState(opening?.month ?? financialYearRange(todayIso()).from.slice(0, 7));
  const [typed, setTyped] = useState({
    cgst: opening ? typedRupees(opening.cgst) : "",
    sgst: opening ? typedRupees(opening.sgst) : "",
    igst: opening ? typedRupees(opening.igst) : "",
  });
  const [tried, setTried] = useState(false);
  // An empty box is ₹0.
  const paise = (k: keyof typeof typed) => (typed[k].trim() === "" ? 0 : parseRupees(typed[k]));
  const values = { cgst: paise("cgst"), sgst: paise("sgst"), igst: paise("igst") };
  const monthError = month > thisMonth ? "The month cannot be in the future" : undefined;
  const save = useMutation({
    mutationFn: async (body: GstOpening | null) => (body ? setGstOpening(body) : (await removeGstOpening(), null)),
    onSuccess: (saved) => {
      queryClient.setQueryData(keys.gstOpening(firmId), saved);
      void queryClient.invalidateQueries({ queryKey: keys.summary(firmId) });
      toast.success(saved ? "Opening GST credit saved" : "Opening GST credit removed");
      onDone();
    },
  });
  const [year, mm] = month.split("-") as [string, string];
  const lastYear = Math.max(Number(thisMonth.slice(0, 4)), Number(year));
  const years = Array.from({ length: lastYear - Math.min(FIRST_YEAR, Number(year)) + 1 }, (_, i) => String(lastYear - i));
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        const { cgst, sgst, igst } = values;
        if (cgst !== null && sgst !== null && igst !== null && !monthError) save.mutate({ month, cgst, sgst, igst });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="As on the 1st of" data-autofocus value={mm} onChange={(e) => setMonth(`${year}-${e.target.value}`)} error={monthError}>
          {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => (
            <option key={m} value={m}>
              {formatMonth(`${year}-${m}`).split(" ")[0]}
            </option>
          ))}
        </SelectField>
        <SelectField label="Year" value={year} onChange={(e) => setMonth(`${e.target.value}-${mm}`)}>
          {years.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {TAXES.map(([k, label]) => (
          <Field
            key={k}
            label={`${label} (₹)`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0"
            inputClassName="num"
            value={typed[k]}
            onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))}
            error={tried && values[k] === null ? "Enter an amount, like 1500.50" : undefined}
          />
        ))}
      </div>
      {save.isError && (
        <p role="alert" className="font-medium text-destructive">
          {errorMessage(save.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {opening && (
          <button type="button" className={btnDanger} disabled={save.isPending} onClick={() => save.mutate(null)}>
            Remove
          </button>
        )}
        <button type="button" className={btnOutline} disabled={save.isPending} onClick={onDone}>
          Close
        </button>
        <button type="submit" className={btnPrimary} disabled={save.isPending}>
          {save.isPending ? "Saving" : "Save"}
        </button>
      </div>
    </form>
  );
}

/** Firm settings, owner only: the GST credit the firm already had when it started here. */
export function GstOpeningCard({ firmId }: { firmId: string }) {
  const [editing, setEditing] = useState(false);
  const q = useQuery({ queryKey: keys.gstOpening(firmId), queryFn: ({ signal }) => getGstOpening(signal) });
  const o = q.data;
  return (
    <Card aria-labelledby="gst-opening-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="gst-opening-title" className="text-xl font-bold">
          Opening GST credit
        </h2>
        {q.isSuccess && (
          <button type="button" className={btnOutline} onClick={() => setEditing(true)} aria-label={o ? "Edit opening GST credit" : "Set opening GST credit"}>
            {o ? "Edit" : "Set"}
          </button>
        )}
      </div>
      <p className="mt-1 text-muted-foreground">
        Unused GST credit from before you started here. Ask your CA for the figures. “GST to pay” in Summary starts from this month.
      </p>
      {q.isError ? (
        <p role="alert" className="mt-4 font-medium text-destructive">
          {errorMessage(q.error)}
        </p>
      ) : o ? (
        <p className="num mt-4 font-semibold" data-testid="gst-opening">
          1 {formatMonth(o.month)}: {TAXES.map(([k, label]) => `${label} ${formatRupees(o[k])}`).join(", ")}
        </p>
      ) : (
        o === null && <p className="mt-4">None set.</p>
      )}
      <FormDialog
        open={editing}
        title="Opening GST credit"
        description="The credit you had before this day starts. Bills before this month are not counted in GST to pay."
        onClose={() => setEditing(false)}
      >
        <OpeningForm firmId={firmId} opening={o ?? null} onDone={() => setEditing(false)} />
      </FormDialog>
    </Card>
  );
}
