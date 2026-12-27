// Decides whether a movie was watched to the end. No page access in here, so it can be tested.

// Stremio itself calls a movie finished at 90%, that's still too much of a long one to miss
export const FINISHED_AT = 0.95;

export interface PlayerSample {
    id: string;
    type: string;
    name: string;
    // what Stremio has as the position, in ms. it doesn't tell the length, that comes from the video
    time: number;
    // where the video really is, in seconds. null when there's none (or it was just unloaded)
    video: { time: number; duration: number } | null;
}

export interface WatchedMovie {
    id: string;
    name: string;
    startedAt: number;
}

export const isFinished = (time: number, duration: number): boolean => duration > 0 && time / duration >= FINISHED_AT;

export class FinishedTracker {
    private current: (WatchedMovie & { type: string; duration: number; coreAtEnd: boolean; videoAtEnd: boolean | null }) | null = null;

    // call this while something plays. returns the movie before it, if that one was finished
    sample(sample: PlayerSample, now: number): WatchedMovie | null {
        const finished = this.current && this.current.id !== sample.id ? this.close() : null;
        this.current ??= { id: sample.id, name: sample.name, type: sample.type, startedAt: now, duration: 0, coreAtEnd: false, videoAtEnd: null };
        // Stremio doesn't notice every jump back (skip buttons, plugins), the video knows
        if (sample.video && sample.video.duration > 0) {
            // kept, an unloaded video has no length anymore
            this.current.duration = sample.video.duration * 1000;
            this.current.videoAtEnd = isFinished(sample.video.time, sample.video.duration);
        }
        this.current.coreAtEnd = isFinished(sample.time, this.current.duration);
        return finished;
    }

    // the player was closed
    close(): WatchedMovie | null {
        const last = this.current;
        this.current = null;
        if (!last || last.type !== "movie" || !last.coreAtEnd || last.videoAtEnd === false) return null;
        return { id: last.id, name: last.name, startedAt: last.startedAt };
    }

    get playing(): string | null {
        return this.current?.id ?? null;
    }
}
