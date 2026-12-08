import type { SourceCounts } from "./types";

interface SourceLabel {
  /** Public name of the source. */
  label: string;
  /** Site hosting several of our sources: the footer groups them under its name. */
  platform?: string;
}

/**
 * Public label of every source, under its key in the events file's `sources`. Kept apart from
 * src/pipeline so the page can import it; build-data.ts only accepts sources named here.
 */
export const SOURCE_LABELS = {
  openagenda_metropole: { label: "Métropole Rouen Normandie", platform: "OpenAgenda" },
  openagenda_bibliotheques: { label: "Bibliothèques", platform: "OpenAgenda" },
  jds: { label: "JDS" },
} as const satisfies Record<string, SourceLabel>;

export type SourceName = keyof typeof SOURCE_LABELS;

const LIST = new Intl.ListFormat("fr-FR", { type: "conjunction" });

/**
 * Footer sentence naming the sources of the build, from the events file's `sources`. Keys without a label
 * (a source removed since an older file) are skipped; null when none is left.
 */
export function sourcesSentence(counts: SourceCounts): string | null {
  const built = (Object.entries(SOURCE_LABELS) as [SourceName, SourceLabel][]).filter(([name]) => counts[name] !== undefined);
  if (built.length === 0) return null;
  const groups = new Map<string, string[]>();
  for (const [, { label, platform }] of built) {
    const key = platform ?? label;
    groups.set(key, [...(groups.get(key) ?? []), ...(platform ? [label] : [])]);
  }
  const names = [...groups].map(([name, agendas]) => (agendas.length ? `${name} (${agendas.join(", ")})` : name));
  return `${built.length > 1 ? "Sources" : "Source"} : ${LIST.format(names)}.`;
}
