import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const SERVICE = "couchdb-agent";

export interface CredentialStore {
  set(profile: string, username: string, password: string): Promise<void>;
  get(profile: string, username: string): Promise<string | undefined>;
  delete(profile: string, username: string): Promise<void>;
}

function account(profile: string, username: string): string {
  return `${profile}:${username}`;
}

export class MemoryCredentialStore implements CredentialStore {
  private readonly values = new Map<string, string>();

  async set(profile: string, username: string, password: string): Promise<void> {
    this.values.set(account(profile, username), password);
  }

  async get(profile: string, username: string): Promise<string | undefined> {
    return this.values.get(account(profile, username));
  }

  async delete(profile: string, username: string): Promise<void> {
    this.values.delete(account(profile, username));
  }
}

export class KeychainCredentialStore implements CredentialStore {
  async set(profile: string, username: string, password: string): Promise<void> {
    if (process.platform !== "darwin") {
      throw new Error("OS keychain storage currently supports macOS via the security command");
    }

    await execFileAsync("security", [
      "add-generic-password",
      "-a",
      account(profile, username),
      "-s",
      SERVICE,
      "-w",
      password,
      "-U"
    ]);
  }

  async get(profile: string, username: string): Promise<string | undefined> {
    if (process.platform !== "darwin") {
      throw new Error("OS keychain storage currently supports macOS via the security command");
    }

    try {
      const { stdout } = await execFileAsync("security", [
        "find-generic-password",
        "-a",
        account(profile, username),
        "-s",
        SERVICE,
        "-w"
      ]);
      return stdout.trimEnd();
    } catch (error) {
      const maybeError = error as { code?: number };
      if (maybeError.code === 44) {
        return undefined;
      }
      throw error;
    }
  }

  async delete(profile: string, username: string): Promise<void> {
    if (process.platform !== "darwin") {
      throw new Error("OS keychain storage currently supports macOS via the security command");
    }

    try {
      await execFileAsync("security", [
        "delete-generic-password",
        "-a",
        account(profile, username),
        "-s",
        SERVICE
      ]);
    } catch (error) {
      const maybeError = error as { code?: number };
      if (maybeError.code !== 44) {
        throw error;
      }
    }
  }
}

