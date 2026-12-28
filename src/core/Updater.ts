import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getLogger } from "../utils/logger";

// This is a personal build. The original's update check and downloader were taken out on
// purpose: they point at the original project's releases, which would replace this app.
// Our own releases are only announced, see controllers/updateController.ts. The original's
// versions come in through git, see UPDATING.md.
class Updater {
    private static logger = getLogger("Updater");
    private static versionCache: string | null = null;

    public static getCurrentVersion(): string {
        if (this.versionCache) return this.versionCache;
        try {
            this.versionCache = readFileSync(join(__dirname, "../", "../", "version"), "utf-8").trim();
            return this.versionCache;
        } catch (error) {
            this.logger.error(`Failed to read version file: ${(error as Error).message}`);
            return "0.0.0";
        }
    }
}

export default Updater;
