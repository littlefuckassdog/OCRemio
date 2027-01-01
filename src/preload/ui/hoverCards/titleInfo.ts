// Finds a poster's title: first in what Stremio has loaded, then at Cinemeta, Stremio's own catalog.
import { getLogger } from "../../../utils/logger";
import { evalWithin } from "../stremioCore";
import { CardInfo, PosterLink, isComplete, mergeInfo, readMeta } from "./cardData";

const logger = getLogger("HoverCards");
const CINEMETA = "https://v3-cinemeta.strem.io/meta";
const LOOKUP_TIMEOUT_MS = 6000;
const CACHE_SIZE = 200;
const cinemeta = new Map<string, CardInfo | null>();

// This ends up as code inside a string inside code. Encoded, nothing in it can break out.
export const asCode = (value: unknown): string => `JSON.parse(decodeURIComponent("${encodeURIComponent(JSON.stringify(value)).replace(/'/g, "%27")}"))`;

// Library entries have _id, titles have id. A title says more, so that wins. The search stops there,
// so the models with entries go first: only those know where to resume.
export const findInCore = (link: PosterLink): string => `(async () => {
    const { type, id } = ${asCode(link)};
    let entry = null;
    let title = null;
    const visit = (value, depth) => {
        if (title || !value || typeof value !== "object" || depth > 7) return;
        if (value.name && value.type === type) {
            if (value.id === id) { title = value; return; }
            if (value._id === id) entry = entry || value;
        }
        for (const child of Object.values(value)) visit(child, depth + 1);
    };
    for (const model of ["continue_watching_preview", "library", "board", "discover", "search"]) {
        try { visit(await core.getState(model), 0); } catch { /* not every version has them all */ }
    }
    const player = entry && entry.deepLinks && entry.deepLinks.player;
    const found = title || entry;
    return found ? { ...found, deepLinks: { player: player || null } } : null;
})()`;

async function fromCore(link: PosterLink): Promise<CardInfo | null> {
    const found = await evalWithin<Record<string, unknown>>(findInCore(link)).catch(() => null);
    return readMeta(link, found);
}

async function fromCinemeta(link: PosterLink): Promise<CardInfo | null> {
    if (!/^tt\d+$/.test(link.id) || !/^(movie|series)$/.test(link.type)) return null;
    const key = `${link.type}/${link.id}`;
    const known = cinemeta.get(key);
    if (known !== undefined) return known;
    try {
        const response = await fetch(`${CINEMETA}/${key}.json`, { signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS), credentials: "omit" });
        if (!response.ok) return null;
        const info = readMeta(link, (await response.json())?.meta ?? null);
        if (cinemeta.size >= CACHE_SIZE) cinemeta.delete(cinemeta.keys().next().value!);
        cinemeta.set(key, info);
        return info;
    } catch (err) {
        logger.warn(`No details for ${key}: ${err}`);
        return null;
    }
}

export async function loadTitle(link: PosterLink): Promise<CardInfo | null> {
    const own = await fromCore(link);
    return isComplete(own) ? own : mergeInfo(own, await fromCinemeta(link));
}

export async function setInLibrary(info: CardInfo, add: boolean): Promise<void> {
    const action = add ? { action: "AddToLibrary", args: info.raw } : { action: "RemoveFromLibrary", args: info.id };
    await evalWithin(`core.dispatch({ action: "Ctx", args: ${asCode(action)} })`);
}
