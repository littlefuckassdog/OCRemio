// What the search bar suggests, and in which order. No page access in here.
import { PosterLink } from "../hoverCards/cardData";

export interface Suggestion extends PosterLink {
    name: string;
    year: string;
    poster: string;
}

export const MAX_SUGGESTIONS = 8;

const text = (value: unknown): string => typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";

// "Shōgun" and "shogun", "Spider-Man" and "spider man" are the same to someone typing
const words = (value: string): string[] =>
    value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const withoutArticle = (list: string[]): string[] => list.length > 1 && /^(the|an?)$/.test(list[0]) ? list.slice(1) : list;

// Stremio's search bar opens these itself, they aren't titles
export const isLink = (query: string): boolean => /^(magnet:|[a-z][a-z\d+.-]*:\/\/)/i.test(query.trim());

export function readResults(response: unknown): Suggestion[] {
    const metas = (response as { metas?: unknown } | null)?.metas;
    if (!Array.isArray(metas)) return [];
    return metas.flatMap((meta) => {
        const [id, type, name, poster] = [meta?.id, meta?.type, meta?.name, meta?.poster].map(text);
        if (!id || !type || !name) return [];
        // "2008–2013" and "2008-" would only make the row longer
        const year = text(meta.releaseInfo).match(/\d{4}/)?.[0] ?? "";
        return [{ id, type, name, year, poster: /^https?:\/\//i.test(poster) ? poster : "" }];
    });
}

// how many places a title drops for not being exactly what was typed, null if it's only a loose match
function penalty(name: string, query: string): number | null {
    const [typed, title] = [words(query), words(name)].map(withoutArticle);
    const [typedJoined, titleJoined] = [typed.join(""), title.join("")];
    if (!typedJoined) return null;
    if (titleJoined === typedJoined) return 0;
    if (titleJoined.startsWith(typedJoined)) return 1.5;
    return typed.every(word => title.some(part => part.startsWith(word))) || titleJoined.includes(typedJoined) ? 3 : null;
}

// Each list comes sorted by how well known the titles are, that's what mostly decides. Loose matches
// are for typos and other names of a title: all of them if nothing else fits, otherwise only the best one.
export function rankSuggestions(query: string, lists: Suggestion[][]): Suggestion[] {
    const good: { item: Suggestion; score: number }[] = [];
    const loose: { item: Suggestion; score: number }[] = [];
    for (const list of lists) {
        list.forEach((item, place) => {
            const drop = penalty(item.name, query);
            if (drop === null) loose.push({ item, score: place });
            else good.push({ item, score: place + drop });
        });
    }
    const sorted = (entries: typeof good) => entries.sort((a, b) => a.score - b.score).map(entry => entry.item);
    const best = sorted(good);
    const rest = sorted(best.length ? loose.filter(entry => entry.score === 0) : loose);
    const seen = new Set<string>();
    const unique = (items: Suggestion[]) => items.filter(({ type, id }) => !seen.has(`${type}/${id}`) && seen.add(`${type}/${id}`));
    const extra = unique(rest);
    return [...unique(best).slice(0, MAX_SUGGESTIONS - Math.min(extra.length, best.length ? lists.length : 0)), ...extra].slice(0, MAX_SUGGESTIONS);
}
