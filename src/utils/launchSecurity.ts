// What the page may hand to other programs. The page runs web content, plugins and themes, so
// nothing it sends is trusted.
import { win32, posix } from "path";

const MEDIA_URL = /^(https?|rtmps?|rtsps?|ftp):\/\//i;
const OPENABLE_URL = /^(https?:\/\/|rtmps?:\/\/|rtsps?:\/\/|rtp:\/\/|ftp:\/\/|ipfs:\/\/|mailto:|magnet:|stremio:\/\/)/i;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
export const MEDIA_FILE_EXT = /\.(mkv|mp4|avi|webm|mov|m4v|ts|m2ts|mts|mpg|mpeg|3gp|ogv|wmv|flv|srt|vtt|ass|ssa|sub)$/i;

// A video or subtitle address that is safe as a player argument, or null
export function mediaUrl(url: unknown): string | null {
    if (typeof url !== "string" || !MEDIA_URL.test(url) || CONTROL_CHARS.test(url)) return null;
    // some players read their command line themselves: no quotes or spaces in it
    return url.replace(/["\s]/g, c => encodeURIComponent(c));
}

export function isOpenableUrl(url: unknown): url is string {
    return typeof url === "string" && OPENABLE_URL.test(url) && !CONTROL_CHARS.test(url);
}

// The playlist Stremio builds for "open in another player", with only its entries and titles
export function cleanPlaylist(playlist: string): string | null {
    const lines = playlist.split(/\r\n|\r|\n/).map(l => l.trim()).filter(Boolean);
    if (lines[0] === undefined || !lines[0].replace(/^\uFEFF/, "").startsWith("#EXTM3U")) return null;
    const kept = ["#EXTM3U"];
    let entries = 0;
    for (const line of lines.slice(1)) {
        if (line.startsWith("#")) {
            if (line.startsWith("#EXTINF:")) kept.push(line);
            continue;
        }
        const url = mediaUrl(line);
        if (!url) return null;
        kept.push(url);
        entries++;
    }
    return entries ? kept.join("\n") + "\n" : null;
}

// The full, tidied path of a program worth asking the person about, or null. It has to be on this
// computer, and on Windows an .exe
export function localProgramPath(value: unknown, platform: NodeJS.Platform = process.platform): string | null {
    if (typeof value !== "string" || !value || CONTROL_CHARS.test(value)) return null;
    if (platform !== "win32") return posix.isAbsolute(value) ? posix.normalize(value) : null;
    if (!/^[a-z]:[\\/]/i.test(value)) return null;
    const path = win32.normalize(value);
    return /\.exe$/i.test(path) && !path.slice(2).includes(":") ? path : null;
}
