// The library as Stremio keeps it in localStorage: `library_recent` has the last changed
// items, `library` the rest.
export interface LibraryItem {
    _id: string;
    name: string;
    type: string;
    removed: boolean;
    temp: boolean;
    poster?: string | null;
    // set when the title is its only video, like a movie
    behaviorHints?: { defaultVideoId?: string | null };
    // ISO dates: added, last changed
    _ctime?: string | null;
    _mtime?: string;
    state?: { timeOffset?: number; duration?: number; timesWatched?: number; flaggedWatched?: number; lastWatched?: string | null };
}

interface Bucket {
    uid: string | null;
    items: Record<string, LibraryItem>;
}

function readBucket(key: string): Bucket | null {
    try {
        const bucket = JSON.parse(localStorage.getItem(key) ?? "null");
        return bucket && typeof bucket.items === "object" && bucket.items ? { uid: bucket.uid ?? null, items: bucket.items } : null;
    } catch {
        return null;
    }
}

const changedAt = (item: LibraryItem): number => Date.parse(item._mtime ?? "") || 0;

// every item Stremio knows, also ones that were removed or only watched
export function readLibrary(): Map<string, LibraryItem> {
    const recent = readBucket("library_recent");
    const rest = readBucket("library");
    // after switching accounts the big one can still be the other person's
    const buckets = [rest && recent && rest.uid !== recent.uid ? null : rest, recent];
    const items = new Map<string, LibraryItem>();
    for (const bucket of buckets) {
        for (const item of Object.values(bucket?.items ?? {})) {
            if (typeof item?._id !== "string") continue;
            const known = items.get(item._id);
            if (!known || changedAt(item) >= changedAt(known)) items.set(item._id, item);
        }
    }
    return items;
}

// really in the library, not just watched once
export const isInLibrary = (item: LibraryItem | undefined): boolean => Boolean(item && !item.removed && !item.temp);
