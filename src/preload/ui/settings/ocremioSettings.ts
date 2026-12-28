// The "Features" page: everything OCRemio itself adds, in one place. A new feature gets a group in
// buildFeaturesCategoryContent. The player options from stremio-premium stay on the Player page.
import { isRemoveFinishedEnabled, setRemoveFinishedEnabled } from "../player/removeFinished";
import { isWatchPartyEnabled, setWatchPartyEnabled } from "../watchParty";
import {
    DEFAULT_DELAY, DEFAULT_VOLUME, DELAY_CHOICES, getHoverDelay, getTrailerVolume, isHoverCardsEnabled, isHoverTrailersEnabled,
    isTrailerMuted, setHoverCardsEnabled, setHoverDelay, setHoverTrailersEnabled, setTrailerMuted, setTrailerVolume,
} from "../hoverCards/cardSettings";
import { applyHoverCardSettings } from "../hoverCards/hoverCards";
import { ToggleGroup, createToggleRow } from "./featureToggles";
import { createTraktRow } from "./traktSettings";

const HOVER_CARDS: ToggleGroup = {
    title: "Hover Cards",
    toggles: [
        {
            id: "hovercardsToggle",
            label: "Movie Hover Cards",
            description: "Rest the mouse on a movie or show to see its trailer, description and buttons.",
            get: isHoverCardsEnabled,
            set: (on) => {
                setHoverCardsEnabled(on);
                applyHoverCardSettings();
            },
        },
        {
            id: "hovertrailersToggle",
            label: "Play Trailers",
            description: "Play the trailer from YouTube on the card. When off, the card shows a picture.",
            get: isHoverTrailersEnabled,
            set: setHoverTrailersEnabled,
        },
        {
            id: "hovertrailersmutedToggle",
            label: "Mute Trailers",
            description: "Play trailers without sound. The speaker on a card changes this too, and it stays that way until you change it again.",
            get: isTrailerMuted,
            set: setTrailerMuted,
        },
    ],
};

const WATCH_PARTY: ToggleGroup = {
    title: "Watch Party",
    toggles: [
        {
            id: "watchpartyToggle",
            label: "Watch Together",
            description: "Watch with friends in sync. Adds a Watch together button for creating or joining a room. Takes effect after restarting the app.",
            get: isWatchPartyEnabled,
            set: setWatchPartyEnabled,
        },
    ],
};

const LIBRARY: ToggleGroup = {
    title: "Library",
    toggles: [
        {
            id: "removefinishedToggle",
            label: "Remove Finished Movies",
            description: "Take a movie out of your library once you've watched it to the end, or stopped in the last 5%. Series are never removed.",
            get: isRemoveFinishedEnabled,
            set: setRemoveFinishedEnabled,
        },
    ],
};

function createRow(label: string, description: string, content: HTMLElement): HTMLElement {
    const row = document.createElement("div");
    row.className = "enhanced-option";
    const heading = document.createElement("div");
    heading.className = "enhanced-option-heading";
    const title = document.createElement("div");
    title.className = "enhanced-option-label";
    title.textContent = label;
    const text = document.createElement("div");
    text.className = "enhanced-option-description";
    text.textContent = description;
    heading.append(title, text);
    const side = document.createElement("div");
    side.className = "enhanced-option-content";
    side.appendChild(content);
    row.append(heading, side);
    return row;
}

function createVolumeRow(): HTMLElement {
    const box = document.createElement("div");
    box.style.cssText = "display: flex; align-items: center; gap: 0.75rem;";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.id = "hovertrailervolumeSlider";
    slider.min = "5";
    slider.max = "100";
    slider.step = "5";
    slider.value = String(getTrailerVolume());
    slider.setAttribute("aria-label", "Trailer volume");
    // Stremio hides the track of every control
    slider.style.cssText = "appearance: auto; width: 150px; cursor: pointer; accent-color: var(--accent-color, var(--primary-accent-color, #7b5bf5));";
    const value = document.createElement("span");
    value.style.cssText = "min-width: 3rem; text-align: right; font-variant-numeric: tabular-nums; color: var(--foreground-color-primary, var(--primary-foreground-color, #fff));";
    const render = () => { value.textContent = `${slider.value}%`; };
    slider.addEventListener("input", () => {
        setTrailerVolume(Number(slider.value));
        render();
    });
    render();
    box.append(slider, value);
    return createRow("Trailer Volume", `How loud a trailer is once its sound is on. The default is ${DEFAULT_VOLUME}%.`, box);
}

function createDelayRow(): HTMLElement {
    const select = document.createElement("select");
    select.id = "hoverdelaySelect";
    select.className = "search-input-bAgAh text-input-hnLiz plugin-setting-select";
    select.setAttribute("aria-label", "Time before a card opens");
    select.style.cssText = "min-width: 170px; padding: 0 15px; cursor: pointer; background-color: rgba(255, 255, 255, 0.08); color: white; border: 1px solid transparent; border-radius: 20px; outline: none; appearance: auto; box-sizing: border-box; height: 40px;";
    for (const seconds of DELAY_CHOICES) {
        const option = document.createElement("option");
        option.value = String(seconds);
        option.textContent = `${seconds} second${seconds === 1 ? "" : "s"}${seconds === DEFAULT_DELAY ? " (Default)" : ""}`;
        option.style.cssText = "background-color: #1a1a1a; color: white;";
        select.appendChild(option);
    }
    select.value = String(getHoverDelay());
    select.addEventListener("change", () => setHoverDelay(Number(select.value)));
    return createRow("Time Before a Card Opens", "How long the mouse has to rest on a poster.", select);
}

export function buildFeaturesCategoryContent(category: HTMLElement): void {
    const addGroup = (title: string, rows: HTMLElement[]) => {
        const heading = document.createElement("div");
        heading.className = "enhanced-subsection-title";
        heading.textContent = title;
        category.append(heading, ...rows);
    };
    const addToggles = ({ title, toggles }: ToggleGroup, extra: HTMLElement[] = []) => addGroup(title, [...toggles.map(createToggleRow), ...extra]);

    addToggles(HOVER_CARDS, [createVolumeRow(), createDelayRow()]);
    addToggles(WATCH_PARTY);
    addToggles(LIBRARY);
    addGroup("Trakt", [createTraktRow()]);
}
