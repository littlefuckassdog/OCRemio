// What a hover card shows, and where it goes. No page access in here.
export interface PosterLink {
    type: string;
    id: string;
}

export interface CardInfo extends PosterLink {
    name: string;
    year: string;
    runtime: string;
    genres: string[];
    description: string;
    rating: string;
    cast: string[];
    directors: string[];
    // wide picture for behind the trailer, then the poster
    images: string[];
    trailers: string[];
    // plays the stream picked last time, only on titles that were started before
    resume: string | null;
    // the title as Stremio or Cinemeta sent it, needed to add it to the library
    raw: Record<string, unknown> | null;
}

const text = (value: unknown): string => typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
const list = (value: unknown): Record<string, unknown>[] => Array.isArray(value) ? value.filter(v => v && typeof v === "object") : [];
const isWebImage = (url: string): boolean => /^https?:\/\//i.test(url);

function decode(part: string | undefined): string {
    try {
        return decodeURIComponent(part ?? "");
    } catch {
        return "";
    }
}

// "#/detail/movie/tt1/tt1", or a player link in Continue Watching:
// "#/player/<stream>/<stream addon>/<meta addon>/movie/tt1/tt1"
export function parsePosterLink(href: string | null): PosterLink | null {
    const parts = (href ?? "").replace(/^[^#]*#\/?/, "").split("?")[0].split("/");
    const at = parts[0] === "detail" ? 1 : parts[0] === "player" ? 4 : 0;
    const type = decode(parts[at]);
    const id = decode(parts[at + 1]);
    return at && type && id ? { type, id } : null;
}

// a movie's streams, a show's episodes
export const detailHash = ({ type, id }: PosterLink): string => {
    const path = `#/detail/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
    return type === "movie" ? `${path}/${encodeURIComponent(id)}` : path;
};

// "136 min" and "2h 16min" both as "2h 16m"
export function formatRuntime(value: unknown): string {
    const raw = text(value);
    const parts = raw.match(/^(?:(\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*(?:m(?:in(?:ute)?s?)?)?)?\.?$/i);
    if (!parts || (!parts[1] && !parts[2])) return raw;
    const minutes = Number(parts[1] ?? 0) * 60 + Number(parts[2] ?? 0);
    if (minutes < 60) return minutes ? `${minutes} min` : "";
    return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
}

const YOUTUBE_ID = /^[\w-]{11}$/;

// Stremio's core and the add-ons name a few things differently
export function readMeta(link: PosterLink, meta: Record<string, unknown> | null): CardInfo | null {
    const name = text(meta?.name);
    if (!meta || !name) return null;
    const links = (category: RegExp) => list(meta.links).filter(l => category.test(text(l.category))).map(l => text(l.name));
    const names = (value: unknown) => (Array.isArray(value) ? value : [value]).map(text);
    const unique = (values: string[], count: number) => [...new Set(values.filter(Boolean))].slice(0, count);
    const trailers = [
        ...list(meta.trailerStreams).map(t => text(t.ytId)),
        ...list(meta.trailers).map(t => text(t.source)),
    ];
    const deepLinks = meta.deepLinks as { player?: unknown } | undefined;
    const player = text(deepLinks?.player);
    return {
        ...link,
        name,
        year: text(meta.releaseInfo) || text(meta.year),
        runtime: formatRuntime(meta.runtime),
        genres: unique([...links(/^genres?$/i), ...names(meta.genres ?? meta.genre)], 3),
        description: text(meta.description),
        rating: links(/^imdb$/i)[0] || text(meta.imdbRating),
        cast: unique([...links(/^(cast|actors?)$/i), ...names(meta.cast)], 5),
        directors: unique([...links(/^directors?$/i), ...names(meta.director)], 3),
        images: [text(meta.background), text(meta.poster)].filter(isWebImage),
        trailers: [...new Set(trailers.filter(id => YOUTUBE_ID.test(id)))],
        resume: player.startsWith("#/player/") ? player : null,
        raw: meta,
    };
}

// what Stremio already has goes first, the lookup only fills the gaps
export function mergeInfo(own: CardInfo | null, found: CardInfo | null): CardInfo | null {
    if (!own || !found) return own ?? found;
    return {
        ...own,
        year: own.year || found.year,
        runtime: own.runtime || found.runtime,
        genres: own.genres.length ? own.genres : found.genres,
        description: own.description || found.description,
        rating: own.rating || found.rating,
        cast: own.cast.length ? own.cast : found.cast,
        directors: own.directors.length ? own.directors : found.directors,
        // the background of either before any poster
        images: [...new Set([...(own.images.length > 1 ? own.images : []), ...found.images, ...own.images])],
        trailers: own.trailers.length ? own.trailers : found.trailers,
        // a library entry isn't a full title
        raw: found.raw ?? own.raw,
    };
}

export const isComplete = (info: CardInfo | null): boolean => Boolean(info?.description && info.trailers.length);

interface Box { left: number; top: number; width: number; height: number }

const EDGE = 12;
const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)));

export const cardWidth = (posterWidth: number, viewWidth: number): number =>
    Math.round(Math.min(clamp(posterWidth * 2.4, 320, 440), viewWidth - EDGE * 2));

// Over the middle of the poster and inside the window, but always under the mouse:
// a card that opens beside it would close again right away.
export function placeCard(poster: Box, card: { width: number; height: number }, view: { width: number; height: number }, mouse: { x: number; y: number }): { left: number; top: number } {
    const inset = 1;
    const left = clamp(poster.left + (poster.width - card.width) / 2, EDGE, view.width - card.width - EDGE);
    const top = clamp(poster.top + (poster.height - card.height) / 2, EDGE, view.height - card.height - EDGE);
    return {
        left: Math.round(clamp(left, mouse.x - card.width + inset, mouse.x - inset)),
        top: Math.round(clamp(top, mouse.y - card.height + inset, mouse.y - inset)),
    };
}
