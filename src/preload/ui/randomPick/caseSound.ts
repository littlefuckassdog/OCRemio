// Ticks while the strip runs and a chime when it stops. Off until someone turns it on.
const STORAGE_KEY = "enhanced_random_pick_sound";
const MIN_TICK_GAP_MS = 35;

export interface CaseSound {
    readonly on: boolean;
    toggle(): void;
    tick(): void;
    win(): void;
    close(): void;
}

export function createCaseSound(): CaseSound {
    let on = localStorage.getItem(STORAGE_KEY) === "true";
    let context: AudioContext | null = null;
    let lastTick = 0;

    function note(from: number, to: number, volume: number, seconds: number, delay = 0): void {
        if (!on) return;
        context ??= new AudioContext();
        const start = context.currentTime + delay;
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.type = "triangle";
        tone.frequency.setValueAtTime(from, start);
        tone.frequency.exponentialRampToValueAtTime(to, start + seconds);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
        tone.connect(gain).connect(context.destination);
        tone.start(start);
        tone.stop(start + seconds);
    }

    return {
        get on() {
            return on;
        },
        toggle() {
            on = !on;
            localStorage.setItem(STORAGE_KEY, String(on));
        },
        tick() {
            const now = performance.now();
            if (now - lastTick < MIN_TICK_GAP_MS) return;
            lastTick = now;
            note(1500, 500, 0.06, 0.04);
        },
        win() {
            note(660, 660, 0.07, 0.35);
            note(990, 990, 0.07, 0.6, 0.12);
        },
        close() {
            void context?.close();
            context = null;
        },
    };
}
