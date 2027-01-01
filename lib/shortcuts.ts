// Pure rules for the keyboard shortcuts, so they can be tested without a browser.

/** Shown by the ? help, in this order. */
export const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: "F8", does: "New sale bill" },
  { keys: "F9", does: "New purchase" },
  { keys: "F6", does: "Receive payment" },
  { keys: "↓ ↑", does: "Move through a list" },
  { keys: "Enter", does: "Open the chosen row" },
  { keys: "Esc", does: "Leave the row, close a box, or go back" },
  { keys: "Alt + N", does: "New sale bill, even while typing" },
  { keys: "Ctrl + S", does: "Save the bill or purchase you are entering" },
  { keys: "Ctrl + P", does: "On a new sale bill: save and print" },
  { keys: "?", does: "Show these keys" },
];

type Press = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; repeat: boolean; isComposing: boolean };
export type Action = "sale" | "purchase" | "receive" | "help" | "down" | "up" | "back";

/** What a key press means when nobody is typing. The same key names come from Windows, Mac and Linux. */
export function actionFor(e: Press): Action | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return null;
  if (e.key === "?" && !e.repeat) return "help"; // Shift is part of typing "?"
  if (e.shiftKey) return null;
  if (e.key === "ArrowDown") return "down";
  if (e.key === "ArrowUp") return "up";
  if (e.repeat) return null; // a key held down opens one page, not ten
  if (e.key === "F8") return "sale";
  if (e.key === "F9") return "purchase";
  if (e.key === "F6") return "receive";
  if (e.key === "Escape") return "back";
  return null;
}

/** Input types that hold no typing. */
const NOT_TYPING = new Set(["checkbox", "radio", "button", "submit", "reset"]);

export function isTyping(el: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !NOT_TYPING.has(el.type ?? "text");
}
