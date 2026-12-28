// Which GitHub release counts as a new version

export interface Release {
    version: string;
    tag: string;
}

// Public releases are tagged ocremio-1.2.3. Anything else, like a test version, isn't announced.
export function publicRelease(release: unknown): Release | null {
    const { tag_name: tag, draft, prerelease } = (release ?? {}) as Record<string, unknown>;
    if (typeof tag !== "string" || draft || prerelease) return null;
    const version = /^ocremio-(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
    return version ? { version, tag } : null;
}

// latest is a public version, current can also be a test version like 1.2.3-beta.1, which comes before 1.2.3
export function isNewer(latest: string, current: string): boolean {
    const numbers = (version: string) => version.split("-")[0].split(".").map(Number);
    const a = numbers(latest);
    const b = numbers(current);
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] > b[i];
    }
    return current.includes("-");
}
