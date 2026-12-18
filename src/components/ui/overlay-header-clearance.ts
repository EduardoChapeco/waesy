const RESPONSIVE_CLEARANCE = [
  { prefix: "sm:", cls: "sm:pr-16" },
  { prefix: "md:", cls: "md:pr-16" },
  { prefix: "lg:", cls: "lg:pr-16" },
  { prefix: "xl:", cls: "xl:pr-16" },
  { prefix: "2xl:", cls: "2xl:pr-16" },
] as const;

/**
 * Computes static Tailwind padding-right clearance classes so overlay headers
 * (SheetHeader / DialogHeader) never collide with the absolute-positioned
 * close button (`right-4 top-4 size-11`, 60px total footprint), even when
 * callers pass `p-*`, `px-*`, small `pr-*` (< 16), or responsive overrides
 * like `sm:p-6` / `sm:px-6`.
 */
export function getOverlayHeaderClearanceClasses(
  className?: string,
  options?: { skipCentered?: boolean },
): string[] {
  if (!className) return ["pr-16"];
  if (/\bsr-only\b/.test(className)) return [];
  if (options?.skipCentered && /\btext-center\b/.test(className)) return [];

  const tokens = className.trim().split(/\s+/);
  const out: string[] = [];

  const hasSafeBasePr = tokens.some((t) => {
    const m = /^pr-([0-9]+)$/.exec(t);
    return Boolean(m && Number(m[1]) >= 16);
  });
  if (!hasSafeBasePr) {
    out.push("pr-16");
  }

  const isFlexRowBetween =
    tokens.includes("flex-row") &&
    tokens.includes("justify-between") &&
    !tokens.includes("flex-nowrap");
  if (isFlexRowBetween) {
    if (!tokens.includes("flex-wrap")) {
      out.push("flex-wrap");
    }
    if (!tokens.some((t) => /^gap-/.test(t))) {
      out.push("gap-2");
    }
  }

  for (const { prefix, cls } of RESPONSIVE_CLEARANCE) {
    let touchesRightPadding = false;
    let hasSafeResponsivePr = false;

    for (const t of tokens) {
      if (!t.startsWith(prefix)) continue;
      const rest = t.slice(prefix.length);
      const prMatch = /^pr-([0-9]+)$/.exec(rest);
      if (prMatch) {
        if (Number(prMatch[1]) >= 16) {
          hasSafeResponsivePr = true;
        } else {
          touchesRightPadding = true;
        }
      } else if (/^(?:p|px)-/.test(rest)) {
        touchesRightPadding = true;
      }
    }

    if (touchesRightPadding && !hasSafeResponsivePr) {
      out.push(cls);
    }
  }

  return out;
}
