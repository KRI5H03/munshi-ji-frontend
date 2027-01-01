import { describe, expect, it } from "vitest";
import { actionFor, isTyping } from "@/lib/shortcuts";

const press = (key: string, more = {}) => actionFor({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, isComposing: false, ...more });

describe("shortcuts", () => {
  it("each key has its action", () => {
    expect(["F8", "F9", "F6", "ArrowDown", "ArrowUp", "Escape"].map((k) => press(k))).toEqual(["sale", "purchase", "receive", "down", "up", "back"]);
    expect(press("?", { shiftKey: true })).toBe("help");
    expect([press("F5"), press("F12"), press("a"), press("/")]).toEqual([null, null, null, null]);
  });
  it("leaves the browser's own combinations alone, and a held key opens once", () => {
    expect([press("F6", { ctrlKey: true }), press("F6", { shiftKey: true }), press("F8", { altKey: true }), press("F8", { repeat: true })]).toEqual([null, null, null, null]);
    expect(press("ArrowDown", { repeat: true })).toBe("down");
  });
  it("knows a box you type in", () => {
    for (const type of ["text", "search", "date", "number"]) expect(isTyping({ tagName: "INPUT", type })).toBe(true);
    expect([isTyping({ tagName: "TEXTAREA" }), isTyping({ tagName: "SELECT" }), isTyping({ tagName: "DIV", isContentEditable: true })]).toEqual([true, true, true]);
    expect([isTyping({ tagName: "INPUT", type: "radio" }), isTyping({ tagName: "BUTTON" }), isTyping({ tagName: "TR" }), isTyping(null)]).toEqual([false, false, false, false]);
  });
});
