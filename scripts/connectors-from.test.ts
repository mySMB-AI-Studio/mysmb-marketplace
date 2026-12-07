import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateConnectorsFrom } from "./connectors-from";

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

/** A throwaway plugin dir shipping the given MCP servers and API connectors. */
function pluginDir(servers: string[], apiConnectors: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), "connectors-from-"));
  dirs.push(dir);
  writeFileSync(join(dir, ".mcp.json"), JSON.stringify({ mcpServers: Object.fromEntries(servers.map((s) => [s, { type: "http" }])) }));
  if (apiConnectors.length > 0) {
    writeFileSync(join(dir, ".api.json"), JSON.stringify({ apiConnectors: Object.fromEntries(apiConnectors.map((c) => [c, {}])) }));
  }
  return dir;
}

const official = pluginDir(["xero-official"], ["xero-api"]);
const own = pluginDir(["ledger"]);
const dirOf = (name: string) => (name === "xero-official" ? official : null);
const check = (declared: unknown) => validateConnectorsFrom("pack", declared, own, dirOf);

describe("validateConnectorsFrom", () => {
  it("accepts an API connector and an MCP server another package ships", () => {
    expect(check({ "xero-api": "xero-official", "xero-official": "xero-official" })).toEqual([]);
  });

  it.each([
    ["a value that is not an object", ["xero-api"], /must be an object/],
    ["a package that is not in the marketplace", { "xero-api": "xero-gone" }, /not in marketplace\.json/],
    ["a connector the named package does not ship", { "xero-files": "xero-official" }, /does not ship it/],
    ["a connector this package ships itself", { ledger: "xero-official" }, /shipped by this package itself/],
    ["a connector credited to this package", { "xero-api": "pack" }, /credited to this package/],
    ["a package name that is not a string", { "xero-api": 3 }, /expected the name of the package/],
    ["a bad connector name", { "bad name": "xero-official" }, /not a connector name/],
  ])("refuses %s", (_label, declared, message) => {
    expect(check(declared).join("\n")).toMatch(message);
  });
});
