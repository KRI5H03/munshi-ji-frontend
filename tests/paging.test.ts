import { describe, expect, it } from "vitest";
import { PAGE_SIZE, pageFromUrl, pageNumbers, showingText } from "@/lib/paging";

describe("pageNumbers", () => {
  it("shows every page when there are 7 or fewer", () => {
    expect(pageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("page 1 of 12: 1 2 3 4 … 12", () => {
    expect(pageNumbers(1, 12)).toEqual([1, 2, 3, 4, null, 12]);
  });
  it("page 6 of 12: 1 2 … 5 6 7 … 12", () => {
    expect(pageNumbers(6, 12)).toEqual([1, 2, null, 5, 6, 7, null, 12]);
  });
  it("page 12 of 12: 1 2 … 9 10 11 12", () => {
    expect(pageNumbers(12, 12)).toEqual([1, 2, null, 9, 10, 11, 12]);
  });
});

describe("showingText", () => {
  it("page 2 of 20 out of 5,653", () => {
    expect(showingText({ page: 2, pageSize: PAGE_SIZE, total: 5653 })).toBe("Showing 21–40 of 5,653");
  });
  it("last page stops at the total", () => {
    expect(showingText({ page: 283, pageSize: PAGE_SIZE, total: 5653 })).toBe("Showing 5,641–5,653 of 5,653");
  });
  it("uses Indian grouping for lakhs", () => {
    expect(showingText({ page: 1, pageSize: PAGE_SIZE, total: 125000 })).toBe("Showing 1–20 of 1,25,000");
  });
});

describe("pageFromUrl", () => {
  it("reads a page; anything odd is page 1", () => {
    expect([pageFromUrl("3"), pageFromUrl(null), pageFromUrl("0"), pageFromUrl("-2"), pageFromUrl("abc")]).toEqual([3, 1, 1, 1, 1]);
  });
});
