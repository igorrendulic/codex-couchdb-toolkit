export interface CouchDbClientOptions {
  baseUrl: string;
  username: string;
  password: string;
  fetch?: typeof fetch;
  defaultLimit?: number;
  maxBytes?: number;
}

export interface ResultMeta {
  truncated: boolean;
  limit: number;
  originalRows?: number;
  bytes?: number;
}

export interface LimitedResult<T = unknown> {
  data: T;
  meta: ResultMeta;
}

export interface MangoFindOptions {
  selector: Record<string, unknown>;
  fields?: string[];
  sort?: unknown[];
  limit?: number;
}

export interface ViewQueryOptions {
  database: string;
  design: string;
  view: string;
  params?: Record<string, string | number | boolean>;
  limit?: number;
}

function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;
}

function ensureRelativePath(path: string): string {
  if (/^[a-z][a-z0-9+.-]*:/iu.test(path) || path.startsWith("//")) {
    throw new Error("raw_get accepts only relative CouchDB paths");
  }
  return path.startsWith("/") ? path : `/${path}`;
}

function trimBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/u, "");
}

function appendQuery(url: URL, params: Record<string, string | number | boolean> = {}): void {
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, String(value));
  }
}

function capRows(data: unknown, limit: number): { data: unknown; originalRows?: number } {
  if (Array.isArray(data)) {
    return {
      data: data.slice(0, limit),
      originalRows: data.length
    };
  }

  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const key of ["rows", "docs"]) {
      if (Array.isArray(record[key])) {
        return {
          data: {
            ...record,
            [key]: record[key].slice(0, limit)
          },
          originalRows: record[key].length
        };
      }
    }
  }

  return { data };
}

export class CouchDbClient {
  private readonly baseUrl: string;
  private readonly username: string;
  private readonly password: string;
  private readonly fetchImpl: typeof fetch;
  private readonly defaultLimit: number;
  private readonly maxBytes: number;

  constructor(options: CouchDbClientOptions) {
    this.baseUrl = trimBaseUrl(options.baseUrl);
    this.username = options.username;
    this.password = options.password;
    this.fetchImpl = options.fetch ?? fetch;
    this.defaultLimit = options.defaultLimit ?? 25;
    this.maxBytes = options.maxBytes ?? 256_000;
  }

  async dbList(limit?: number): Promise<LimitedResult> {
    return this.request("GET", "/_all_dbs", undefined, limit);
  }

  async docGet(database: string, docId: string, limit?: number): Promise<LimitedResult> {
    return this.request("GET", `/${encodeURIComponent(database)}/${encodeURIComponent(docId)}`, undefined, limit);
  }

  async docHeadOrExists(database: string, docId: string): Promise<{ exists: boolean; status: number; etag?: string }> {
    const response = await this.fetchImpl(this.url(`/${encodeURIComponent(database)}/${encodeURIComponent(docId)}`), {
      method: "HEAD",
      headers: this.headers()
    });
    return {
      exists: response.status >= 200 && response.status < 300,
      status: response.status,
      etag: response.headers.get("etag") ?? undefined
    };
  }

  async mangoFind(database: string, options: MangoFindOptions): Promise<LimitedResult> {
    const limit = options.limit ?? this.defaultLimit;
    return this.request(
      "POST",
      `/${encodeURIComponent(database)}/_find`,
      {
        selector: options.selector,
        fields: options.fields,
        sort: options.sort,
        limit
      },
      limit
    );
  }

  async viewQuery(options: ViewQueryOptions): Promise<LimitedResult> {
    const url = new URL(
      `${this.baseUrl}/${encodeURIComponent(options.database)}/_design/${encodeURIComponent(options.design)}/_view/${encodeURIComponent(options.view)}`
    );
    appendQuery(url, options.params);
    if (options.limit ?? this.defaultLimit) {
      url.searchParams.set("limit", String(options.limit ?? this.defaultLimit));
    }
    return this.fetchJson(url, { method: "GET", headers: this.headers() }, options.limit);
  }

  async rawGet(path: string, limit?: number): Promise<LimitedResult> {
    return this.request("GET", ensureRelativePath(path), undefined, limit);
  }

  private url(path: string): string {
    return `${this.baseUrl}${ensureRelativePath(path)}`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      authorization: basicAuth(this.username, this.password),
      accept: "application/json",
      ...extra
    };
  }

  private async request(method: "GET" | "POST", path: string, body?: unknown, limit?: number): Promise<LimitedResult> {
    return this.fetchJson(
      this.url(path),
      {
        method,
        headers: this.headers(body === undefined ? {} : { "content-type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body)
      },
      limit
    );
  }

  private async fetchJson(input: string | URL, init: RequestInit, limit = this.defaultLimit): Promise<LimitedResult> {
    const response = await this.fetchImpl(input, init);
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`CouchDB request failed with ${response.status}: ${text.slice(0, 500)}`);
    }

    const bytes = Buffer.byteLength(text, "utf8");
    const parsed = text.length === 0 ? null : (JSON.parse(text) as unknown);
    const capped = capRows(parsed, limit);
    const byteTruncated = bytes > this.maxBytes;
    const rowTruncated = capped.originalRows !== undefined && capped.originalRows > limit;

    return {
      data: byteTruncated ? { message: "Response exceeded maxBytes and was not returned", bytes } : capped.data,
      meta: {
        truncated: byteTruncated || rowTruncated,
        limit,
        originalRows: capped.originalRows,
        bytes
      }
    };
  }
}

