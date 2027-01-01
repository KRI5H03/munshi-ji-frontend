import { useId } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const inputCls =
  "h-12 rounded-lg border-input bg-card px-4 text-base md:text-base transition-colors duration-150";
export const selectCls =
  "h-12 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
export const btn =
  "inline-flex h-12 items-center justify-center gap-2 rounded-lg px-5 text-base font-semibold whitespace-nowrap outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60";
export const btnPrimary = cn(btn, "bg-primary text-primary-foreground hover:bg-primary/90");
export const btnOutline = cn(btn, "border border-input bg-card text-foreground hover:bg-muted");
export const btnDanger = cn(btn, "border border-destructive/40 bg-card text-destructive hover:bg-destructive/5");

/** Slim tables: about 20 rows on a shop's screen. The row itself is the big thing to click (OpenRow). */
export const tableCls = "w-full text-left text-[15px] leading-5";
/** A small button inside a slim row. */
export const btnRow =
  "inline-flex h-6 items-center rounded-md px-2 text-sm font-semibold whitespace-nowrap text-accent-foreground outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/**
 * Top of every page: title (and a short line under it) on the left, actions on the right.
 * List pages pass their actions with the primary one last, the only filled button.
 * Create and edit pages pass `back`, a link above the title to the section's list.
 */
export function PageHeader({
  title,
  sub,
  back,
  actions,
}: {
  title: string;
  sub?: string;
  back?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      {back && <div className="mb-3">{back}</div>}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {sub && <p className="mt-1 text-lg text-muted-foreground">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
    </div>
  );
}

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-xl border border-border bg-card p-5 sm:p-6", className)} {...props} />;
}

/** The hint or error under a field, with an id the input points to (aria-describedby). */
function describedById(id: string, hint?: string, error?: string): string | undefined {
  return error ? `${id}-error` : hint ? `${id}-hint` : undefined;
}

export function FieldShell({
  label,
  htmlFor,
  hint,
  hintClassName,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  hintClassName?: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} className="mb-2 text-base font-medium">
        {label}
      </Label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="mt-2 font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className={cn("mt-2 text-muted-foreground", hintClassName)}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type FieldExtras = { label: string; hint?: string; hintClassName?: string; error?: string; inputClassName?: string };

export function Field({ label, hint, hintClassName, error, className, inputClassName, ...props }: React.ComponentProps<"input"> & FieldExtras) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={id} hint={hint} hintClassName={hintClassName} error={error} className={className}>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedById(id, hint, error)}
        className={cn(inputCls, inputClassName)}
        {...props}
      />
    </FieldShell>
  );
}

export function TextareaField({
  label,
  hint,
  error,
  className,
  inputClassName,
  ...props
}: React.ComponentProps<"textarea"> & FieldExtras) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <Textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedById(id, hint, error)}
        className={cn("min-h-24 rounded-lg bg-card px-4 py-3 text-base md:text-base", inputClassName)}
        {...props}
      />
    </FieldShell>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  inputClassName,
  children,
  ...props
}: React.ComponentProps<"select"> & FieldExtras) {
  const id = useId();
  return (
    <FieldShell label={label} htmlFor={id} hint={hint} error={error} className={className}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedById(id, hint, error)}
        className={cn(selectCls, "aria-invalid:border-destructive disabled:bg-muted disabled:text-muted-foreground", inputClassName)}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
}
