import { CATEGORIES, type Category } from "../lib/types";
import type { RawEvent } from "./types";

/** Maps each input string to a category name. Values outside CATEGORIES are treated as "autre". */
export type Classifier = (system: string, items: string[]) => Promise<Record<string, string>>;

const TITLE_BATCH_SIZE = 100;

/** These sources always get this category, whatever their raw_category or title says. */
export const SOURCE_CATEGORY_OVERRIDES: Record<string, Category> = {
  openagenda_bibliotheques: "ateliers",
};

/** Known raw categories. null drops the event. Unknown ones go to the LLM. */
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

const CATEGORY_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois une liste JSON de catégories brutes venant de sites d'agenda. Assigne à chacune la catégorie la plus pertinente.
Réponds en JSON strict : un objet dont les clés sont les catégories brutes et les valeurs des catégories de la liste.`;

const TITLE_PROMPT = `Tu classes des événements culturels et sportifs à Rouen et ses environs.
Catégories disponibles : ${CATEGORY_LIST}.
Tu reçois une liste JSON de titres d'événements. Assigne à chacun la catégorie la plus pertinente.
Réponds en JSON strict : un objet dont les clés sont les titres et les valeurs des catégories de la liste.`;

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
  const uncategorizedTitles = unique(needsLlm.filter((e) => !e.raw_category).map((e) => e.title));

  const llmCategories: Record<string, string> = {};
  const llmTitles: Record<string, string> = {};
  if (classifier) {
    if (unknownCategories.length) {
      Object.assign(llmCategories, await classifier(CATEGORY_PROMPT, unknownCategories));
    }
    for (let i = 0; i < uncategorizedTitles.length; i += TITLE_BATCH_SIZE) {
      const batch = uncategorizedTitles.slice(i, i + TITLE_BATCH_SIZE);
      Object.assign(llmTitles, await classifier(TITLE_PROMPT, batch));
    }
  }

  const result = new Map<RawEvent, Category | null>();
  for (const e of events) {
    if (e.source in SOURCE_CATEGORY_OVERRIDES) {
      result.set(e, SOURCE_CATEGORY_OVERRIDES[e.source]);
    } else if (e.raw_category in STATIC_CATEGORY_MAPPING) {
      result.set(e, STATIC_CATEGORY_MAPPING[e.raw_category]);
    } else if (e.raw_category) {
      result.set(e, asCategory(llmCategories[e.raw_category]));
    } else {
      result.set(e, asCategory(llmTitles[e.title]));
    }
  }
  return result;
}

function asCategory(value: string | undefined): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : "autre";
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}
