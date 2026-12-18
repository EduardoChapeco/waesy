import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SheetHeader, SheetFooter } from "./sheet";
import { DialogHeader, DialogFooter } from "./dialog";

describe("Overlay header close-button clearance", () => {
  it("SheetHeader preserves pr-16 clearance even when callers pass px-6 or p-4", () => {
    const htmlPx = renderToStaticMarkup(
      createElement(SheetHeader, { className: "px-6 py-4 border-b" }, "Header"),
    );
    expect(htmlPx).toContain("pr-16");

    const htmlP = renderToStaticMarkup(
      createElement(SheetHeader, { className: "p-4 border-b" }, "Header"),
    );
    expect(htmlP).toContain("pr-16");
  });

  it("SheetHeader upgrades insufficient pr-* (<16) to pr-16 and respects >=16 or sr-only", () => {
    for (const small of ["pr-6", "pr-8", "pr-10", "pr-12", "pr-14"]) {
      const html = renderToStaticMarkup(
        createElement(SheetHeader, { className: `px-6 py-4 ${small}` }, "Header"),
      );
      expect(html).toContain("pr-16");
    }

    const htmlExplicit = renderToStaticMarkup(
      createElement(SheetHeader, { className: "pl-6 pr-20 py-4" }, "Header"),
    );
    expect(htmlExplicit).toContain("pr-20");
    expect(htmlExplicit).not.toContain("pr-16");

    const htmlSrOnly = renderToStaticMarkup(
      createElement(SheetHeader, { className: "sr-only" }, "Hidden"),
    );
    expect(htmlSrOnly).toContain("sr-only");
    expect(htmlSrOnly).not.toContain("pr-16");
  });

  it("DialogHeader preserves pr-16 for left-aligned headers, upgrades pr-14, and skips centered/sr-only", () => {
    const htmlDefault = renderToStaticMarkup(
      createElement(DialogHeader, { className: "px-4 py-3 flex-row justify-between" }, "Header"),
    );
    expect(htmlDefault).toContain("pr-16");

    const htmlSmallPr = renderToStaticMarkup(
      createElement(DialogHeader, { className: "px-6 pr-14 py-3" }, "Header"),
    );
    expect(htmlSmallPr).toContain("pr-16");

    const htmlCentered = renderToStaticMarkup(
      createElement(DialogHeader, { className: "text-center" }, "Centered"),
    );
    expect(htmlCentered).not.toContain("pr-16");
  });

  it("enforces responsive pr-16 when callers pass sm:p-6, sm:px-6, or sm:pr-12", () => {
    const htmlSmP = renderToStaticMarkup(
      createElement(SheetHeader, { className: "p-4 sm:p-6 border-b" }, "Header"),
    );
    expect(htmlSmP).toContain("pr-16");
    expect(htmlSmP).toContain("sm:pr-16");

    const htmlSmPx = renderToStaticMarkup(
      createElement(DialogHeader, { className: "px-4 sm:px-6 md:p-6" }, "Header"),
    );
    expect(htmlSmPx).toContain("pr-16");
    expect(htmlSmPx).toContain("sm:pr-16");
    expect(htmlSmPx).toContain("md:pr-16");

    const htmlSmSafe = renderToStaticMarkup(
      createElement(SheetHeader, { className: "p-4 sm:p-6 sm:pr-20" }, "Header"),
    );
    expect(htmlSmSafe).toContain("sm:pr-20");
    expect(htmlSmSafe).not.toContain("sm:pr-16");
  });

  it("auto-adds flex-wrap and gap-2 on flex-row justify-between overlay headers and footers", () => {
    const hdr = renderToStaticMarkup(
      createElement(SheetHeader, { className: "p-4 flex flex-row items-center justify-between" }, "Header"),
    );
    expect(hdr).toContain("pr-16");
    expect(hdr).toContain("flex-wrap");
    expect(hdr).toContain("gap-2");

    const sheetFooter = renderToStaticMarkup(createElement(SheetFooter, null, "Actions"));
    expect(sheetFooter).toContain("sm:flex-wrap");
    expect(sheetFooter).toContain("gap-2");

    const dialogFooter = renderToStaticMarkup(createElement(DialogFooter, null, "Actions"));
    expect(dialogFooter).toContain("sm:flex-wrap");
    expect(dialogFooter).toContain("gap-2");
  });
});
