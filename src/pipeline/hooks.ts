import { createHash } from "node:crypto";
import { buildTab, NO_FILTERS, TABS } from "../lib/agenda";
import { addDays } from "../lib/dates";
import { comparable, HOOK_MAX_WORDS, squash } from "../lib/hook";
import { CATEGORIES, type Event } from "../lib/types";
import type { Classifier } from "./classify";

/** `key` is the `descriptionKey` the hook was written from. */
export interface PublishedHook {
  hook: string;
  key: string;
}

/** Hooks of the production deployment, by event id. */
export type PublishedHooks = Map<string, PublishedHook>;

/** Same contract as the classifier (items in, one answer per item out), used to write rather than classify. */
export type HookWriter = Classifier;

/**
 * Days from the build day whose featured events get a hook. The page is rebuilt daily, but a failed build
 * keeps the previous one online for days; an event entering this range keeps its hook until it is past.
 */
export const FEATURED_DAYS = 7;

/** Times of day the page is seen at: as events end, later ones move into the carousel ("" = nothing over). */
const FEATURED_TIMES = ["", "12:00", "18:00", "21:00"];

/**
 * One Gemini request per build, whatever the count (free tier: requests per day are the limit, not tokens).
 * About 100 tokens per event. A first build without published hooks needs about 130; the rest waits a day.
 */
export const MAX_HOOKS_PER_BUILD = 150;

/** Under this, a description ("Visite guidée") has no fact for a hook. */
const MIN_DESCRIPTION_WORDS = 6;
/** Sources give 200 at most today: a guard on the request size should one start sending full texts. */
const MAX_DESCRIPTION_CHARS = 500;
/** 15 words of normal length fit; catches an answer made of a few run-together words or a URL. */
const MAX_HOOK_CHARS = 140;

const HOOK_PROMPT = `Tu écris des accroches éditoriales pour un agenda des sorties à Rouen.
Tu reçois un objet JSON dont les clés sont des numéros et les valeurs des événements : le titre, puis la description.
Pour chacun, écris une seule phrase d'accroche en français, de ${HOOK_MAX_WORDS} mots au maximum.
Utilise uniquement les faits de la description. N'invente rien : aucun nom, date, prix, lieu ou qualité qu'elle ne mentionne pas.
Ne recopie pas le titre. Pas d'emoji, pas de point d'exclamation, pas de guillemets, pas de tiret cadratin.
Si la description ne permet pas d'écrire une accroche fidèle, réponds par une chaîne vide.
Réponds en JSON strict : un objet avec les mêmes numéros comme clés et l'accroche comme valeur.`;

export const descriptionKey = (description: string): string =>
  createHash("sha256").update(squash(description)).digest("hex").slice(0, 8);

/** The hook as published, or null when it breaks a rule of the prompt (the card then falls back on the description). */
export function validHook(text: string, title: string): string | null {
  const hook = text.trim().replace(/^["«“]\s*/u, "").replace(/\s*["»”]$/u, "");
  if (!hook || /[\n!—]|\p{Extended_Pictographic}/u.test(hook)) return null;
  // A sentence end followed by more text: two sentences.
  if (/[.?…]\s+\S/u.test(hook)) return null;
  if (hook.length > MAX_HOOK_CHARS || hook.split(/\s+/).length > HOOK_MAX_WORDS) return null;
  if (comparable(hook) === comparable(title)) return null;
  return hook;
}

/**
 * Events that can be featured (hero or carousel) on one of the next FEATURED_DAYS days at one of FEATURED_TIMES,
 * in any period tab, without filter, with one category, and with or without "Gratuit": soonest first.
 * Sector and search are left out (they would take in most events); a card featured only then shows the
 * description fallback.
 */
export function featuredIds(events: Event[], today: string): string[] {
  const ids = new Set<string>();
  for (let d = 0; d < FEATURED_DAYS; d++) {
    for (const time of FEATURED_TIMES) {
      for (const free of [false, true]) {
        for (const category of [null, ...CATEGORIES]) {
          for (const { value } of TABS) {
            const { featured } = buildTab(events, value, { ...NO_FILTERS, category, free }, addDays(today, d), time);
            for (const e of featured) ids.add(e.id);
          }
        }
      }
    }
  }
  return [...ids];
}

/**
 * Gives a hook to the events `featuredIds` returns: the published one while their description is unchanged,
 * else one written by `write` in a single request. Never throws: a failed or invalid answer leaves the event
 * without hook (warned), and its card shows the start of its description.
 */
export async function withHooks(
  events: Event[],
  write: HookWriter | null,
  published: PublishedHooks,
  today: string,
): Promise<Event[]> {
  const byId = new Map(events.map((e) => [e.id, e]));
  const hooks: PublishedHooks = new Map();
  const toWrite: Event[] = [];
  for (const id of featuredIds(events, today)) {
    const e = byId.get(id)!;
    const key = descriptionKey(e.description);
    const previous = published.get(id);
    if (previous?.key === key && validHook(previous.hook, e.title)) hooks.set(id, previous);
    else if (hasFacts(e)) toWrite.push(e);
  }
  const reused = hooks.size;

  const batch = toWrite.slice(0, MAX_HOOKS_PER_BUILD);
  if (toWrite.length > batch.length) {
    console.warn(`Hooks: ${toWrite.length - batch.length} events over the limit of ${MAX_HOOKS_PER_BUILD}, left for the next build`);
  }
  if (write && batch.length) {
    try {
      const answers = await write(HOOK_PROMPT, batch.map(hookItem));
      let invalid = 0;
      batch.forEach((e, i) => {
        const hook = validHook(answers[i] ?? "", e.title);
        if (hook) hooks.set(e.id, { hook, key: descriptionKey(e.description) });
        else invalid++;
      });
      if (invalid) console.warn(`Hooks: ${invalid}/${batch.length} answers missing or invalid (description fallback shown)`);
    } catch (err) {
      console.warn(`Hooks: generation failed (description fallback shown): ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`Hooks: ${hooks.size} events, ${reused} reused from production, ${hooks.size - reused} written`);

  return events.map((e) => {
    const h = hooks.get(e.id);
    return h ? { ...e, hook: h.hook, hook_key: h.key } : e;
  });
}

function hasFacts(e: Event): boolean {
  const description = squash(e.description);
  return description.split(" ").length >= MIN_DESCRIPTION_WORDS && comparable(description) !== comparable(e.title);
}

function hookItem(e: Event): string {
  return `titre : ${e.title} | description : ${[...squash(e.description)].slice(0, MAX_DESCRIPTION_CHARS).join("")}`;
}
