"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useConfirmLeave } from "@/components/shell/navigation-guard";
import { ReceiveDialog } from "@/components/payments/receive-payment";
import { FormDialog } from "@/components/ui/form-dialog";
import { SearchSelect } from "@/components/ui/search-select";
import { useFirmId } from "@/hooks/use-firm-id";
import { errorMessage } from "@/lib/api/client";
import { canBeBilled, listContacts } from "@/lib/api/contacts";
import { getAccount, type AccountQuery } from "@/lib/api/payments";
import { openedRow } from "@/lib/opened-row";
import { keys } from "@/lib/query";
import { SHORTCUTS, actionFor, isTyping } from "@/lib/shortcuts";
import type { Contact } from "@/lib/types";

/** The Receive payment button of a party's page: F6 there opens it for that party. */
const RECEIVE_ID = "receive-payment";

/** Moves the highlight through the rows on screen. False when the page has no rows. */
function moveRow(step: 1 | -1): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>("tr[data-row]")].filter((r) => r.checkVisibility());
  if (rows.length === 0) return false;
  const now = rows.findIndex((r) => r.contains(document.activeElement));
  const last = openedRow.last();
  // Nothing chosen yet: the row opened last, else the first (or, going up, the last).
  const start = last ? rows.findIndex((r) => r.dataset.href === last) : -1;
  const next = now >= 0 ? now + step : start >= 0 ? start : step === 1 ? 0 : rows.length - 1;
  const row = rows[Math.max(0, Math.min(rows.length - 1, next))]!;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
  return true;
}

function ReceiveFor({ firmId, contact, onClose }: { firmId: string; contact: Contact; onClose: () => void }) {
  const q: AccountQuery = { tab: "sales", sort: "newest", page: 1 };
  const account = useQuery({ queryKey: keys.account(firmId, contact.id, q), queryFn: ({ signal }) => getAccount(contact.id, q, signal), staleTime: 0 });
  const side = account.data?.asCustomer;
  // Fresh figures once; a later refresh must not wipe a half-typed form.
  if (side && account.isFetchedAfterMount) return <ReceiveDialog open onClose={onClose} firmId={firmId} contact={contact} side={side} />;
  return (
    <FormDialog open title={`Receive payment from ${contact.name}`} onClose={onClose}>
      {account.isError ? (
        <p role="alert" className="font-medium text-destructive">
          {errorMessage(account.error)}
        </p>
      ) : (
        <p role="status">Loading the account…</p>
      )}
    </FormDialog>
  );
}

/** F6 away from a party's page: which customer paid? */
function ReceiveFromAnyone({ firmId, onClose }: { firmId: string; onClose: () => void }) {
  const [contact, setContact] = useState<Contact | null>(null);
  if (contact) return <ReceiveFor firmId={firmId} contact={contact} onClose={onClose} />;
  return (
    <FormDialog open title="Receive payment" description="Who paid?" onClose={onClose}>
      {/* Room for the list of matches. */}
      <div className="min-h-96">
        <SearchSelect<Contact>
          label="Customer"
          placeholder="Search name or city"
          autoFocus
          enabled
          queryKey={(s) => keys.contactsSearch(firmId, s)}
          fetch={listContacts}
          filter={canBeBilled}
          getKey={(c) => c.id}
          getText={(c) => `${c.name}, ${c.city}`}
          renderOption={(c) => (
            <>
              <span className="font-bold">{c.name}</span> <span className="text-muted-foreground">{c.city}</span>
            </>
          )}
          onSelect={setContact}
          emptyText={(s) => (s ? `No customer matches “${s}”` : "No customers yet.")}
        />
      </div>
    </FormDialog>
  );
}

function Help({ onClose }: { onClose: () => void }) {
  return (
    <FormDialog open title="Keys" description="They work when you are not typing in a box." onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-2.5">
        {SHORTCUTS.map((s) => (
          <div key={s.keys} className="contents">
            <dt>
              <kbd className="rounded-md border border-input bg-muted px-2 py-0.5 font-sans font-semibold whitespace-nowrap">{s.keys}</kbd>
            </dt>
            <dd>{s.does}</dd>
          </div>
        ))}
      </dl>
    </FormDialog>
  );
}

/** Every keyboard shortcut of the app, mounted once in the shell. They never fire while typing or over an open dialog. */
export function Shortcuts() {
  const router = useRouter();
  const confirmLeave = useConfirmLeave();
  const firmId = useFirmId();
  const [open, setOpen] = useState<"help" | "receive" | null>(null);

  useEffect(() => {
    function go(path: string) {
      if (window.location.pathname !== path) confirmLeave(() => router.push(path));
    }
    function goBack(): boolean {
      const active = document.activeElement;
      // A row on screen only: for a moment after Enter the cursor is still on the row of the list just left.
      if (active instanceof HTMLElement && active.closest("tr[data-row]")?.checkVisibility()) {
        active.blur();
        return true;
      }
      const link = [...document.querySelectorAll<HTMLElement>("a[data-back]")].find((a) => a.checkVisibility());
      if (!link) return openedRow.goBack(router);
      link.click(); // it knows the list this page was opened from, and asks before throwing away a half-typed form
      return true;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const action = actionFor(event);
      if (!action || isTyping(document.activeElement as HTMLElement | null) || document.querySelector("dialog[open]")) return;
      let used = true;
      if (action === "sale") go("/bills/new");
      else if (action === "purchase") go("/purchases/new");
      else if (action === "help") setOpen("help");
      else if (action === "receive") {
        const button = document.getElementById(RECEIVE_ID);
        if (button) button.click();
        else setOpen("receive");
      } else if (action === "back") used = goBack();
      else used = moveRow(action === "down" ? 1 : -1);
      if (used) event.preventDefault();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router, confirmLeave]);

  const close = () => setOpen(null);
  return (
    <>
      {/* Only while open: the server draws no dialogs, and an extra one would not match its page. */}
      {open === "help" && <Help onClose={close} />}
      {open === "receive" && firmId && <ReceiveFromAnyone firmId={firmId} onClose={close} />}
    </>
  );
}
