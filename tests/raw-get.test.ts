import { CouchDbClient } from "../src/couchdb/client.js";

describe("CouchDbClient raw GET", () => {
  test("rejects absolute URLs so raw_get cannot fetch arbitrary origins", async () => {
    const client = new CouchDbClient({
      baseUrl: "https://couch.example.test",
      username: "igor",
      password: "secret",
      fetch: async () => new Response("{}")
    });

    await expect(client.rawGet("https://evil.example.test/_all_dbs")).rejects.toThrow(
      "raw_get accepts only relative CouchDB paths"
    );
  });

  test("caps JSON payloads and reports truncation metadata", async () => {
    const docs = Array.from({ length: 5 }, (_, index) => ({ id: `doc-${index}` }));
    const client = new CouchDbClient({
      baseUrl: "https://couch.example.test/root",
      username: "igor",
      password: "secret",
      fetch: async (url, init) => {
        expect(String(url)).toBe("https://couch.example.test/root/db/_all_docs");
        expect(init?.headers).toMatchObject({
          authorization: expect.stringMatching(/^Basic /)
        });
        return Response.json({ rows: docs });
      },
      defaultLimit: 2
    });

    const result = await client.rawGet("/db/_all_docs");

    expect(result.data).toEqual({ rows: docs.slice(0, 2) });
    expect(result.meta).toMatchObject({
      truncated: true,
      limit: 2,
      originalRows: 5
    });
  });
});
