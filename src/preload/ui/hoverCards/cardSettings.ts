import { readFlag, writeFlag } from "../../../utils/flags";

const KEYS = {
    ENABLED: "ocremio_hover_cards",
    TRAILERS: "ocremio_hover_trailers",
    MUTED: "ocremio_hover_trailers_muted",
    VOLUME: "ocremio_hover_trailer_volume",
    DELAY: "ocremio_hover_delay",
} as const;

export const DEFAULT_VOLUME = 15;
export const DELAY_CHOICES = [1, 1.5, 2, 2.5, 3, 4];
export const DEFAULT_DELAY = 2;

export const isHoverCardsEnabled = (): boolean => readFlag(KEYS.ENABLED, true);
export const setHoverCardsEnabled = (on: boolean): void => writeFlag(KEYS.ENABLED, on);

export const isHoverTrailersEnabled = (): boolean => readFlag(KEYS.TRAILERS, true);
export const setHoverTrailersEnabled = (on: boolean): void => writeFlag(KEYS.TRAILERS, on);

export const isTrailerMuted = (): boolean => readFlag(KEYS.MUTED, true);
export const setTrailerMuted = (on: boolean): void => writeFlag(KEYS.MUTED, on);

// percent
export function getTrailerVolume(): number {
    const saved = localStorage.getItem(KEYS.VOLUME);
    const volume = saved === null || saved === "" ? NaN : Number(saved);
    return Number.isFinite(volume) ? Math.max(1, Math.min(100, Math.round(volume))) : DEFAULT_VOLUME;
}
export const setTrailerVolume = (volume: number): void => localStorage.setItem(KEYS.VOLUME, String(volume));

// seconds
export function getHoverDelay(): number {
    const delay = Number(localStorage.getItem(KEYS.DELAY));
    return DELAY_CHOICES.includes(delay) ? delay : DEFAULT_DELAY;
}
export const setHoverDelay = (seconds: number): void => localStorage.setItem(KEYS.DELAY, String(seconds));
