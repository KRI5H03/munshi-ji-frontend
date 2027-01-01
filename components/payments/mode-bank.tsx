"use client";

import { useState } from "react";
import { useBanks } from "@/components/settings/banks";
import { SelectField } from "@/components/ui/kit";
import { PAYMENT_MODES } from "@/lib/api/payments";
import type { PaymentMode } from "@/lib/types";

/**
 * Which bank a UPI, bank or cheque payment goes through. Starts on the bank that prints on bills,
 * so the usual case needs no click. `bankId` is undefined for cash and for a firm with no banks.
 */
export function useBankChoice(firmId: string, mode: PaymentMode | "") {
  const banks = useBanks(firmId).data ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const usual = banks.find((b) => b.printOnBills) ?? banks[0];
  const chosen = banks.find((b) => b.id === picked) ?? usual;
  const needed = mode !== "" && mode !== "cash" && banks.length > 0;
  return { banks, needed, value: chosen?.id ?? "", bankId: needed ? chosen?.id : undefined, setBankId: setPicked };
}

export type BankChoice = ReturnType<typeof useBankChoice>;

/** Shown only when a bank is needed. */
export function BankSelect({ choice, className }: { choice: BankChoice; className?: string }) {
  if (!choice.needed) return null;
  return (
    <SelectField label="Bank" className={className} value={choice.value} onChange={(e) => choice.setBankId(e.target.value)}>
      {choice.banks.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
          {b.accountNo ? ` (…${b.accountNo.slice(-4)})` : ""}
        </option>
      ))}
    </SelectField>
  );
}

export function ModeSelect({ value, onChange }: { value: PaymentMode; onChange: (mode: PaymentMode) => void }) {
  return (
    <SelectField label="Mode" value={value} onChange={(e) => onChange(e.target.value as PaymentMode)}>
      {PAYMENT_MODES.map((m) => (
        <option key={m.value} value={m.value}>
          {m.label}
        </option>
      ))}
    </SelectField>
  );
}
