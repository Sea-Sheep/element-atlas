import { readFile, writeFile } from "node:fs/promises";
import { formatVersion } from "../site/data/releases.mjs";

const [buildNumber, indexPath = new URL("../site/index.html", import.meta.url)] = process.argv.slice(2);
if (!/^[1-9]\d*$/.test(buildNumber ?? "")) {
  throw new Error("Usage: node scripts/stamp-version.mjs <positive build number> [path to index.html]");
}

const html = await readFile(indexPath, "utf8");
const marker = /(<meta name="atlas-build" content=")\d*(">)/g;
if ([...html.matchAll(marker)].length !== 1) throw new Error("Expected exactly one atlas-build meta tag");
await writeFile(indexPath, html.replace(marker, (_, start, end) => start + buildNumber + end));
console.log(formatVersion(buildNumber));
