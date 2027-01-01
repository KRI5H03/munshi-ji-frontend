"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Card, Field, btnPrimary } from "@/components/ui/kit";
import { changePassword } from "@/lib/api/auth";
import { errorMessage, isApiError } from "@/lib/api/client";
import { applyFieldErrors } from "@/lib/api/form-errors";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/schemas/auth";
import { replaceToken } from "@/lib/session";
import { cn } from "@/lib/utils";

const EMPTY: ChangePasswordValues = { currentPassword: "", newPassword: "", again: "" };

function PasswordForm({ onDone }: { onDone: () => void }) {
  const form = useForm<ChangePasswordValues>({ resolver: zodResolver(changePasswordSchema), defaultValues: EMPTY });
  const { errors } = form.formState;

  const save = useMutation({
    mutationFn: changePassword,
    onSuccess: ({ token }) => {
      replaceToken(token); // the old one stopped working
      onDone();
      toast.success("Password changed");
    },
    onError: (error) => {
      if (applyFieldErrors(error, form.setError, ["currentPassword", "newPassword"])) return;
      if (isApiError(error) && (error.code === "WRONG_PASSWORD" || error.code === "TOO_MANY_TRIES")) {
        form.setError("currentPassword", { message: error.message }, { shouldFocus: true });
      } else toast.error(errorMessage(error));
    },
    // The passwords are not kept in memory after the answer.
    gcTime: 0,
  });

  return (
    <form
      noValidate
      className="grid gap-5"
      onSubmit={form.handleSubmit(({ currentPassword, newPassword }) => {
        save.mutate({ currentPassword, newPassword });
      })}
    >
      <Field
        label="Current password"
        type="password"
        autoComplete="current-password"
        autoFocus
        error={errors.currentPassword?.message}
        {...form.register("currentPassword")}
      />
      <Field
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={errors.newPassword?.message}
        {...form.register("newPassword")}
      />
      <Field
        label="New password again"
        type="password"
        autoComplete="new-password"
        error={errors.again?.message}
        {...form.register("again")}
      />
      <div>
        <button type="submit" disabled={save.isPending} className={cn(btnPrimary, "h-14 px-8 text-lg")}>
          {save.isPending ? "Saving" : "Change password"}
        </button>
      </div>
    </form>
  );
}

/** For every user, owner or staff: it changes only your own password. */
export function ChangePassword() {
  const [changes, setChanges] = useState(0);
  return (
    <Card className="max-w-xl">
      {/* A new form after each change, so no typed password stays on the page. */}
      <PasswordForm key={changes} onDone={() => setChanges((n) => n + 1)} />
      {changes > 0 && (
        <p role="status" className="mt-5 rounded-lg border border-border bg-accent px-4 py-3 font-medium text-accent-foreground">
          Password changed. Your other devices are logged out.
        </p>
      )}
    </Card>
  );
}
