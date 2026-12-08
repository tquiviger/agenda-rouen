import type { SourceCounts } from "./types";

interface SourceLabel {
  label: string;
  /** Site hosting several of our sources: the footer groups them under its name. */
  platform?: string;
}

/** Public label of every source, under its key in the events file's `sources`. Outside src/pipeline so the page can import it. */
export const SOURCE_LABELS = {
  openagenda_metropole: { label: "Métropole Rouen Normandie", platform: "OpenAgenda" },
  openagenda_bibliotheques: { label: "Bibliothèques", platform: "OpenAgenda" },
  jds: { label: "JDS" },
} as const satisfies Record<string, SourceLabel>;

export type SourceName = keyof typeof SOURCE_LABELS;

const LIST_FORMAT = new Intl.ListFormat("fr-FR", { type: "conjunction" });

/**
 * Footer sentence naming the sources of the build, from the events file's `sources`. Keys without a label
 * (a source removed since an older file) are skipped; null when none is left.
 */
export function sourcesSentence(counts: SourceCounts): string | null {
  const inBuild = (Object.entries(SOURCE_LABELS) as [SourceName, SourceLabel][]).filter(([name]) => counts[name] !== undefined);
  if (inBuild.length === 0) return null;
  const agendasByGroup = new Map<string, string[]>();
  for (const [, { label, platform }] of inBuild) {
    if (platform) agendasByGroup.set(platform, [...(agendasByGroup.get(platform) ?? []), label]);
    else agendasByGroup.set(label, []);
  }
  const groups = [...agendasByGroup].map(([group, agendas]) => (agendas.length ? `${group} (${agendas.join(", ")})` : group));
  return `${inBuild.length > 1 ? "Sources" : "Source"} : ${LIST_FORMAT.format(groups)}.`;
}
