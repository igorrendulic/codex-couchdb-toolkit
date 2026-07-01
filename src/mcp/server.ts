import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { CouchDbClient } from "../couchdb/client.js";
import { ConfigStore } from "../storage/config-store.js";

function jsonContent(value: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(value, null, 2)
      }
    ]
  };
}

async function clientFor(store: ConfigStore): Promise<CouchDbClient> {
  const profile = await store.getActiveProfileWithCredentials();
  return new CouchDbClient({
    baseUrl: profile.url,
    username: profile.username,
    password: profile.password
  });
}

export function createMcpServer(store = new ConfigStore()): McpServer {
  const server = new McpServer(
    {
      name: "codex-couchdb-toolkit",
      version: "0.1.0"
    },
    {
      instructions:
        "Read-only CouchDB investigation tools. Use profile tools first, prefer targeted document/view/Mango reads, keep result limits conservative, and save reusable investigation recipes without storing query result payloads."
    }
  );

  server.registerTool(
    "profile_list",
    {
      description: "List configured CouchDB profiles without credentials.",
      inputSchema: {}
    },
    async () => jsonContent({ active: (await store.getActiveProfile())?.name, profiles: await store.listProfiles() })
  );

  server.registerTool(
    "profile_active",
    {
      description: "Return the active CouchDB profile without credentials.",
      inputSchema: {}
    },
    async () => jsonContent(await store.getActiveProfile())
  );

  server.registerTool(
    "db_list",
    {
      description: "List databases from the active CouchDB profile with conservative result limits.",
      inputSchema: {
        limit: z.number().int().positive().optional()
      }
    },
    async ({ limit }) => jsonContent(await (await clientFor(store)).dbList(limit))
  );

  server.registerTool(
    "doc_get",
    {
      description: "Read one CouchDB document by database and document id.",
      inputSchema: {
        database: z.string(),
        docId: z.string(),
        limit: z.number().int().positive().optional()
      }
    },
    async ({ database, docId, limit }) => jsonContent(await (await clientFor(store)).docGet(database, docId, limit))
  );

  server.registerTool(
    "doc_head_or_exists",
    {
      description: "Check whether one CouchDB document exists without returning its body.",
      inputSchema: {
        database: z.string(),
        docId: z.string()
      }
    },
    async ({ database, docId }) => jsonContent(await (await clientFor(store)).docHeadOrExists(database, docId))
  );

  server.registerTool(
    "mango_find",
    {
      description: "Run a read-only Mango _find query against one CouchDB database.",
      inputSchema: {
        database: z.string(),
        selector: z.record(z.string(), z.unknown()),
        fields: z.array(z.string()).optional(),
        sort: z.array(z.unknown()).optional(),
        limit: z.number().int().positive().optional()
      }
    },
    async ({ database, selector, fields, sort, limit }) =>
      jsonContent(await (await clientFor(store)).mangoFind(database, { selector, fields, sort, limit }))
  );

  server.registerTool(
    "view_query",
    {
      description: "Query one CouchDB design document view.",
      inputSchema: {
        database: z.string(),
        design: z.string(),
        view: z.string(),
        params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
        limit: z.number().int().positive().optional()
      }
    },
    async ({ database, design, view, params, limit }) =>
      jsonContent(await (await clientFor(store)).viewQuery({ database, design, view, params, limit }))
  );

  server.registerTool(
    "raw_get",
    {
      description: "Read a relative CouchDB path from the active profile. Absolute URLs are rejected.",
      inputSchema: {
        path: z.string(),
        limit: z.number().int().positive().optional()
      }
    },
    async ({ path, limit }) => jsonContent(await (await clientFor(store)).rawGet(path, limit))
  );

  server.registerTool(
    "recipe_list",
    {
      description: "List saved investigation recipes. Recipes contain workflow metadata only, not result payloads.",
      inputSchema: {}
    },
    async () => jsonContent((await store.getRecipeStore()).list())
  );

  server.registerTool(
    "recipe_suggest",
    {
      description: "Suggest saved investigation recipes for a natural-language prompt.",
      inputSchema: {
        prompt: z.string(),
        limit: z.number().int().positive().optional()
      }
    },
    async ({ prompt, limit }) => jsonContent((await store.getRecipeStore()).suggest(prompt, limit))
  );

  server.registerTool(
    "recipe_save",
    {
      description: "Save a reusable investigation recipe. Do not include query result payloads or secrets.",
      inputSchema: {
        label: z.string(),
        description: z.string(),
        databases: z.array(z.string()).default([]),
        codeAnchors: z.array(z.string()).default([]),
        steps: z.array(z.string()).default([])
      }
    },
    async (input) => jsonContent(await store.saveRecipe(input))
  );

  return server;
}

export async function startMcpServer(store = new ConfigStore()): Promise<void> {
  const server = createMcpServer(store);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
