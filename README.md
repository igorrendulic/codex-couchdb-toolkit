# Codex CouchDB Toolkit

A Codex plugin/skill for investigating CouchDB-backed application state using your repo's own lookup code, read-first database access, and structured JSON outputs.

## What It Includes

- A `couchdb-agent` CLI for profile setup and local recipe management.
- A stdio MCP server that exposes conservative, read-only CouchDB tools to Codex.
- A Codex skill for combining CouchDB records with repository code inspection.
- A local installer for using the toolkit without publishing to npm.

## Requirements

- Node.js 20 or newer.
- npm.
- Codex CLI, when using the MCP server or plugin locally.
- macOS keychain access for stored CouchDB profile passwords.

## Build

```bash
npm install
npm run build
```

## Install Locally

Install the CLI, Codex MCP server, and local Codex plugin without publishing to npm:

```bash
npm run install:local
```

This builds the package, runs `npm link` for the `couchdb-agent` command, registers the MCP server
with an absolute path to this checkout, and installs the plugin from the personal local marketplace.

For narrower installs:

```bash
npm run install:local:cli
node scripts/install-local.mjs --dry-run
node scripts/install-local.mjs --skip-mcp
node scripts/install-local.mjs --skip-plugin
```

## Configure A Profile

```bash
printf '%s' 'password' | couchdb-agent login \
  --profile prod-readonly \
  --url https://couch.example.test \
  --username igor \
  --password-stdin
```

Secrets are stored in the macOS keychain. Non-secret profile metadata and recipe memory are stored in `~/.config/couchdb-agent/config.json`.

From this repo without a global link, use `node dist/cli.js` in place of `couchdb-agent`.

## Codex MCP Config

After building, add the MCP server from this repo:

```bash
codex mcp add codex-couchdb-toolkit -- node "$(pwd)/dist/cli.js" mcp
```

The plugin skill lives at `skills/couchdb-investigate/SKILL.md`.

## Development

```bash
npm run typecheck
npm test
npm run build
```

## License

MIT
