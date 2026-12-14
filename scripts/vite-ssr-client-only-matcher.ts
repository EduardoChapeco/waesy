import path from "node:path";

export type SsrClientOnlyComponent = Readonly<{
  subpath: string;
  barrel?: string;
  rel?: string;
}>;

export function createSsrClientOnlyMatcher(entries: readonly SsrClientOnlyComponent[]) {
  const exactSources = new Set<string>();
  const directSuffixes = new Set<string>();
  const relativeSuffixes = new Set<string>();
  const barrelImports = new Map<string, Set<string>>();

  for (const { subpath, barrel, rel } of entries) {
    exactSources.add(`@/${subpath}`);
    directSuffixes.add(`/${subpath}`);
    directSuffixes.add(`/${subpath}.tsx`);
    relativeSuffixes.add(`/src/${subpath}`);
    relativeSuffixes.add(`/src/${subpath}.tsx`);
    relativeSuffixes.add(`/src/${subpath}.ts`);

    if (barrel && rel) {
      const barrels = barrelImports.get(rel) ?? new Set<string>();
      barrels.add(barrel);
      barrelImports.set(rel, barrels);
    }
  }

  const hasIndexedSuffix = (value: string, suffixes: ReadonlySet<string>) => {
    for (let slash = value.indexOf("/"); slash !== -1; slash = value.indexOf("/", slash + 1)) {
      if (suffixes.has(value.slice(slash))) return true;
    }
    return false;
  };

  return (source: string, importer?: string) => {
    const normalizedSource = source.replace(/\\/g, "/");
    if (exactSources.has(normalizedSource) || hasIndexedSuffix(normalizedSource, directSuffixes)) {
      return true;
    }

    const normalizedImporter = importer?.replace(/\\/g, "/");
    if (normalizedSource.startsWith(".") && normalizedImporter) {
      const resolvedRelative = path.posix.resolve(
        path.posix.dirname(normalizedImporter),
        normalizedSource,
      );
      if (hasIndexedSuffix(resolvedRelative, relativeSuffixes)) return true;
    }

    const barrels = barrelImports.get(normalizedSource);
    if (!normalizedImporter || !barrels) return false;
    for (const barrel of barrels) {
      if (normalizedImporter.endsWith(barrel)) return true;
    }
    return false;
  };
}
