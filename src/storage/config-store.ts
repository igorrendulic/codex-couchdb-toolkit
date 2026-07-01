import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

import type { CredentialStore } from "./credentials.js";
import { KeychainCredentialStore } from "./credentials.js";
import { RecipeStore, type Recipe, type RecipeInput } from "./recipes.js";

export interface ProfileMetadata {
  name: string;
  url: string;
  username: string;
}

export interface ProfileWithCredentials extends ProfileMetadata {
  password: string;
}

export interface SaveProfileInput extends ProfileMetadata {
  password: string;
}

export interface AgentConfig {
  activeProfile?: string;
  profiles: ProfileMetadata[];
  recipes: Recipe[];
}

export interface ConfigStoreOptions {
  configPath?: string;
  credentials?: CredentialStore;
}

const DEFAULT_CONFIG: AgentConfig = {
  profiles: [],
  recipes: []
};

export function defaultConfigPath(): string {
  return join(homedir(), ".config", "couchdb-agent", "config.json");
}

function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.username || parsed.password) {
    throw new Error("Profile URL must not contain embedded credentials");
  }
  parsed.hash = "";
  return parsed.toString().replace(/\/$/, "");
}

export class ConfigStore {
  readonly configPath: string;
  private readonly credentials: CredentialStore;

  constructor(options: ConfigStoreOptions = {}) {
    this.configPath = options.configPath ?? defaultConfigPath();
    this.credentials = options.credentials ?? new KeychainCredentialStore();
  }

  async readRawConfig(): Promise<AgentConfig> {
    try {
      const raw = await readFile(this.configPath, "utf8");
      const parsed = JSON.parse(raw) as Partial<AgentConfig>;
      return {
        ...DEFAULT_CONFIG,
        ...parsed,
        profiles: parsed.profiles ?? [],
        recipes: parsed.recipes ?? []
      };
    } catch (error) {
      const maybeError = error as NodeJS.ErrnoException;
      if (maybeError.code === "ENOENT") {
        return { ...DEFAULT_CONFIG, profiles: [], recipes: [] };
      }
      throw error;
    }
  }

  async writeRawConfig(config: AgentConfig): Promise<void> {
    await mkdir(dirname(this.configPath), { recursive: true });
    await writeFile(this.configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  }

  async saveProfile(input: SaveProfileInput): Promise<ProfileMetadata> {
    const config = await this.readRawConfig();
    const profile: ProfileMetadata = {
      name: input.name,
      url: normalizeUrl(input.url),
      username: input.username
    };

    const existing = config.profiles.findIndex((item) => item.name === profile.name);
    if (existing >= 0) {
      config.profiles[existing] = profile;
    } else {
      config.profiles.push(profile);
    }
    config.activeProfile = profile.name;

    await this.credentials.set(profile.name, profile.username, input.password);
    await this.writeRawConfig(config);
    return profile;
  }

  async listProfiles(): Promise<ProfileMetadata[]> {
    const config = await this.readRawConfig();
    return config.profiles;
  }

  async getActiveProfile(): Promise<ProfileMetadata | undefined> {
    const config = await this.readRawConfig();
    const active = config.activeProfile ?? config.profiles[0]?.name;
    return config.profiles.find((profile) => profile.name === active);
  }

  async setActiveProfile(name: string): Promise<ProfileMetadata> {
    const config = await this.readRawConfig();
    const profile = config.profiles.find((item) => item.name === name);
    if (!profile) {
      throw new Error(`Unknown profile: ${name}`);
    }
    config.activeProfile = name;
    await this.writeRawConfig(config);
    return profile;
  }

  async getActiveProfileWithCredentials(): Promise<ProfileWithCredentials> {
    const profile = await this.getActiveProfile();
    if (!profile) {
      throw new Error("No active CouchDB profile. Run `couchdb-agent login` first.");
    }

    const password = await this.credentials.get(profile.name, profile.username);
    if (!password) {
      throw new Error(`Missing credentials for profile ${profile.name}`);
    }

    return { ...profile, password };
  }

  async getRecipeStore(): Promise<RecipeStore> {
    const config = await this.readRawConfig();
    return new RecipeStore(config.recipes);
  }

  async saveRecipe(input: RecipeInput): Promise<Recipe> {
    const config = await this.readRawConfig();
    const store = new RecipeStore(config.recipes);
    const recipe = store.save(input);
    config.recipes = store.list();
    await this.writeRawConfig(config);
    return recipe;
  }
}

