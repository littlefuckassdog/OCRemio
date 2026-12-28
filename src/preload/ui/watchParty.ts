// Watch together: StremioSync (vendor/stremiosync, AGPL-3.0-or-later), built into the app.
import { readFileSync } from "fs";
import { join } from "path";
import { getLogger } from "../../utils/logger";

const logger = getLogger("WatchParty");
const STORAGE_KEY = "watchParty";

export function isWatchPartyEnabled(): boolean {
    return localStorage.getItem(STORAGE_KEY) !== "false";
}

export function setWatchPartyEnabled(on: boolean): void {
    localStorage.setItem(STORAGE_KEY, String(on));
}

// The app's own seeks (skip buttons, chapter marks) happen outside the page, where the watch party
// can't see them. Tell it, or it takes the jump for a glitch and pulls the player back.
export function announceSeek(seconds: number): void {
    window.postMessage({ ocremioSeek: seconds }, window.location.origin);
}

export function loadWatchParty(): void {
    if (!isWatchPartyEnabled()) return;
    try {
        const script = document.createElement("script");
        // runs in the page like a plugin does. Built by scripts/build-watchparty.mjs
        script.textContent = readFileSync(join(__dirname, "..", "..", "watchparty.js"), "utf-8");
        script.id = "ocremio-watch-party";
        document.body.appendChild(script);
    } catch (err) {
        logger.error(`Watch party failed to load: ${err}`);
    }
}
