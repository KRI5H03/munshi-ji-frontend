"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Stops you leaving a form with unsaved changes by accident.
 * A form calls useUnsavedChanges(isDirty). While it is dirty, every GuardedLink and every
 * guarded action (like Log out) first asks "Discard changes?" in an in-page dialog.
 * Reloading or closing the tab gets the browser's own question, the only one it allows there.
 * Saving navigates with router.push, which is not guarded, so a saved form leaves freely.
 */
type Guard = {
  /** Runs `leave` at once, or after the person agrees to discard their changes. */
  confirmLeave: (leave: () => void) => void;
  /** Whether a form on the page has unsaved changes. */
  isBlocked: () => boolean;
  /**
   * `form` tells forms apart: a popup's form over a half-typed bill has its own entry, so closing the
   * popup does not unguard the bill. `onDiscard` runs if the person chooses "Discard changes".
   */
  setBlocked: (form: string, blocked: boolean, onDiscard?: () => void) => void;
};

const GuardContext = createContext<Guard | null>(null);

function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (!guard) throw new Error("NavigationGuardProvider is missing");
  return guard;
}

export function NavigationGuardProvider({ children }: { children: React.ReactNode }) {
  // A ref, not state: links read it when clicked, and typing must not re-render the shell.
  const blocked = useRef(new Map<string, (() => void) | undefined>());
  const [pending, setPending] = useState<(() => void) | null>(null);

  const guard = useMemo<Guard>(
    () => ({
      confirmLeave: (leave) => {
        if (blocked.current.size > 0) setPending(() => leave);
        else leave();
      },
      isBlocked: () => blocked.current.size > 0,
      setBlocked: (form, value, onDiscard) => {
        if (value) blocked.current.set(form, onDiscard);
        else blocked.current.delete(form);
      },
    }),
    [],
  );

  return (
    <GuardContext.Provider value={guard}>
      {children}
      <ConfirmDialog
        open={pending !== null}
        title="Discard changes?"
        keepLabel="Keep editing"
        confirmLabel="Discard changes"
        onKeep={() => setPending(null)}
        onConfirm={() => {
          const leave = pending;
          const discards = [...blocked.current.values()];
          blocked.current.clear();
          setPending(null);
          for (const onDiscard of discards) onDiscard?.();
          leave?.();
        }}
      >
        What you entered on this page has not been saved and will be lost.
      </ConfirmDialog>
    </GuardContext.Provider>
  );
}

/**
 * Call in a form with its dirty state. Cleared when the form goes away or is hidden.
 * `onDiscard` runs when the person agrees to throw the changes away, so the form can start fresh.
 */
export function useUnsavedChanges(isDirty: boolean, onDiscard?: () => void) {
  const { setBlocked } = useGuard();
  const form = useId();
  const discard = useRef(onDiscard);
  useEffect(() => {
    discard.current = onDiscard;
  });

  useEffect(() => {
    setBlocked(form, isDirty, () => discard.current?.());
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      setBlocked(form, false);
    };
  }, [form, isDirty, setBlocked]);
}

/** For buttons that leave the page, like Log out. */
export function useConfirmLeave() {
  return useGuard().confirmLeave;
}

/**
 * A Link that asks before leaving a form with unsaved changes. Use it for every link in the app shell and forms.
 * `leave` may take the person somewhere better than `href` (Back: to the list they came from); it says if it did.
 */
export function GuardedLink({ onNavigate, leave, ...props }: React.ComponentProps<typeof Link> & { leave?: () => boolean }) {
  const router = useRouter();
  const { confirmLeave, isBlocked } = useGuard();
  const href = typeof props.href === "string" ? props.href : (props.href.pathname ?? "/");

  const handleNavigate = useCallback(
    (event: { preventDefault: () => void }) => {
      onNavigate?.(event);
      if (!isBlocked()) {
        if (leave?.()) event.preventDefault();
        return;
      }
      event.preventDefault();
      confirmLeave(() => {
        if (leave?.()) return;
        if (props.replace) router.replace(href);
        else router.push(href);
      });
    },
    [onNavigate, leave, isBlocked, confirmLeave, router, href, props.replace],
  );

  return <Link {...props} onNavigate={handleNavigate} />;
}
