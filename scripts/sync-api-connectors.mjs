// Copy each shared API connector from the extension that owns it into every other extension that ships it.
// A connection is keyed by connector name and the platform uses the first definition it finds, so copies must
// match the original exactly. Run after changing the original: node scripts/sync-api-connectors.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

// Connector name -> the extension whose copy is the original (edited in the Developer Instance there).
export const OWNERS = { "xero-api": "xero-official" };

const read = (plugin) => JSON.parse(readFileSync(`plugins/${plugin}/.api.json`, "utf8"));
let updated = 0;
for (const plugin of readdirSync("plugins")) {
  const file = `plugins/${plugin}/.api.json`;
  if (!existsSync(file)) continue;
  const doc = read(plugin);
  let changed = false;
  for (const name of Object.keys(doc.apiConnectors ?? {})) {
    const owner = OWNERS[name];
    if (!owner || owner === plugin) continue;
    const original = read(owner).apiConnectors[name];
    if (JSON.stringify(doc.apiConnectors[name]) !== JSON.stringify(original)) {
      doc.apiConnectors[name] = original;
      changed = true;
    }
  }
  if (changed) {
    writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
    updated += 1;
    console.log(`updated ${file}`);
  }
}
console.log(updated ? `${updated} file(s) updated` : "all copies already match");
