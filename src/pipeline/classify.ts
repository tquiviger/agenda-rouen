import { CATEGORIES, type Category } from "../lib/types";
import type { RawEvent } from "./types";

/**
 * Returns one category name per input item, in the same order (undefined when the model skipped one).
 * Values outside CATEGORIES are treated as "autre".
 */
export type Classifier = (system: string, items: string[]) => Promise<(string | undefined)[]>;

const EVENT_BATCH_SIZE = 100;

/** Enough to tell a concert from a workshop, short enough to keep a batch of 100 cheap. */
const DESCRIPTION_CHARS = 200;

/** These sources always get this category, whatever their raw_category or title says. */
export const SOURCE_CATEGORY_OVERRIDES: Record<string, Category> = {
  openagenda_bibliotheques: "ateliers",
};

/** Known raw categories. null drops the event. Unknown ones go to the LLM. */
const STATIC_CATEGORY_MAPPING: Record<string, Category | null> = {
  "Ateliers à Rouen": "ateliers",
  "Balades à Rouen": "famille",
  "Carnaval à Rouen": "festival",
  "Chanson française à Rouen": "musique",
  "Cinéma à Rouen": "cinéma",
  "Concerts à Rouen": "musique",
  "Conférences à Rouen": null,
  "Courses à Rouen": "sport",
  "Danse à Rouen": "spectacles",
  "Electro à Rouen": "musique",
  "Expos à Rouen": "expositions",
  "Festival à Rouen": "festival",
  "Foires à Rouen": "famille",
  "Gastronomie à Rouen": null,
  "Humour à Rouen": "spectacles",
  "Lotos à Rouen": "autre",
  "Marchés à Rouen": null,
  "Matchs à Rouen": "sport",
  "Marché de Noël à Rouen": "festival",
  "Musique classique à Rouen": "musique",
  "Pop / folk à Rouen": "musique",
  "Rap à Rouen": "musique",
  "Reggae à Rouen": "musique",
  "Rock / metal à Rouen": "musique",
  "Spectacle musical à Rouen": "spectacles",
  "Théâtre à Rouen": "spectacles",
  "Visites à Rouen": "famille",
};

/**
 * Raw categories too broad to trust (JDS files workshops under "Spectacles"): their events are classified
 * like events without one.
 */
const UNINFORMATIVE_CATEGORIES = new Set(["Manifestations à Rouen", "Bien-être à Rouen", "Spectacles à Rouen"]);

const CATEGORY_LIST = CATEGORIES.join(", ");

// Mirrors the static mapping where it names a category; the LLM cannot drop, so dropped kinds get "autre".
const CATEGORY_HINTS = `Ateliers, initiations et cours, même gratuits ou pour adultes : ateliers. Théâtre, humour, impro, cirque, comédie musicale et spectacles, même jeune public : spectacles. Visites guidées, balades, jeux de société et activités parents-enfants : famille. Marchés de Noël, fêtes, feux d'artifice : festival. Soirées festives, bars, karaoké : vie-nocturne. Conférences, débats, ventes et trocs : autre. Réserve "autre" à ce qui n'entre dans aucune catégorie.`;

const CATEGORY_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois un objet JSON dont les clés sont des numéros et les valeurs des catégories brutes venant de sites d'agenda. Assigne à chacune la catégorie la plus pertinente.
Réponds en JSON strict : un objet avec les mêmes numéros comme clés et une catégorie de la liste comme valeur.`;

const EVENT_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois un objet JSON dont les clés sont des numéros et les valeurs des événements : le titre, puis le lieu, la catégorie de la source et le début de la description quand ils sont connus. Assigne à chacun la catégorie la plus pertinente.
La catégorie de la source est un indice, parfois faux : des concerts y sont rangés en Spectacle.
${CATEGORY_HINTS}
Réponds en JSON strict : un objet avec les mêmes numéros comme clés et une catégorie de la liste comme valeur.`;

/**
 * Returns the category for each raw event, or null when the event must be dropped.
 * Without a classifier, everything the static mapping cannot resolve becomes "autre".
 */
export async function categorize(
  events: RawEvent[],
  classifier: Classifier | null,
): Promise<Map<RawEvent, Category | null>> {
  const needsLlm = events.filter((e) => !(e.source in SOURCE_CATEGORY_OVERRIDES));

  const unknownCategories = unique(
    needsLlm
      .map((e) => e.raw_category)
      .filter((c) => c && !(c in STATIC_CATEGORY_MAPPING) && !UNINFORMATIVE_CATEGORIES.has(c)),
  );
  const eventItems = unique(needsLlm.filter(needsEventClassification).map(eventItem));

  const llmCategories = new Map<string, string | undefined>();
  const llmEvents = new Map<string, string | undefined>();
  if (classifier) {
    const run = async (prompt: string, items: string[], into: Map<string, string | undefined>) => {
      const answers = await classifier(prompt, items);
      items.forEach((item, i) => into.set(item, answers[i]));
      const missing = items.filter((_, i) => !answers[i]).length;
      if (missing) console.warn(`LLM left ${missing}/${items.length} items unclassified (they become "autre")`);
    };
    if (unknownCategories.length) await run(CATEGORY_PROMPT, unknownCategories, llmCategories);
    for (let i = 0; i < eventItems.length; i += EVENT_BATCH_SIZE) {
      await run(EVENT_PROMPT, eventItems.slice(i, i + EVENT_BATCH_SIZE), llmEvents);
    }
  }

  const result = new Map<RawEvent, Category | null>();
  for (const e of events) {
    if (e.source in SOURCE_CATEGORY_OVERRIDES) {
      result.set(e, SOURCE_CATEGORY_OVERRIDES[e.source]);
    } else if (needsEventClassification(e)) {
      result.set(e, asCategory(llmEvents.get(eventItem(e))));
    } else if (e.raw_category in STATIC_CATEGORY_MAPPING) {
      result.set(e, STATIC_CATEGORY_MAPPING[e.raw_category]);
    } else {
      result.set(e, asCategory(llmCategories.get(e.raw_category)));
    }
  }
  return result;
}

function needsEventClassification(e: RawEvent): boolean {
  return !e.raw_category || UNINFORMATIVE_CATEGORIES.has(e.raw_category);
}

/**
 * Also the dedup key. Keep the place: a description is often just a season tagline that alone turns
 * an exhibition into a show. JDS's day-list place, since its detail page may or may not answer.
 */
function eventItem(e: RawEvent): string {
  const location = (e.id_basis?.location ?? e.location).trim();
  let description = [...squash(e.description)].slice(0, DESCRIPTION_CHARS).join("").trim();
  if (description.toLowerCase() === squash(e.title).toLowerCase()) description = "";
  return [
    e.title,
    location && `lieu : ${location}`,
    e.category_hint && `catégorie de la source : ${e.category_hint}`,
    description && `description : ${description}`,
  ]
    .filter(Boolean)
    .join(" | ");
}

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function asCategory(value: string | undefined): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : "autre";
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
