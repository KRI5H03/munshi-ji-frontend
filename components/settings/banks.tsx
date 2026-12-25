"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormDialog } from "@/components/ui/form-dialog";
import { Card, Field, btnOutline, btnPrimary } from "@/components/ui/kit";
import { createBank, deleteBank, listBanks, updateBank, type BankBody } from "@/lib/api/banks";
import { errorMessage } from "@/lib/api/client";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { keys } from "@/lib/query";
import type { Bank } from "@/lib/types";

const digits = (v: string) => v.replace(/\s/g, "");

const bankSchema = z.object({
  name: z.string().trim().min(1, "Enter the bank name").max(100, "At most 100 characters"),
  branch: z.string().trim().max(100, "At most 100 characters"),
  accountNo: z.string().refine((v) => /^(\d{9,18})?$/.test(digits(v)), "Account no. is 9 to 18 digits"),
  ifsc: z.string().refine((v) => /^([A-Z]{4}0[A-Z0-9]{6})?$/.test(v.trim().toUpperCase()), "An IFSC looks like SBIN0001234"),
});

export function useBanks(firmId: string) {
  return useQuery({ queryKey: keys.banks(firmId), queryFn: ({ signal }) => listBanks(signal), staleTime: 5 * 60_000 });
}

function useRefreshBanks(firmId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: keys.banks(firmId) });
    // Bills print the bank from the firm's profile.
    void queryClient.invalidateQueries({ queryKey: keys.profile(firmId) });
  };
}

function BankForm({ firmId, bank, onDone }: { firmId: string; bank: Bank | null; onDone: () => void }) {
  const refresh = useRefreshBanks(firmId);
  const { register, handleSubmit, setError, formState } = useForm<BankBody>({
    resolver: zodResolver(bankSchema),
    defaultValues: { name: bank?.name ?? "", branch: bank?.branch ?? "", accountNo: bank?.accountNo ?? "", ifsc: bank?.ifsc ?? "" },
  });
  const { errors } = formState;
  const save = useMutation({
    mutationFn: (v: BankBody) => {
      const body = { name: v.name.trim(), branch: v.branch.trim(), accountNo: digits(v.accountNo), ifsc: v.ifsc.trim().toUpperCase() };
      return bank ? updateBank(bank.id, body) : createBank(body);
    },
    onSuccess: (b) => {
      refresh();
      toast.success(`${b.name} saved`);
      onDone();
    },
    onError: (error) => {
      if (!applyFieldErrors(error, setError, ["name", "branch", "accountNo", "ifsc"])) toast.error(errorMessage(error));
    },
  });
  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4 sm:grid-cols-2">
      <Field label="Bank name" autoComplete="off" data-autofocus error={errors.name?.message} {...register("name")} />
      <Field label="Branch (optional)" autoComplete="off" error={errors.branch?.message} {...register("branch")} />
      <Field
        label="Account no. (optional)"
        inputMode="numeric"
        autoComplete="off"
        inputClassName="num"
        error={errors.accountNo?.message}
        {...register("accountNo")}
      />
      <Field
        label="IFSC (optional)"
        autoComplete="off"
        spellCheck={false}
        maxLength={11}
        inputClassName="num uppercase"
        error={errors.ifsc?.message}
        {...register("ifsc")}
      />
      <div className="flex justify-end gap-3 sm:col-span-2">
        <button type="button" className={btnOutline} disabled={save.isPending} onClick={onDone}>
          Close
        </button>
        <button type="submit" className={btnPrimary} disabled={save.isPending}>
          {save.isPending ? "Saving" : "Save bank"}
        </button>
      </div>
    </form>
  );
}

/** Firm settings: the firm's banks. One prints on bills; UPI, bank and cheque payments pick from the list. */
export function BanksCard({ firmId, canEdit }: { firmId: string; canEdit: boolean }) {
  const banks = useBanks(firmId);
  const refresh = useRefreshBanks(firmId);
  const [editing, setEditing] = useState<Bank | "new" | null>(null);
  const [removing, setRemoving] = useState<Bank | null>(null);
  const print = useMutation({
    mutationFn: (b: Bank) => updateBank(b.id, { printOnBills: true }),
    onSuccess: (b) => {
      refresh();
      toast.success(`${b.name} now prints on bills`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (b: Bank) => deleteBank(b.id),
    onSuccess: () => {
      refresh();
      toast.success("Bank removed");
    },
    onError: (error) => toast.error(errorMessage(error)),
    onSettled: () => setRemoving(null),
  });
  const small = "h-9 rounded-md px-3 font-semibold hover:bg-muted disabled:opacity-50";
  return (
    <Card aria-labelledby="banks-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="banks-title" className="text-xl font-bold">
          Banks
        </h2>
        {canEdit && (
          <button type="button" className={btnOutline} onClick={() => setEditing("new")}>
            <Plus className="size-5" aria-hidden />
            Add bank
          </button>
        )}
      </div>
      <p className="mt-1 text-muted-foreground">UPI, bank and cheque payments pick one of these. One prints on every bill.</p>
      {banks.isError ? (
        <p role="alert" className="mt-4 font-medium text-destructive">
          {errorMessage(banks.error)}
        </p>
      ) : banks.data?.length === 0 ? (
        <p className="mt-4">No banks yet.</p>
      ) : (
        <ul aria-label="Banks" className="mt-4 divide-y divide-border">
          {banks.data?.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-bold">
                  {b.name}
                  {b.printOnBills && <span className="ml-2 rounded-md bg-accent px-2 text-sm font-semibold text-accent-foreground">Prints on bills</span>}
                </p>
                <p className="num text-muted-foreground">
                  {[b.branch, b.accountNo && `A/c ${b.accountNo}`, b.ifsc].filter(Boolean).join(", ")}
                </p>
              </div>
              {canEdit && (
                <div className="flex gap-1">
                  {!b.printOnBills && (
                    <button type="button" className={small} disabled={print.isPending} onClick={() => print.mutate(b)} aria-label={`Print ${b.name} on bills`}>
                      Print on bills
                    </button>
                  )}
                  <button type="button" className={small} onClick={() => setEditing(b)} aria-label={`Edit ${b.name}`}>
                    Edit
                  </button>
                  <button type="button" className={`${small} text-destructive`} onClick={() => setRemoving(b)} aria-label={`Remove ${b.name}`}>
                    Remove
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormDialog open={editing !== null} title={editing === "new" ? "Add bank" : "Edit bank"} onClose={() => setEditing(null)}>
        {editing && <BankForm firmId={firmId} bank={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </FormDialog>
      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? "bank"}?`}
        keepLabel="Keep"
        confirmLabel={remove.isPending ? "Removing" : "Remove"}
        busy={remove.isPending}
        onKeep={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      >
        New payments can no longer pick it. Old payments keep its name.
      </ConfirmDialog>
    </Card>
  );
}
