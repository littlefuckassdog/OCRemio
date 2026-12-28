// Which streams come from a debrid service. An add-on doesn't say so in any fixed field, so this goes
// by the name it gives the stream and by the address. No DOM and no Electron in here.

// yes: it says it's debrid. check: a direct link that says nothing, only following it shows where it
// ends up. no: a torrent, or something that isn't a video link
export type DebridAnswer = "yes" | "check" | "no";

export interface StreamSource {
    infoHash?: string | null;
    url?: string | null;
    name?: string | null;
    description?: string | null;
    bingeGroup?: string | null;
}

const SERVICES = "real-?debrid|all-?debrid|premiumize|debrid-?link|torbox|offcloud|put\\.?io|easy-?debrid|pikpak|debrider";
const SERVICE = new RegExp(`(?<![a-z0-9])(?:${SERVICES})(?![a-z0-9])`, "i");
const SPACED_SERVICE = /(?<![a-z0-9])(?:real|all|easy) debrid(?![a-z0-9])|(?<![a-z0-9])debrid link(?![a-z0-9])/i;

// "[RD+] Torrentio", "[TB⚡] Comet", "(Instant RD)", "⚡️ [AD]", "🧲 PM ⏳". Not the DL of "WEB-DL".
const CODE = "(?<![A-Za-z0-9.-])(?:RD|AD|PM|DL|TB|TRB|OC|ED|PKP|PP|DB|DR|P\\.?IO)(?![A-Za-z0-9])";
const TAG = new RegExp(`[\\[(][^\\])\\n]{0,16}?${CODE}[^\\])\\n]{0,16}?[\\])]|[🧲📰⚡⏳⬇]\\uFE0F?\\s?${CODE}`, "u");

// paths that only the debrid part of an add-on uses
const DEBRID_PATH = /\/api\/v1\/debrid\/|\/streaming_provider\/|\/playback\/(?:rd|ad|pm|dl|tb|oc|ed|pp|db)\//i;

// where the services keep the files
const HOSTS = [
    "real-debrid.com", "real-debrid.cloud", "alldebrid.com", "debrid.it", "premiumize.me", "energycdn.com", "debrid.link",
    "debrid-link.com", "debrid-link.fr", "torbox.app", "offcloud.com", "put.io", "easydebrid.com", "mypikpak.com", "mypikpak.net", "debrider.app",
];

const PRIVATE_HOST = /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[)/;

function parse(url: string | null | undefined): URL | null {
    return url && /^https?:/i.test(url) && URL.canParse(url) ? new URL(url) : null;
}

export function isDebridHost(url: string): boolean {
    const host = parse(url)?.hostname.toLowerCase();
    return !!host && (/(?:^|\.)tb-cdn\.[a-z]+$/.test(host) || HOSTS.some(known => host === known || host.endsWith(`.${known}`)));
}

export function isFromDebrid({ infoHash, url, name, description, bingeGroup }: StreamSource): DebridAnswer {
    const address = parse(url);
    if (infoHash || !address || /\.m3u8$/i.test(address.pathname)) return "no";
    if (isDebridHost(address.href) || DEBRID_PATH.test(address.pathname) || SERVICE.test(`${address.host}${address.pathname}`)) return "yes";
    if (TAG.test(name ?? "")) return "yes";
    if ([name, description, bingeGroup].some(text => text && (SERVICE.test(text) || SPACED_SERVICE.test(text)))) return "yes";
    return PRIVATE_HOST.test(address.hostname) ? "no" : "check";
}

// When a file isn't ready, add-ons answer with a short clip that says so instead of an error.
const NOTICE_PATH = /\/(?:videos|static|exceptions|status_videos)\/([\w-]+)\.mp4$/i;
const NOTICE_BYTES = 5_000_000; // theirs are under half a megabyte

// What such a clip means, or null when it's the real video
export function debridNotice(url: string, size: number | null): string | null {
    const clip = NOTICE_PATH.exec(parse(url)?.pathname ?? "")?.[1].toLowerCase();
    if (!clip && !(size && size < NOTICE_BYTES)) return null;
    if (!clip || /^(?:downloading|torrent_not_downloaded|media_not_cached)/.test(clip)) {
        return "Your debrid service doesn't have this file ready yet. Try again in a few minutes, or pick another source";
    }
    return `Your debrid service couldn't give this file (${clip.replace(/_v\d+$/, "").replace(/[_-]+/g, " ")}). Pick another source`;
}
