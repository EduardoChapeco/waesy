import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createSsrClientOnlyMatcher,
  type SsrClientOnlyComponent,
} from "../../scripts/vite-ssr-client-only-matcher";

const entries: SsrClientOnlyComponent[] = [
  { subpath: "components/chat/waesy-copilot-drawer" },
  {
    subpath: "components/admin/builder/OmniAppMarketModal",
    barrel: "/components/admin/builder/index.ts",
    rel: "./OmniAppMarketModal",
  },
  {
    subpath: "components/profile/professional-resume-editor",
    barrel: "/components/profile/index.ts",
    rel: "./professional-resume-editor",
  },
  { subpath: "components/shared/dialog", barrel: "/components/shared/index.ts", rel: "./dialog" },
  {
    subpath: "components/shared/dialog",
    barrel: "/components/shared/dialog-host.tsx",
    rel: "./dialog",
  },
];

const legacyMatch = (
  source: string,
  importer: string | undefined,
  components: SsrClientOnlyComponent[],
) => {
  const normalizedSource = source.replace(/\\/g, "/");
  const normalizedImporter = importer?.replace(/\\/g, "/");
  const resolvedRelative =
    normalizedSource.startsWith(".") && normalizedImporter
      ? path.posix.resolve(path.posix.dirname(normalizedImporter), normalizedSource)
      : null;

  return components.some(
    (entry) =>
      normalizedSource === `@/${entry.subpath}` ||
      normalizedSource.endsWith(`/${entry.subpath}`) ||
      normalizedSource.endsWith(`/${entry.subpath}.tsx`) ||
      (resolvedRelative !== null &&
        (resolvedRelative.endsWith(`/src/${entry.subpath}`) ||
          resolvedRelative.endsWith(`/src/${entry.subpath}.tsx`) ||
          resolvedRelative.endsWith(`/src/${entry.subpath}.ts`))) ||
      (entry.rel &&
        entry.barrel &&
        normalizedSource === entry.rel &&
        normalizedImporter?.endsWith(entry.barrel)),
  );
};

describe("createSsrClientOnlyMatcher", () => {
  const matcher = createSsrClientOnlyMatcher(entries);
  const cases: Array<[string, string | undefined]> = [
    ["@/components/chat/waesy-copilot-drawer", undefined],
    ["/repo/src/components/chat/waesy-copilot-drawer", undefined],
    ["/repo/src/components/chat/waesy-copilot-drawer.tsx", undefined],
    ["..\\components\\chat\\waesy-copilot-drawer", "C:\\repo\\src\\routes\\page.tsx"],
    ["../components/chat/waesy-copilot-drawer", "/repo/src/routes/page.tsx"],
    ["../components/chat/waesy-copilot-drawer.ts", "/repo/src/routes/page.tsx"],
    ["./OmniAppMarketModal", "/repo/src/components/admin/builder/index.ts"],
    ["./professional-resume-editor", "/repo/src/components/profile/index.ts"],
    ["./dialog", "/repo/src/components/shared/index.ts"],
    ["./dialog", "/repo/src/components/shared/dialog-host.tsx"],
    ["/repo/src/components/chat/waesy-copilot-drawer-extra.tsx", undefined],
    ["components/chat/waesy-copilot-drawer", undefined],
    ["./unrelated-component", "/repo/src/routes/page.tsx"],
    ["@/components/chat/waesy-copilot-drawer", "/repo/src/routes/page.tsx"],
  ];

  it.each(cases)("preserves legacy resolution for %s", (source, importer) => {
    expect(matcher(source, importer)).toBe(legacyMatch(source, importer, entries));
  });
});
