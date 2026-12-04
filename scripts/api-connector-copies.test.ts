import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A connection is keyed by connector name and the platform uses the first definition it finds, so an API
// connector shipped by several extensions (Xero Accounting carries a copy of Xero Official's xero-api so its
// tiles can use it) must be the same everywhere. Fix a mismatch with: node scripts/sync-api-connectors.mjs
const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canonical(x)]))
  : v;

describe("API connectors shipped by more than one extension", () => {
  const copies = new Map<string, { plugin: string; json: string }[]>();
  for (const plugin of readdirSync("plugins")) {
    const file = `plugins/${plugin}/.api.json`;
    if (!existsSync(file)) continue;
    const connectors: Record<string, unknown> = JSON.parse(readFileSync(file, "utf8")).apiConnectors ?? {};
    for (const [name, definition] of Object.entries(connectors)) {
      copies.set(name, [...(copies.get(name) ?? []), { plugin, json: JSON.stringify(canonical(definition)) }]);
    }
  }

  it("ships xero-api in Xero Official and Xero Accounting", () => {
    expect((copies.get("xero-api") ?? []).map((c) => c.plugin).sort()).toEqual(expect.arrayContaining(["xero-accounting", "xero-official"]));
  });

  it("keeps every copy identical to the others", () => {
    for (const [name, list] of copies) {
      for (const copy of list.slice(1)) {
        expect(copy.json, `${name} in ${copy.plugin} differs from ${list[0].plugin}: run node scripts/sync-api-connectors.mjs`).toBe(list[0].json);
      }
    }
  });
});
