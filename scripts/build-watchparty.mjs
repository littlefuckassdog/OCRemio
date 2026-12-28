// Builds the watch party script from vendor/stremiosync into dist/watchparty.js
import { writeFileSync } from "node:fs";
import { build } from "../vendor/stremiosync/build.mjs";

writeFileSync(new URL("../dist/watchparty.js", import.meta.url), build("1.4.2"));
