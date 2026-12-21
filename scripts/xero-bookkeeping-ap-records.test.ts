import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("packaged Accounts Payable record calls", () => {
  it("keeps every packaged automation listed and its content hash valid", () => {
    const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, canonical(value)])) : v;
    const dir = "plugins/xero-bookkeeping-ap/content/automations";
    const files = readdirSync(dir).sort();
    // The extension grows as automations are added in the Developer Instance, so compare with plugin.json rather than a fixed count.
    const listed: string[] = JSON.parse(readFileSync("plugins/xero-bookkeeping-ap/.claude-plugin/plugin.json", "utf8")).content.automations;
    expect(files.length).toBeGreaterThan(0);
    expect(files).toEqual(listed.map((p) => p.replace("content/automations/", "")).sort());
    for (const file of files) {
      const { contentHash, ...body } = JSON.parse(readFileSync(`${dir}/${file}`, "utf8"));
      expect(contentHash, file).toBe(createHash("sha256").update(JSON.stringify(canonical(body))).digest("hex"));
    }
  });
  it("runs the actual Python nodes against synthetic workspace and connector APIs", () => {
    const result = spawnSync(process.platform === "win32" ? "python" : "python3", ["scripts/xero-bookkeeping-ap-records.test.py"], { encoding: "utf8" });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    // A cold Python start on a busy runner can pass the 5 s default.
  }, 30_000);
});
