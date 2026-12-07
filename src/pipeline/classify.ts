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

/**
 * Known raw categories. null drops the event. Unknown ones go to the LLM. "autre" says nothing about the
 * event, so those events are classified by title and description like events without a raw category.
 */
const STATIC_CATEGORY_MAPPING: Record<string, Category | null> = {
  "Ateliers à Rouen": "ateliers",
  "Balades à Rouen": "famille",
  "Bien-être à Rouen": "autre",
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
  "Manifestations à Rouen": "autre",
  "Marchés à Rouen": null,
  "Matchs à Rouen": "sport",
  "Marché de Noël à Rouen": "festival",
  "Musique classique à Rouen": "musique",
  "Pop / folk à Rouen": "musique",
  "Rap à Rouen": "musique",
  "Reggae à Rouen": "musique",
  "Rock / metal à Rouen": "musique",
  "Spectacle musical à Rouen": "spectacles",
  "Spectacles à Rouen": "spectacles",
  "Théâtre à Rouen": "spectacles",
  "Visites à Rouen": "famille",
  "Culture & Expos": "expositions",
  "Dates majeures": "autre",
  "Sports & Compétitions": "sport",
  "Grands événements": "festival",
  "Animations & Spectacles": "spectacles",
};

const CATEGORY_LIST = CATEGORIES.join(", ");

// Mirrors the static mapping, so the LLM files JDS-style events where the mapping would.
const CATEGORY_HINTS = `Ateliers, initiations et cours, même gratuits ou pour adultes : ateliers. Visites guidées, balades, jeux de société et activités parents-enfants : famille. Marchés de Noël, fêtes, feux d'artifice : festival. Soirées festives, bars, karaoké : vie-nocturne. Conférences, débats, ventes et trocs : autre. Réserve "autre" à ce qui n'entre dans aucune catégorie.`;

const CATEGORY_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois un objet JSON dont les clés sont des numéros et les valeurs des catégories brutes venant de sites d'agenda. Assigne à chacune la catégorie la plus pertinente.
${CATEGORY_HINTS}
Réponds en JSON strict : un objet avec les mêmes numéros comme clés et une catégorie de la liste comme valeur.`;

const EVENT_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois un objet JSON dont les clés sont des numéros et les valeurs des événements : le titre, puis le lieu et le début de la description quand ils sont connus. Assigne à chacun la catégorie la plus pertinente.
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
    needsLlm.map((e) => e.raw_category).filter((c) => c && !(c in STATIC_CATEGORY_MAPPING)),
  );
  const uncategorizedItems = unique(needsLlm.filter(classifiedByEvent).map(eventItem));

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
    for (let i = 0; i < uncategorizedItems.length; i += EVENT_BATCH_SIZE) {
      await run(EVENT_PROMPT, uncategorizedItems.slice(i, i + EVENT_BATCH_SIZE), llmEvents);
    }
  }

  const result = new Map<RawEvent, Category | null>();
  for (const e of events) {
    if (e.source in SOURCE_CATEGORY_OVERRIDES) {
      result.set(e, SOURCE_CATEGORY_OVERRIDES[e.source]);
    } else if (classifiedByEvent(e)) {
      result.set(e, asCategory(llmEvents.get(eventItem(e))));
    } else if (e.raw_category in STATIC_CATEGORY_MAPPING) {
      result.set(e, STATIC_CATEGORY_MAPPING[e.raw_category]);
    } else {
      result.set(e, asCategory(llmCategories.get(e.raw_category)));
    }
  }
  return result;
}

function classifiedByEvent(e: RawEvent): boolean {
  return !e.raw_category || STATIC_CATEGORY_MAPPING[e.raw_category] === "autre";
}

/**
 * Also the dedup key: a series sharing its title, place and description is classified once.
 * The place matters: a description is often just a season's tagline ("Automne Curieux") that alone
 * turns an exhibition at the FRAC into a show.
 */
function eventItem(e: RawEvent): string {
  const location = e.location.trim();
  let description = [...e.description.replace(/\s+/g, " ").trim()].slice(0, DESCRIPTION_CHARS).join("").trim();
  if (description.toLowerCase() === e.title.trim().toLowerCase()) description = "";
  return [e.title, location && `lieu : ${location}`, description && `description : ${description}`]
    .filter(Boolean)
    .join(" | ");
}

function asCategory(value: string | undefined): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : "autre";
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
