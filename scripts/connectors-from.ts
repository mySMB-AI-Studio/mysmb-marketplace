/**
 * `connectorsFrom` validator.
 *
 * A package's `plugin.json` may name connectors its tiles read through but ANOTHER package
 * ships: `{ "connectorsFrom": { "xero-api": "xero-official" } }` (connector name → the
 * package that ships it). myHub's bundle check (packages/shared/src/plugins/authoring/
 * validate.ts, `validateConnectorsFrom`) accepts those tiles and checks what one bundle can
 * show. This validator checks what only the repo can: the named package is in
 * marketplace.json and really ships that connector, in `.mcp.json` or `.api.json`.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SERVER_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const PLUGIN_NAME = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_ENTRIES = 20;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function readJson(path: string): unknown {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Every connector a plugin dir ships: MCP servers and API connectors. */
export function shippedConnectors(pluginDir: string): Set<string> {
  const mcp = readJson(join(pluginDir, ".mcp.json"));
  const api = readJson(join(pluginDir, ".api.json"));
  return new Set([
    ...(isRecord(mcp) && isRecord(mcp.mcpServers) ? Object.keys(mcp.mcpServers) : []),
    ...(isRecord(api) && isRecord(api.apiConnectors) ? Object.keys(api.apiConnectors) : []),
  ]);
}

/**
 * Errors for one package's `connectorsFrom` (empty = valid). Callers only invoke this for
 * manifests that HAVE the key. `pluginDirOf` resolves another package's directory from its
 * marketplace name (null: no such entry).
 */
export function validateConnectorsFrom(
  pluginName: string,
  declared: unknown,
  pluginDir: string,
  pluginDirOf: (name: string) => string | null,
): string[] {
  if (!isRecord(declared)) return ["must be an object of connector name to package name"];
  const entries = Object.entries(declared);
  const errors: string[] = [];
  if (entries.length > MAX_ENTRIES) errors.push(`names more than ${MAX_ENTRIES} connectors`);
  const own = shippedConnectors(pluginDir);
  for (const [connector, owner] of entries) {
    if (!SERVER_NAME.test(connector)) {
      errors.push(`"${connector}" is not a connector name`);
      continue;
    }
    if (typeof owner !== "string" || !PLUGIN_NAME.test(owner)) {
      errors.push(`"${connector}": expected the name of the package that ships it`);
      continue;
    }
    if (own.has(connector)) {
      errors.push(`"${connector}" is shipped by this package itself, remove one of the two`);
      continue;
    }
    if (owner === pluginName) {
      errors.push(`"${connector}" is credited to this package, which does not ship it`);
      continue;
    }
    const dir = pluginDirOf(owner);
    if (dir === null) errors.push(`"${connector}": package "${owner}" is not in marketplace.json`);
    else if (!shippedConnectors(dir).has(connector)) errors.push(`"${connector}": package "${owner}" does not ship it`);
  }
  return errors;
}
