import {
  Clapperboard,
  Drama,
  EighthNotes,
  type LucideIcon,
  Martini,
  Palette,
  PartyPopper,
  Scissors,
  Ticket,
  Trophy,
  Users,
} from "lucide-react";
import type { Category, Event } from "./types";

interface CategoryArt {
  Icon: LucideIcon;
  /** Dark, desaturated background tint (HSL lightness 20%), faded into surface-2 by the gradient. */
  tint: string;
  /** Light shade of the same hue, for the pictogram. */
  ink: string;
}

// Never lime: the accent stays for accents (the label keeps it).
const CATEGORY_ART: Record<Category, CategoryArt> = {
  musique: { Icon: EighthNotes, tint: "#342442", ink: "#c4a6dd" },
  spectacles: { Icon: Drama, tint: "#422429", ink: "#dda6af" },
  sport: { Icon: Trophy, tint: "#244233", ink: "#a6ddc2" },
  expositions: { Icon: Palette, tint: "#423924", ink: "#ddcda6" },
  "cinéma": { Icon: Clapperboard, tint: "#243242", ink: "#a6c0dd" },
  festival: { Icon: PartyPopper, tint: "#42243b", ink: "#dda6d0" },
  ateliers: { Icon: Scissors, tint: "#422e24", ink: "#ddb9a6" },
  famille: { Icon: Users, tint: "#244042", ink: "#a6d9dd" },
  "vie-nocturne": { Icon: Martini, tint: "#242542", ink: "#a6a8dd" },
  autre: { Icon: Ticket, tint: "#303036", ink: "#b8b8c0" },
};

export interface PlaceholderArt extends CategoryArt {
  /** Gradient direction in degrees, [0, 360). */
  angle: number;
}

/**
 * What an event without image shows instead: its category's pictogram and tint, with a gradient
 * direction drawn from its id so that two neighbours of one category differ. Pure, so server and
 * client render the same. It is not an image: cover choice keeps requiring `image_id`.
 */
export function placeholderArt(event: Pick<Event, "id" | "category">): PlaceholderArt {
  return { ...CATEGORY_ART[event.category], angle: hashAngle(event.id) };
}

// FNV-1a: ids differing in one character land far apart.
function hashAngle(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 360;
}
