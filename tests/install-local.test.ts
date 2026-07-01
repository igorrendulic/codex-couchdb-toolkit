import { join } from "node:path";

import { createInstallPlan, upsertMarketplaceEntry } from "../src/install-local.js";

describe("local installer", () => {
  test("plans the default local install steps with absolute MCP command path", () => {
    const repoRoot = "/work/codex-couchdb-toolkit";

    const plan = createInstallPlan({ repoRoot, homeDir: "/home/igor" });

    expect(plan.actions.map((action) => action.label)).toEqual([
      "Install npm dependencies if needed",
      "Build package",
      "Link CLI globally",
      "Register Codex MCP server",
      "Link plugin into personal marketplace workspace",
      "Ensure personal marketplace entry",
      "Install Codex plugin from personal marketplace"
    ]);
    expect(plan.actions[3]?.command).toEqual([
      "codex",
      "mcp",
      "add",
      "codex-couchdb-toolkit",
      "--",
      "node",
      join(repoRoot, "dist", "cli.js"),
      "mcp"
    ]);
  });

  test("supports a CLI-only install plan", () => {
    const plan = createInstallPlan({
      repoRoot: "/work/codex-couchdb-toolkit",
      homeDir: "/home/igor",
      cliOnly: true
    });

    expect(plan.actions.map((action) => action.label)).toEqual([
      "Install npm dependencies if needed",
      "Build package",
      "Link CLI globally"
    ]);
  });

  test("upserts the personal marketplace entry while preserving existing plugins", () => {
    const marketplace = upsertMarketplaceEntry({
      existing: {
        name: "personal",
        interface: { displayName: "Personal Tools" },
        plugins: [
          {
            name: "other-tool",
            source: { source: "local", path: "./plugins/other-tool" },
            policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
            category: "Productivity"
          }
        ]
      },
      pluginName: "codex-couchdb-toolkit",
      pluginPath: "./plugins/codex-couchdb-toolkit"
    });

    expect(marketplace).toEqual({
      name: "personal",
      interface: { displayName: "Personal Tools" },
      plugins: [
        {
          name: "other-tool",
          source: { source: "local", path: "./plugins/other-tool" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Productivity"
        },
        {
          name: "codex-couchdb-toolkit",
          source: { source: "local", path: "./plugins/codex-couchdb-toolkit" },
          policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
          category: "Developer Tools"
        }
      ]
    });
  });
});
