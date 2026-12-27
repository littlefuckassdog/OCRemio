// The history dashboard's maths: filter, count, group. No DOM and no electron, so it can be tested.
import type { TraktHistoryEntry } from "../../../interfaces/TraktTypes";

export type HistoryFilter = "both" | "movies" | "shows";

export interface PlayCount {
    plays: number;
    movies: number;
    episodes: number;
}

export interface HistoryStats {
    total: PlayCount;
    recent: PlayCount;
}

export type DayItem =
    | { kind: "movie"; key: string; entry: TraktHistoryEntry }
    // one show's episodes of one day, newest first
    | { kind: "show"; key: string; entries: TraktHistoryEntry[] };

export interface DayGroup {
    // "2026-12-25" in local time, or "unknown"
    key: string;
    // local midnight, null for unknown dates
    date: Date | null;
    plays: number;
    items: DayItem[];
}

export interface DayCount extends PlayCount {
    key: string;
    date: Date;
}

export const UNKNOWN_DAY = "unknown";
const DAY_MS = 24 * 60 * 60 * 1000;

// Trakt stores 1970-01-01 when it doesn't know when something was watched
export function isUnknownDate(time: number): boolean {
    return !(time >= Date.UTC(1971, 0, 1));
}

export function dayKey(date: Date): string {
    const two = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function filterEntries(entries: TraktHistoryEntry[], filter: HistoryFilter): TraktHistoryEntry[] {
    if (filter === "both") return entries;
    const type = filter === "movies" ? "movie" : "episode";
    return entries.filter(entry => entry.type === type);
}

function add(count: PlayCount, entry: TraktHistoryEntry): void {
    count.plays++;
    if (entry.type === "movie") count.movies++;
    else count.episodes++;
}

const noPlays = (): PlayCount => ({ plays: 0, movies: 0, episodes: 0 });

export function countStats(entries: TraktHistoryEntry[], now: number): HistoryStats {
    const total = noPlays();
    const recent = noPlays();
    const since = now - 30 * DAY_MS;
    for (const entry of entries) {
        add(total, entry);
        const time = Date.parse(entry.watchedAt);
        if (!isUnknownDate(time) && time >= since) add(recent, entry);
    }
    return { total, recent };
}

// newest day first, unknown dates last
export function groupByDay(entries: TraktHistoryEntry[]): DayGroup[] {
    const timed = entries.map(entry => ({ entry, time: Date.parse(entry.watchedAt) }));
    timed.sort((a, b) => (b.time - a.time) || (b.entry.id - a.entry.id));

    const days = new Map<string, DayGroup>();
    const shows = new Map<string, TraktHistoryEntry[]>();
    const unknown: DayGroup = { key: UNKNOWN_DAY, date: null, plays: 0, items: [] };

    for (const { entry, time } of timed) {
        let day = unknown;
        if (!isUnknownDate(time)) {
            const date = new Date(time);
            const key = dayKey(date);
            let found = days.get(key);
            if (!found) {
                found = { key, date: new Date(date.getFullYear(), date.getMonth(), date.getDate()), plays: 0, items: [] };
                days.set(key, found);
            }
            day = found;
        }
        day.plays++;

        if (entry.type === "movie") {
            day.items.push({ kind: "movie", key: `m${entry.id}`, entry });
            continue;
        }
        const show = `${day.key}|${entry.imdb ?? `${entry.title}|${entry.year}`}`;
        const episodes = shows.get(show);
        if (episodes) {
            episodes.push(entry);
        } else {
            const list = [entry];
            shows.set(show, list);
            day.items.push({ kind: "show", key: show, entries: list });
        }
    }

    const groups = [...days.values()];
    if (unknown.plays) groups.push(unknown);
    return groups;
}

// plays per local calendar day, oldest first, ending today
export function dailyCounts(entries: TraktHistoryEntry[], now: number, days = 30): DayCount[] {
    const today = new Date(now);
    const counts: DayCount[] = [];
    const byKey = new Map<string, DayCount>();
    for (let back = days - 1; back >= 0; back--) {
        // by calendar, a day can have 23 or 25 hours
        const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
        const count: DayCount = { key: dayKey(date), date, ...noPlays() };
        counts.push(count);
        byKey.set(count.key, count);
    }
    for (const entry of entries) {
        const time = Date.parse(entry.watchedAt);
        if (isUnknownDate(time)) continue;
        const count = byKey.get(dayKey(new Date(time)));
        if (count) add(count, entry);
    }
    return counts;
}
