import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (path: string) => JSON.parse(readFileSync(join(root, path), "utf8"));

describe("Xero Projects portal time entries read through Xero Projects API", () => {
  const map = read("plugins/xero-projects/portal-data-maps/staffed-employee-time-entries.json");
  const manifest = read("plugins/xero-projects/.claude-plugin/plugin.json");
  const operations = read("plugins/xero-official/.api.json").apiConnectors["xero-projects-api"].operations;

  it("names a connector the package may use", () => {
    expect(map.source.mcpServer).toBe("xero-projects-api");
    expect(manifest.connectorsFrom["xero-projects-api"]).toBe("xero-official");
  });

  it("calls only read operations that exist, with inputs they take", () => {
    const calls: { tool: string; inputs: string[] }[] = [
      {
        tool: map.source.tool,
        inputs: [
          ...Object.keys(map.source.args ?? {}),
          ...map.source.forEach.map((d: { param: string }) => d.param),
          ...map.filters
            .map((f: { param: string }) => f.param)
            .filter((p: string) => !map.source.forEach.some((d: { filter?: string }) => d.filter === p)),
        ],
      },
      ...map.source.forEach
        .filter((d: { from?: unknown }) => d.from)
        .map((d: { from: { tool: string; args: Record<string, unknown> } }) => ({ tool: d.from.tool, inputs: Object.keys(d.from.args) })),
      ...map.source.lookups.map((l: { tool: string; args: Record<string, unknown> }) => ({ tool: l.tool, inputs: Object.keys(l.args) })),
    ];
    expect(calls).toHaveLength(4);
    for (const call of calls) {
      const operation = operations[call.tool];
      expect(operation, call.tool).toBeDefined();
      expect(operation.effect, call.tool).toBe("read");
      for (const input of call.inputs) expect(Object.keys(operation.input), `${call.tool}.${input}`).toContain(input);
    }
  });

  it("the tile no longer names our own Xero Projects server", () => {
    const tile = read("plugins/xero-projects/portal-widgets/employee-time-entries.json");
    expect(tile.connectorsUsed).toEqual(["xero-projects-api"]);
    expect(tile.dataProvider.recipe.mapId).toBe(map.id);
  });
});
