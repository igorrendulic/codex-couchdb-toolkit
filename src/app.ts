import { CouchDbClient } from "./couchdb/client.js";
import { ConfigStore } from "./storage/config-store.js";

export async function activeClient(configStore = new ConfigStore()): Promise<CouchDbClient> {
  const profile = await configStore.getActiveProfileWithCredentials();
  return new CouchDbClient({
    baseUrl: profile.url,
    username: profile.username,
    password: profile.password
  });
}

