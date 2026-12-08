import { createHash } from "node:crypto";
import { EVENT_ID_LENGTH, type Booking, type Category, type Located, type Session } from "../lib/types";
import { searchText } from "../lib/text";
import { webUrl } from "../lib/web-url";
import { SOURCE_CATEGORY_OVERRIDES } from "./classify";
import { locatedFields } from "./places";
import type { MergedEvent, RawEvent } from "./types";

/**
 * Dedups events across sources, merging their URLs and sources. Two entries are the same event when
 * their normalized titles are equal and either both are on the same single day, or their date ranges
 * overlap, share a start or an end, and their locations do not contradict each other (two
 * "Marché de Noël" ending the same day in Rouen and Elbeuf stay apart). A single-day entry also
 * matches a non-continuous entry whose sessions include that day, when locations are compatible;
 * a group holding such an entry is joined only by matching that entry. A title extended by a subtitle
 * also matches, on the same day and place: see `titleKeys`.
 *
 * A group is dropped only if every entry in it has a dropped category. The kept entry is the first
 * non-dropped one from an overridden source, else the one with the richest `keyText`. The event takes the richest
 * description of its non-dropped entries, whichever one has it.
 *
 * Then series (one announcement per date) become one event with sessions: see `groupSeries`.
 */
export function mergeEvents(raw: RawEvent[], categories: Map<RawEvent, Category | null>): MergedEvent[] {
  const priority = (e: RawEvent) => (e.source in SOURCE_CATEGORY_OVERRIDES ? 0 : 1);
  const sorted = [...raw].sort((a, b) => priority(a) - priority(b) || keyText(b).length - keyText(a).length);

  // Events with sessions start the groups, so cards for different session days all join theirs.
  const groupingOrder = [...sorted].sort((a, b) => Number(hasSessionDays(b)) - Number(hasSessionDays(a)));

  const keys = titleKeys(raw);
  const groupsByTitle = new Map<string, RawEvent[][]>();
  for (const e of groupingOrder) {
    const title = keys.get(e) ?? normalize(e.title);
    const groups = groupsByTitle.get(title) ?? [];
    // A group with sessions is joined only through them, so a city-only entry cannot chain two productions.
    const group = groups.find((g) => {
      const anchor = g.find(hasSessionDays);
      return anchor ? sameEvent(e, anchor) : g.some((other) => sameEvent(e, other));
    });
    if (group) group.push(e);
    else groups.push([e]);
    groupsByTitle.set(title, groups);
  }

  const merged: Keyed[] = [];
  const rank = new Map(sorted.map((e, i) => [e, i]));
  for (const unordered of [...groupsByTitle.values()].flat()) {
    const group = unordered.sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
    const kept = group.find((e) => categories.get(e) !== null);
    if (!kept) continue;
    // `kept` is the first non-dropped entry, so it wins ties.
    const described = richest(group.filter((e) => categories.get(e) !== null), (e) => e.description);
    merged.push({ event: toEvent(kept, group, categories.get(kept) ?? "autre", described), keyText: keyText(kept) });
  }
  return groupSeries(merged).sort((a, b) => a.date_start.localeCompare(b.date_start) || a.title.localeCompare(b.title, "fr"));
}

/**
 * Ranks entries and keys series: a source's summary, never the longer text that replaced it as description, so that
 * text changes no id, place, time, series or series title.
 */
const keyText = (e: RawEvent) => e.summary ?? e.description;

/** A merged event with the `keyText` of its kept entry. */
interface Keyed {
  event: MergedEvent;
  keyText: string;
}

/** The description of `e`, and the summary it replaced when it does not contain it, so search still finds it. */
function describedBy(e: { description: string; summary?: string }): { description: string; summary?: string } {
  const { description, summary } = e;
  return summary && !searchText(description).includes(searchText(summary)) ? { description, summary } : { description };
}

/** The first entry with the longest `text`. */
const richest = <T,>(entries: T[], text: (e: T) => string): T =>
  entries.reduce((best, e) => (text(e).length > text(best).length ? e : best));

function toEvent(kept: RawEvent, group: RawEvent[], category: Category, described: RawEvent): MergedEvent {
  const withImage = [kept, ...group].find((e) => e.image_url);
  // Only OpenAgenda lists sessions: its entry gives them, whichever entry is kept.
  const withSessions = [kept, ...group].find((e) => e.sessions);
  // A card for one session day gives only its text: it must not change the id (ICS UID), place or time.
  const identity = withSessions && isSessionDayOf(kept, withSessions) ? withSessions : kept;
  // Longer titles only come from `titleKeys`: the subtitled entry gives the title, and the id unless an event
  // with sessions gives it. Smallest id among subtitled entries, so it does not depend on which one is kept.
  const titleLength = (e: RawEvent) => normalize(e.title).length;
  const longest = Math.max(...group.map(titleLength));
  const subtitled = group.filter((e) => titleLength(e) === longest);
  const title = titleLength(kept) === longest ? kept.title : subtitled[0].title;
  const id =
    hasSessionDays(identity) || subtitled.length === group.length ? eventId(identity) : subtitled.map(eventId).sort()[0];
  const dateStart = group.reduce((min, e) => (e.date_start < min ? e.date_start : min), kept.date_start);
  // The kept entry may cover fewer days than another source (e.g. remaining sessions).
  const lastEnd = group.reduce((max, e) => (endOf(e) > max ? endOf(e) : max), endOf(kept));
  // A JDS card without street address: an entry with a position (OpenAgenda) gives the whole place, kept consistent.
  const place = (!hasStreetAddress(identity) && group.find((e) => e.lat !== undefined && hasStreetAddress(e))) || identity;
  return {
    id,
    title,
    ...describedBy(described),
    date_start: dateStart,
    date_end: lastEnd === dateStart ? kept.date_end : lastEnd,
    time: identity.time,
    location: place.location,
    address: place.address,
    ...positionAt(place.location, [place, ...group]),
    category,
    urls: unique([kept, ...group].map((e) => webUrl(e.url)).filter(Boolean)),
    ...imageOf(withImage),
    sources: unique([kept, ...group].map((e) => e.source)),
    ...freeField(group),
    ...priceAndBooking([kept, ...group]),
    ...(withSessions
      ? { sessions: withSessions.sessions, sessions_until: withSessions.sessions_until, continuous: withSessions.continuous }
      : {}),
  };
}

/**
 * Events sharing their normalized title and the first words of their `keyText` are one series,
 * wherever each date takes place. Only single-day events and events with sessions, with a
 * `keyText` and a place, join one: continuous events and date ranges stay as they are.
 */
function groupSeries(merged: Keyed[]): MergedEvent[] {
  const byKey = new Map<string, Keyed[]>();
  const result: MergedEvent[] = [];
  for (const keyed of merged) {
    const { event: e, keyText } = keyed;
    // Without a `keyText`, a title (often with just a city on JDS) is too weak a match.
    const canJoinSeries =
      (hasSessionDays(e) || (isSingleDay(e) && !e.continuous)) && !!normalize(keyText) && !!normalize(e.location);
    if (!canJoinSeries) {
      result.push(e);
      continue;
    }
    const key = seriesKey(e.title, keyText);
    byKey.set(key, [...(byKey.get(key) ?? []), keyed]);
  }
  for (const [key, members] of byKey) result.push(members.length > 1 ? toSeries(key, members) : members[0].event);
  return result;
}

const KEY_TEXT_START_WORDS = 10;

// JDS cuts its excerpts at varying lengths, so only the start of the `keyText` is compared.
const seriesKey = (title: string, keyText: string) =>
  [normalize(title), normalize(keyText).split(" ").slice(0, KEY_TEXT_START_WORDS).join(" ")].join("|");

function toSeries(key: string, members: Keyed[]): MergedEvent {
  const keyedByDate = [...members].sort(
    ({ event: a }, { event: b }) => a.date_start.localeCompare(b.date_start) || a.time.localeCompare(b.time),
  );
  const byDate = keyedByDate.map((m) => m.event);
  // A place without address is usually a JDS card whose detail page failed or gave none, often just the city: it never gives the event its place or links.
  const isVague = (e: MergedEvent) => !e.address && byDate.some((other) => other.address);
  const first = byDate.find((e) => !isVague(e)) ?? byDate[0];
  const dateStart = byDate[0].date_start;
  // Gives the title (in the page path), category and image; the text comes from the richest description.
  const { event: lead } = richest(keyedByDate, (m) => m.keyText);
  const placed = (some: MergedEvent[]) => some.flatMap((e) => sessionsOf(e).map((s) => withPlace(s, e, first, byDate)));
  const precise = placed(byDate.filter((e) => !isVague(e)));
  const preciseSlots = new Set(precise.map((s) => `${s.date} ${s.start}`));
  const vague = placed(byDate.filter(isVague)).filter((s) => !preciseSlots.has(`${s.date} ${s.start}`));
  const sessions = uniqueSessions([...precise, ...vague], first.location);
  const lastEnd = byDate.reduce((max, e) => (endOf(e) > max ? endOf(e) : max), endOf(first));
  const sessionsUntil = byDate.map((e) => e.sessions_until ?? "").sort().at(-1);
  return {
    id: seriesId(key, byDate),
    title: lead.title,
    ...describedBy(richest(byDate, (e) => e.description)),
    date_start: dateStart,
    date_end: lastEnd === dateStart ? null : lastEnd,
    time: first.time,
    location: first.location,
    address: first.address,
    ...positionAt(first.location, byDate),
    category: lead.category,
    urls: first.urls,
    ...imageOf([lead, ...byDate].find((e) => e.image_url)),
    sources: unique(byDate.flatMap((e) => e.sources)),
    ...freeField(byDate),
    ...priceAndBooking([lead, ...byDate]),
    sessions,
    ...(sessionsUntil ? { sessions_until: sessionsUntil } : {}),
    // A source publishing one announcement per date describes separate dates, whatever their number.
    continuous: false,
  };
}

/** A session of `member` carries the member's place only when it is not the event's (that of `first`), address aside. */
function withPlace(s: Session, member: MergedEvent, first: MergedEvent, members: MergedEvent[]): Session {
  if (normalize(member.location) === normalize(first.location)) return s;
  return { ...s, location: member.location, address: member.address, ...positionAt(member.location, [member, ...members]) };
}

/** "76000 Rouen" or "" is no street address. */
const hasStreetAddress = (e: RawEvent) => !!e.address && !/^\s*\d{5}\s+[^\d,]+$/.test(e.address);

/**
 * Position and sector of the place `location`, each from the first entry there that has it: entries elsewhere are
 * ignored, so a place never gets another's position.
 */
function positionAt(location: string, entries: (Located & { location: string })[]): Located {
  const there = entries.filter((e) => normalize(e.location) === normalize(location));
  const withPosition = there.find((e) => e.lat !== undefined);
  return locatedFields({ lat: withPosition?.lat, lng: withPosition?.lng, sector: there.find((e) => e.sector)?.sector });
}

/**
 * Id policy (the id is the ICS UID): it must not change between builds because the window moves, a date
 * joins or leaves, or another source wins the text. Events outside series keep `eventId`. A series
 * takes the id of its event with sessions over several days, which a card joining it must not change,
 * else hashes its key (title and start of `keyText`, never a source's long text): no dates, no place, since the first date and
 * its place change as dates leave the window. A series that drops to one date takes that
 * date's own id again, and one with several events with sessions (one per place) takes the smallest
 * of their ids, which changes when that event leaves: unavoidable without keeping state between builds.
 */
function seriesId(key: string, byDate: MergedEvent[]): string {
  // The smallest id, not the earliest: the earliest changes as the window moves when there are several places.
  const [anchorId] = byDate.filter((e) => hasSessionDays(e) && !isSingleDay(e)).map((e) => e.id).sort();
  if (anchorId) return anchorId;
  return shortHash(`series|${key}`);
}

/** An announcement without sessions (JDS) is one session on its day, with its time if known. */
const sessionsOf = (e: MergedEvent): Session[] => e.sessions ?? [{ date: e.date_start, start: e.time, end: "" }];

/**
 * One session per day, start and place; a day known with a time drops its untimed duplicates, whose
 * place is often just a city (JDS).
 */
function uniqueSessions(sessions: Session[], eventLocation: string): Session[] {
  const timedDays = new Set(sessions.filter((s) => s.start).map((s) => s.date));
  const byKey = new Map(
    sessions
      .filter((s) => s.start || !timedDays.has(s.date))
      .map((s) => [`${s.date} ${s.start} ${normalize(s.location ?? eventLocation)}`, s]),
  );
  return [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/** The image of `e` with its own credit: a credit never comes with another entry's image. */
function imageOf(e: Pick<RawEvent, "image_url" | "image_credit"> | undefined): Pick<RawEvent, "image_url" | "image_credit"> {
  return { image_url: e?.image_url ?? "", ...(e?.image_credit ? { image_credit: e.image_credit } : {}) };
}

/**
 * The price, and each part of the booking, from the first entry that gives it, like the image: entries come kept (or
 * lead) first. Parts apart, so a kept entry with only a phone still gets another source's booking link.
 */
function priceAndBooking(entries: Pick<RawEvent, "price" | "booking">[]): Pick<RawEvent, "price" | "booking"> {
  const price = entries.find((e) => e.price)?.price;
  const booking: Booking = {};
  for (const key of ["url", "phone", "email"] as const) {
    const value = entries.find((e) => e.booking?.[key])?.booking?.[key];
    if (value) booking[key] = value;
  }
  return { ...(price ? { price } : {}), ...(Object.keys(booking).length ? { booking } : {}) };
}

/** What the entries that say it agree on; absent when they disagree or none says it. */
function freeField(entries: { free?: boolean }[]): { free?: boolean } {
  const known = unique(entries.flatMap((e) => (e.free === undefined ? [] : [e.free])));
  return known.length === 1 ? { free: known[0] } : {};
}

const unique = <T,>(values: T[]) => [...new Set(values)];
type Dated = Pick<RawEvent, "date_start" | "date_end">;
const endOf = (e: Dated) => e.date_end ?? e.date_start;
const isSingleDay = (e: Dated) => endOf(e) === e.date_start;

/**
 * The normalized title each entry is grouped under: its own, unless exactly one other title extends it with a
 * subtitle ("Comptines signées" and "Comptines signées : comptines en langue des signes française") on its day,
 * at its place and time. Anything ambiguous stays apart: two subtitles, a short entry without a venue and an
 * address (a city-only card would bridge two venues), or a card on a session day of its same-titled event.
 */
function titleKeys(raw: RawEvent[]): Map<RawEvent, string> {
  const keys = new Map(raw.map((e) => [e, normalize(e.title)]));
  for (const short of raw.filter((e) => isSingleDay(e) && e.address && venueWords(e).length)) {
    const longer = unique(raw.filter((long) => extendsTitle(long, short)).map((long) => normalize(long.title)));
    if (longer.length !== 1) continue;
    if (raw.some((o) => o !== short && isSessionDayOf(short, o) && normalize(o.title) === keys.get(short))) continue;
    keys.set(short, longer[0]);
  }
  return keys;
}

/** The time of `e` on `day`: that day's session start when it has sessions. */
const timeOn = (e: RawEvent, day: string) => e.sessions?.find((s) => s.date === day)?.start ?? e.time;

// Cheapest checks first: this runs on every pair of entries.
function extendsTitle(long: RawEvent, short: RawEvent): boolean {
  const day = short.date_start;
  if (!(isSingleDay(long) ? long.date_start === day : isSessionDayOf(short, long))) return false;
  const [a, b] = [timeOn(long, day), short.time];
  return (!a || !b || a === b) && isSubtitled(long.title, short.title) && venueWords(long).length > 0 && samePlace(long, short);
}

// Dashes only with spaces around them: "Rouen–Paris" or "Aretha-Franklin" are one name.
const SUBTITLE_SEPARATOR = /\s*(?:[:|(]|\s[-–—]\s)/g;
const MIN_TITLE_WORDS = 2;

/**
 * "Title : subtitle", "Title - subtitle" or "Title (subtitle)". The title needs two words of 3+ characters, so a
 * generic "Concert" never absorbs "Concert : Trio Esquisse".
 */
export function isSubtitled(long: string, short: string): boolean {
  const title = normalize(short);
  if (title.split(" ").filter((w) => w.length >= 3).length < MIN_TITLE_WORDS) return false;
  return [...long.matchAll(SUBTITLE_SEPARATOR)].some(
    (m) => normalize(long.slice(0, m.index)) === title && !!normalize(long.slice(m.index)),
  );
}

function sameEvent(a: RawEvent, b: RawEvent): boolean {
  if (isSingleDay(a) && isSingleDay(b)) return a.date_start === b.date_start && samePlace(a, b);
  if (isSessionDayOf(a, b) || isSessionDayOf(b, a)) return locationsCompatible(a, b);
  const overlap = a.date_start <= endOf(b) && b.date_start <= endOf(a);
  const sharedBound = a.date_start === b.date_start || endOf(a) === endOf(b);
  return overlap && sharedBound && locationsCompatible(a, b);
}

/** Events with sessions in the glossary sense: a continuous event's sessions are opening days. */
const hasSessionDays = (e: Pick<RawEvent, "continuous" | "sessions">) => e.continuous === false && !!e.sessions?.length;

const isSessionDayOf = (single: RawEvent, other: RawEvent) =>
  isSingleDay(single) && hasSessionDays(other) && !!other.sessions?.some((s) => s.date === single.date_start);

/**
 * Words of 4+ characters from the venue and address, so a JDS card that only says "Rouen" matches an
 * OpenAgenda venue whose address is in Rouen, while Rouen and Elbeuf stay apart.
 */
function placeWords(e: RawEvent): Set<string> {
  return new Set(normalize(`${e.location} ${e.address}`).split(" ").filter((w) => w.length >= 4));
}

function locationsCompatible(a: RawEvent, b: RawEvent): boolean {
  const wordsA = placeWords(a);
  const wordsB = placeWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return true;
  return [...wordsA].some((w) => wordsB.has(w));
}

/**
 * Stricter than `locationsCompatible`, for two single-day entries on the same day: the venue words of one
 * appear in the other's venue or address. A city-only card matches a venue in that city, while
 * "Bibliothèque Parment" and "Bibliothèque Aretha-Franklin" stay apart despite their shared words.
 */
const venueWords = (e: RawEvent) => normalize(e.location).split(" ").filter((w) => w.length >= 4);

function samePlace(a: RawEvent, b: RawEvent): boolean {
  const wordsA = venueWords(a);
  const wordsB = venueWords(b);
  if (wordsA.length === 0 || wordsB.length === 0) return true;
  return wordsA.every((w) => placeWords(b).has(w)) || wordsB.every((w) => placeWords(a).has(w));
}

/** "Marché de Noël de Rouen 2026" and "Marche de noel de Rouen" match: accents, punctuation and years are ignored. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\b20\d{2}\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Stable across daily builds (calendar exports use it as ICS UID). Built from the end day, which every
 * source agrees on, and from `id_basis` when set.
 */
function eventId(e: RawEvent): string {
  const basis = e.id_basis ?? { location: e.location, end: endOf(e) };
  return shortHash(`${normalize(e.title)}|${basis.end}|${normalize(basis.location)}`);
}

const shortHash = (raw: string) => createHash("sha256").update(raw).digest("hex").slice(0, EVENT_ID_LENGTH);
