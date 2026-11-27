import type { FileInfo, ResourceLink, ResourceStatus } from "@/types/project";

/**
 * Filename-based resource relinking.
 *
 * Matching is deliberately simple and explicit: only the original file name is
 * used (case-insensitively, as Windows does). A name with more than one match is
 * ambiguous and must be resolved by the user - the app never picks arbitrarily.
 */

export function resourceKey(fileName: string): string {
  return fileName.trim().toLowerCase();
}

export function buildFilenameIndex(files: FileInfo[]): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const file of files) {
    const key = resourceKey(file.name);
    const existing = index.get(key);
    if (!existing) {
      index.set(key, [file.path]);
    } else if (!existing.includes(file.path)) {
      existing.push(file.path);
    }
  }
  return index;
}

export function resolveResources(required: string[], index: Map<string, string[]>): ResourceLink[] {
  const seen = new Map<string, ResourceLink>();
  for (const fileName of required) {
    const key = resourceKey(fileName);
    if (seen.has(key)) continue;
    const matches = index.get(key) ?? [];
    const status: ResourceStatus =
      matches.length === 0 ? "missing" : matches.length === 1 ? "linked" : "ambiguous";
    seen.set(key, {
      key,
      fileName,
      status,
      matches: [...matches],
      chosen: matches.length === 1 ? matches[0] : undefined,
    });
  }
  return [...seen.values()];
}

export function chooseResource(links: ResourceLink[], key: string, path: string): ResourceLink[] {
  return links.map((link) =>
    link.key === key
      ? {
          ...link,
          chosen: path,
          manual: true,
          status: "linked",
          matches: link.matches.includes(path) ? link.matches : [...link.matches, path],
        }
      : link,
  );
}

export function clearChoice(links: ResourceLink[], key: string): ResourceLink[] {
  return links.map((link) => {
    if (link.key !== key) return link;
    if (link.matches.length === 1) {
      return { ...link, chosen: link.matches[0], manual: false, status: "linked" };
    }
    return {
      ...link,
      chosen: undefined,
      manual: false,
      status: link.matches.length === 0 ? "missing" : "ambiguous",
    };
  });
}

export interface LinkSummary {
  total: number;
  linked: number;
  missing: number;
  ambiguous: number;
  ready: boolean;
}

export function summarizeLinks(links: ResourceLink[]): LinkSummary {
  let linked = 0;
  let missing = 0;
  let ambiguous = 0;
  for (const link of links) {
    if (link.chosen) linked += 1;
    else if (link.status === "ambiguous") ambiguous += 1;
    else missing += 1;
  }
  return {
    total: links.length,
    linked,
    missing,
    ambiguous,
    ready: links.length === 0 || (missing === 0 && ambiguous === 0),
  };
}

/** Map of lower-cased file name → resolved absolute path. */
export function resolvedPathMap(links: ResourceLink[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const link of links) {
    if (link.chosen) map.set(link.key, link.chosen);
  }
  return map;
}
