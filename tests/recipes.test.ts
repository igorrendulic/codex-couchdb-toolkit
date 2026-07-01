import { RecipeStore } from "../src/storage/recipes.js";

describe("RecipeStore", () => {
  test("suggests recipes by prompt terms and code anchors without storing result payloads", () => {
    const store = new RecipeStore([
      {
        id: "resolve-user-email",
        label: "Resolve user email",
        description: "Resolve email to address, profile, last_seen, and userdb payload decoding",
        databases: ["webauthn_users", "user_profile"],
        codeAnchors: ["@/src/mybackend_utils.go", "frontend JSON payload decoder"],
        steps: ["Find user", "Inspect profile", "Decode userdb payload"],
        createdAt: "2026-06-30T00:00:00.000Z",
        updatedAt: "2026-06-30T00:00:00.000Z"
      }
    ]);

    const matches = store.suggest("Resolve igor@mail.io using frontend payload decode logic");

    expect(matches).toHaveLength(1);
    expect(JSON.stringify(matches[0])).not.toContain("igor@mail.io");
  });
});
