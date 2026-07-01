import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, realpath, symlink, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawn } from "node:child_process";

const PLUGIN_NAME = "codex-couchdb-toolkit";
const MARKETPLACE_NAME = "personal";
const MARKETPLACE_ENTRY_PATH = "./plugins/codex-couchdb-toolkit";

export interface InstallOptions {
  repoRoot: string;
  homeDir?: string;
  cliOnly?: boolean;
  skipMcp?: boolean;
  skipPlugin?: boolean;
  dryRun?: boolean;
}

export interface InstallAction {
  label: string;
  kind:
    | "npm-install-if-needed"
    | "command"
    | "mcp-register"
    | "plugin-link"
    | "marketplace-upsert"
    | "plugin-install";
  command?: string[];
  target?: string;
}

export interface InstallPlan {
  repoRoot: string;
  homeDir: string;
  marketplacePath: string;
  pluginLinkPath: string;
  actions: InstallAction[];
}

interface MarketplacePluginEntry {
  name: string;
  source: {
    source: "local";
    path: string;
  };
  policy: {
    installation: "AVAILABLE" | "NOT_AVAILABLE" | "INSTALLED_BY_DEFAULT";
    authentication: "ON_INSTALL" | "ON_USE";
    products?: string[];
  };
  category: string;
}

interface Marketplace {
  name: string;
  interface: {
    displayName: string;
    [key: string]: unknown;
  };
  plugins: MarketplacePluginEntry[];
  [key: string]: unknown;
}

export function createInstallPlan(options: InstallOptions): InstallPlan {
  const repoRoot = resolve(options.repoRoot);
  const homeDir = options.homeDir ?? homedir();
  const marketplacePath = join(homeDir, ".agents", "plugins", "marketplace.json");
  const pluginLinkPath = join(homeDir, "plugins", PLUGIN_NAME);
  const mcpCommand = [
    "codex",
    "mcp",
    "add",
    PLUGIN_NAME,
    "--",
    "node",
    join(repoRoot, "dist", "cli.js"),
    "mcp"
  ];

  const actions: InstallAction[] = [
    { label: "Install npm dependencies if needed", kind: "npm-install-if-needed", command: ["npm", "install"] },
    { label: "Build package", kind: "command", command: ["npm", "run", "build"] },
    { label: "Link CLI globally", kind: "command", command: ["npm", "link"] }
  ];

  if (!options.cliOnly && !options.skipMcp) {
    actions.push({ label: "Register Codex MCP server", kind: "mcp-register", command: mcpCommand });
  }

  if (!options.cliOnly && !options.skipPlugin) {
    actions.push(
      {
        label: "Link plugin into personal marketplace workspace",
        kind: "plugin-link",
        target: pluginLinkPath
      },
      {
        label: "Ensure personal marketplace entry",
        kind: "marketplace-upsert",
        target: marketplacePath
      },
      {
        label: "Install Codex plugin from personal marketplace",
        kind: "plugin-install",
        command: ["codex", "plugin", "add", `${PLUGIN_NAME}@${MARKETPLACE_NAME}`]
      }
    );
  }

  return { repoRoot, homeDir, marketplacePath, pluginLinkPath, actions };
}

export function upsertMarketplaceEntry(options: {
  existing?: Partial<Marketplace>;
  pluginName?: string;
  pluginPath?: string;
}): Marketplace {
  const pluginName = options.pluginName ?? PLUGIN_NAME;
  const pluginPath = options.pluginPath ?? MARKETPLACE_ENTRY_PATH;
  const existing = options.existing ?? {};
  const plugins = Array.isArray(existing.plugins) ? [...existing.plugins] : [];
  const nextEntry: MarketplacePluginEntry = {
    name: pluginName,
    source: { source: "local", path: pluginPath },
    policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
    category: "Developer Tools"
  };
  const existingIndex = plugins.findIndex((plugin) => plugin.name === pluginName);

  if (existingIndex === -1) {
    plugins.push(nextEntry);
  } else {
    plugins[existingIndex] = nextEntry;
  }

  return {
    ...existing,
    name: typeof existing.name === "string" ? existing.name : MARKETPLACE_NAME,
    interface: {
      displayName:
        existing.interface && typeof existing.interface.displayName === "string"
          ? existing.interface.displayName
          : "Personal",
      ...(existing.interface ?? {})
    },
    plugins
  };
}

export async function runInstall(options: InstallOptions): Promise<void> {
  const plan = createInstallPlan(options);
  printPlan(plan, Boolean(options.dryRun));

  for (const action of plan.actions) {
    if (options.dryRun) {
      continue;
    }

    await runAction(plan, action);
  }
}

function printPlan(plan: InstallPlan, dryRun: boolean): void {
  process.stdout.write(`${dryRun ? "Dry run: " : ""}local install for ${PLUGIN_NAME}\n`);
  for (const action of plan.actions) {
    const detail = action.command ? `: ${formatCommand(action.command)}` : action.target ? `: ${action.target}` : "";
    process.stdout.write(`- ${action.label}${detail}\n`);
  }
}

async function runAction(plan: InstallPlan, action: InstallAction): Promise<void> {
  switch (action.kind) {
    case "npm-install-if-needed":
      if (!existsSync(join(plan.repoRoot, "node_modules"))) {
        await runCommand(["npm", "install"], plan.repoRoot);
      }
      return;
    case "command":
      await runCommand(requiredCommand(action), plan.repoRoot);
      return;
    case "mcp-register":
      await runCommand(["codex", "mcp", "remove", PLUGIN_NAME], plan.repoRoot, { allowFailure: true });
      await runCommand(requiredCommand(action), plan.repoRoot);
      return;
    case "plugin-link":
      await ensurePluginSymlink(plan.repoRoot, plan.pluginLinkPath);
      return;
    case "marketplace-upsert":
      await ensureMarketplace(plan.marketplacePath);
      return;
    case "plugin-install":
      await runCommand(requiredCommand(action), plan.repoRoot);
      return;
  }
}

function requiredCommand(action: InstallAction): string[] {
  if (!action.command) {
    throw new Error(`Action ${action.label} does not have a command`);
  }
  return action.command;
}

async function runCommand(command: string[], cwd: string, options: { allowFailure?: boolean } = {}): Promise<void> {
  process.stdout.write(`$ ${formatCommand(command)}\n`);
  const [executable, ...args] = command;
  if (!executable) {
    throw new Error("Cannot run an empty command");
  }

  const exitCode = await new Promise<number | null>((resolveExit, reject) => {
    const child = spawn(executable, args, { cwd, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", resolveExit);
  });

  if (exitCode !== 0 && !options.allowFailure) {
    throw new Error(`Command failed with exit code ${exitCode}: ${formatCommand(command)}`);
  }
}

async function ensurePluginSymlink(repoRoot: string, pluginLinkPath: string): Promise<void> {
  await mkdir(dirname(pluginLinkPath), { recursive: true });
  try {
    const existing = await lstat(pluginLinkPath);
    if (existing.isSymbolicLink()) {
      const existingTarget = await realpath(pluginLinkPath);
      if (existingTarget === repoRoot) {
        return;
      }
      await unlink(pluginLinkPath);
    } else {
      const existingTarget = await realpath(pluginLinkPath);
      if (existingTarget === repoRoot) {
        return;
      }
      throw new Error(`${pluginLinkPath} already exists and does not point to ${repoRoot}`);
    }
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }
  }
  await symlink(repoRoot, pluginLinkPath, "dir");
}

async function ensureMarketplace(marketplacePath: string): Promise<void> {
  await mkdir(dirname(marketplacePath), { recursive: true });
  const existing = await readMarketplace(marketplacePath);
  const next = upsertMarketplaceEntry({ existing });
  await writeFile(marketplacePath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
}

async function readMarketplace(marketplacePath: string): Promise<Partial<Marketplace> | undefined> {
  try {
    return JSON.parse(await readFile(marketplacePath, "utf8")) as Partial<Marketplace>;
  } catch (error) {
    if (isNotFoundError(error)) {
      return undefined;
    }
    throw error;
  }
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function formatCommand(command: string[]): string {
  return command.map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(" ");
}

export function parseInstallArgs(argv: string[]): Omit<InstallOptions, "repoRoot"> {
  const options: Omit<InstallOptions, "repoRoot"> = {};
  for (const arg of argv) {
    switch (arg) {
      case "--cli-only":
        options.cliOnly = true;
        break;
      case "--skip-mcp":
        options.skipMcp = true;
        break;
      case "--skip-plugin":
        options.skipPlugin = true;
        break;
      case "--dry-run":
        options.dryRun = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}
