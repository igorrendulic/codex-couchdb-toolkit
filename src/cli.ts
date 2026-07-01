#!/usr/bin/env node
import { Command } from "commander";

import { activeClient } from "./app.js";
import { ConfigStore } from "./storage/config-store.js";
import { startMcpServer } from "./mcp/server.js";

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

async function readPassword(options: { password?: string; passwordStdin?: boolean }): Promise<string> {
  if (options.password) {
    return options.password;
  }
  if (options.passwordStdin) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString("utf8").trimEnd();
  }
  throw new Error("Provide --password-stdin or --password for non-interactive login");
}

const program = new Command();

program
  .name("couchdb-agent")
  .description("Read-only CouchDB investigation CLI and MCP server for Codex.")
  .version("0.1.0");

program
  .command("login")
  .requiredOption("--profile <name>")
  .requiredOption("--url <url>")
  .requiredOption("--username <username>")
  .option("--password <password>")
  .option("--password-stdin", "Read password from stdin")
  .action(async (options) => {
    const store = new ConfigStore();
    const profile = await store.saveProfile({
      name: options.profile,
      url: options.url,
      username: options.username,
      password: await readPassword(options)
    });
    printJson({ profile, active: true });
  });

const profiles = program.command("profiles").description("Manage CouchDB profiles.");

profiles.command("list").action(async () => {
  const store = new ConfigStore();
  printJson({
    active: (await store.getActiveProfile())?.name,
    profiles: await store.listProfiles()
  });
});

profiles.command("use").argument("<name>").action(async (name) => {
  const store = new ConfigStore();
  printJson(await store.setActiveProfile(name));
});

const recipes = program.command("recipes").description("Manage reusable investigation recipes.");

recipes.command("list").action(async () => {
  const store = new ConfigStore();
  printJson((await store.getRecipeStore()).list());
});

recipes
  .command("suggest")
  .argument("<prompt>")
  .option("--limit <limit>", "Maximum suggestions", (value) => Number.parseInt(value, 10), 5)
  .action(async (prompt, options) => {
    const store = new ConfigStore();
    printJson((await store.getRecipeStore()).suggest(prompt, options.limit));
  });

recipes
  .command("save")
  .requiredOption("--label <label>")
  .requiredOption("--description <description>")
  .option("--database <database...>")
  .option("--code-anchor <codeAnchor...>")
  .option("--step <step...>")
  .action(async (options) => {
    const store = new ConfigStore();
    printJson(
      await store.saveRecipe({
        label: options.label,
        description: options.description,
        databases: options.database ?? [],
        codeAnchors: options.codeAnchor ?? [],
        steps: options.step ?? []
      })
    );
  });

program.command("db-list").action(async () => {
  printJson(await (await activeClient()).dbList());
});

program.command("mcp").description("Start the stdio MCP server.").action(async () => {
  await startMcpServer();
});

program.parseAsync().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
