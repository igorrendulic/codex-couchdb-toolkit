import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { ConfigStore } from "../src/storage/config-store.js";
import { MemoryCredentialStore } from "../src/storage/credentials.js";

describe("ConfigStore", () => {
  test("stores profile metadata in JSON and credentials in the credential store", async () => {
    const dir = await mkdtemp(join(tmpdir(), "couchdb-agent-"));
    const configPath = join(dir, "config.json");
    const credentials = new MemoryCredentialStore();
    const store = new ConfigStore({ configPath, credentials });

    await store.saveProfile({
      name: "prod-readonly",
      url: "https://couch.example.test",
      username: "igor",
      password: "secret"
    });

    const raw = await store.readRawConfig();
    expect(JSON.stringify(raw)).not.toContain("secret");

    const profile = await store.getActiveProfileWithCredentials();
    expect(profile).toMatchObject({
      name: "prod-readonly",
      url: "https://couch.example.test",
      username: "igor",
      password: "secret"
    });

    await rm(dir, { recursive: true, force: true });
  });
});
