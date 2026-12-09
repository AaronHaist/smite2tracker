// Prints the release notes for the version in package.json (used by the release workflow).
import { readFileSync } from "node:fs";
import { releaseMarkdown } from "../server/changelog.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
process.stdout.write(releaseMarkdown(pkg.shortVersion) || `Smite 2 Tracker ${pkg.shortVersion}\n`);
