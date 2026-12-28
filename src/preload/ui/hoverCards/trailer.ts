// A YouTube trailer without any of YouTube's controls, driven with the messages its player API
// uses. YouTube's own script isn't loaded into the page.
const ORIGIN = "https://www.youtube-nocookie.com";
const START_TIMEOUT_MS = 10_000;
const ENDED = 0;

export interface Trailer {
    setSound(muted: boolean, volume: number): void;
    destroy(): void;
}

interface TrailerOptions {
    // tried in order, some can't be played outside YouTube
    ids: string[];
    muted: boolean;
    volume: number;
    // the picture is moving
    onPlaying: () => void;
    onProgress: (fraction: number) => void;
    // it ended, or none of them plays
    onStopped: () => void;
}

export function playTrailer(parent: HTMLElement, options: TrailerOptions): Trailer {
    let { muted, volume } = options;
    const queue = [...options.ids];
    let frame: HTMLIFrameElement | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let playing = false;
    let duration = 0;

    const send = (message: object) => frame?.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...message }), ORIGIN);
    const command = (func: string, ...args: unknown[]) => send({ event: "command", func, args });
    const applySound = () => {
        command("setVolume", volume);
        command(muted ? "mute" : "unMute");
    };

    const closeFrame = () => {
        clearTimeout(timer);
        frame?.remove();
        frame = null;
        playing = false;
        duration = 0;
    };

    const next = () => {
        closeFrame();
        const id = queue.shift();
        if (!id) {
            options.onStopped();
            return;
        }
        frame = document.createElement("iframe");
        frame.title = "Trailer";
        frame.tabIndex = -1;
        frame.allow = "autoplay; encrypted-media";
        // no popups, and it can't take the app somewhere else
        frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
        // YouTube refuses to play without knowing the page
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        const params = new URLSearchParams({
            autoplay: "1", mute: "1", controls: "0", disablekb: "1", fs: "0", rel: "0", playsinline: "1",
            iv_load_policy: "3", cc_load_policy: "0", enablejsapi: "1", origin: location.origin,
        });
        frame.src = `${ORIGIN}/embed/${id}?${params}`;
        frame.addEventListener("load", () => send({ event: "listening" }));
        parent.appendChild(frame);
        timer = setTimeout(next, START_TIMEOUT_MS);
    };

    const onMessage = (e: MessageEvent) => {
        if (!frame || e.source !== frame.contentWindow || e.origin !== ORIGIN || typeof e.data !== "string") return;
        let message: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number } | null };
        try {
            message = JSON.parse(e.data);
        } catch {
            return;
        }
        if (message.event === "onReady") applySound();
        if (message.event === "onError") return next();
        const info = message.info;
        if (!info || typeof info !== "object") return;
        if (info.playerState === ENDED) {
            queue.length = 0;
            return next();
        }
        if (info.duration) duration = info.duration;
        if (info.currentTime && info.currentTime > 0.2) {
            if (!playing) {
                playing = true;
                clearTimeout(timer);
                // again, an ad can start before the player listens
                applySound();
                options.onPlaying();
            }
            if (duration) options.onProgress(Math.min(1, info.currentTime / duration));
        }
    };

    window.addEventListener("message", onMessage);
    next();

    return {
        setSound(nextMuted, nextVolume) {
            muted = nextMuted;
            volume = nextVolume;
            applySound();
        },
        destroy() {
            window.removeEventListener("message", onMessage);
            closeFrame();
        },
    };
}
