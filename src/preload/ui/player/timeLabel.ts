// The time at the right end of the timeline. Stremio starts every video with the total time and each
// click goes on to the next one: total -> remaining -> "Ends at" -> total. We click it through to
// the one that was picked last, and remember it when it's clicked by hand.
import { getLogger } from "../../../utils/logger";
import { createFeatureLoop } from "./featureLoop";
import { isPlayerRoute } from "./playerPage";

const logger = getLogger("TimeLabel");
const KEY = "ocremio_timeline_time";
// the time on the left isn't in a button, and live streams don't have the one on the right
const LABEL = '[class*="seek-bar-container-"] > [tabindex] > [class*="label-"]';
// one round is three clicks
const MAX_CLICKS = 3;

export type TimeMode = "remaining" | "duration" | "end";
export const DEFAULT_TIME_MODE: TimeMode = "remaining";
export const TIME_MODES: { value: TimeMode; label: string }[] = [
    { value: "remaining", label: "Time Remaining" },
    { value: "duration", label: "Total Time" },
    { value: "end", label: "End Time" },
];

export function getTimeMode(): TimeMode {
    const saved = localStorage.getItem(KEY);
    return TIME_MODES.find(mode => mode.value === saved)?.value ?? DEFAULT_TIME_MODE;
}

export const setTimeMode = (mode: TimeMode): void => localStorage.setItem(KEY, mode);

// null while the video is still loading, all of them look the same then
export function readTimeMode(className: string, text: string): TimeMode | null {
    if (/\bend-time-/.test(className)) return "end";
    if (!/[1-9]/.test(text)) return null;
    // Stremio puts the minus last and the right-to-left style shows it in front
    return text.trim().endsWith("-") ? "remaining" : "duration";
}

let ownClick = false;
let handClicked = false;
let clicks = 0;
let clickedLabel: Element | null = null;

const readLabel = (label: Element) => readTimeMode(label.className, label.textContent ?? "");

function tick(): void {
    if (handClicked || !isPlayerRoute()) return;
    const label = document.querySelector<HTMLElement>(LABEL);
    const shown = label && readLabel(label);
    if (!label || !shown) return;
    if (label !== clickedLabel || shown === getTimeMode()) {
        clickedLabel = label;
        clicks = 0;
    }
    if (shown === getTimeMode() || clicks > MAX_CLICKS) return;
    if (clicks++ === MAX_CLICKS) {
        logger.warn(`Could not switch the timeline to "${getTimeMode()}"`);
        return;
    }
    ownClick = true;
    label.click();
    ownClick = false;
}

function onClick(event: MouseEvent): void {
    if (ownClick || !(event.target instanceof Element)) return;
    const button = event.target.closest('[class*="seek-bar-container-"] > [tabindex]');
    if (!button?.querySelector('[class*="label-"]')) return;
    handClicked = true;
    // once Stremio has drawn the next one
    setTimeout(() => {
        handClicked = false;
        const label = document.querySelector(LABEL);
        const shown = label && readLabel(label);
        if (shown) setTimeMode(shown);
        clicks = 0;
    }, 0);
}

const loop = createFeatureLoop({
    isEnabled: () => true,
    tick,
    intervalMs: 200,
    onStart: () => document.addEventListener("click", onClick, true),
});

export function setupTimeLabel(): void {
    loop.setup();
}
