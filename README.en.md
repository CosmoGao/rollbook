# Rollbook

## Current settings entry

The sidebar Settings item opens `/settings` directly. Its sections cover local sign-in, LDAP / LDAPS, OIDC, Feishu, accounts and bindings, authentication audit, and backup and restore. Use `/settings?section=ldap|oidc|feishu|accounts|audit|backup` to open a section directly. Switching sections preserves drafts and marks unsaved sections; leaving Settings or refreshing prompts for confirmation. Open `/settings/personal` from the account menu to manage email, Feishu binding, password, and sessions.

## v0.14.0 Feishu email and authorization binding

`v0.14.0` adds an email field and a Feishu binding link in Personal Settings (`/settings/personal`); System Settings → Authentication Settings → Accounts and bindings (`/settings/auth?section=accounts`) can edit email. Email is optional, trimmed and ASCII case folded, and unique across local users. Existing allowed stable subject bindings remain authoritative; a returned email uniquely matching a different user causes a conflict. With no subject binding, only an email uniquely matching an enabled existing Rollbook user can create a binding and session. Missing or unmatched email requires local sign-in followed by Feishu binding. Disabled bindings and users cannot be bypassed. Names are never used to match and accounts are never created automatically. Local sign-in remains available. Enable and publish `auth:user.id:read` and `contact:user.email:readonly` on the existing Feishu app; both scopes are requested. Without email permission or `data.email`, email matching is unavailable; no unique match means no session, and a user may sign in locally before binding. Missing email permission does not block the formal release. The same app and callback serve login and binding, and the public HTTPS callback must include any nonstandard port such as `:5443`. See [external authentication](docs/external-auth.md).

This release adds the forward migration `018_feishu_email.sql`: `users.email` with a nonempty unique index and `auth_pending.purpose`, `user_id`, and `session_hash`. Authentication and binding flows change, with no new pepper or key scheme; the [v0.14.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.14.0), image and CLI artifacts are verified; the official image is `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`. Publishing does not deploy or change production settings. Before a future upgrade, stop the service, snapshot all of `/data` (including SQLite, `-wal`, and `-shm`) and any separate `/backups`, retain the original environment, pepper or `_FILE`, identity provider and encryption materials, and verify recovery in isolation. Full YAML is not a file level snapshot and excludes page credentials. To roll back, stop the service, restore the pre-upgrade snapshot and matching keys and configuration, then start the previous official image. Switching only the image cannot safely read a migrated database.


Rollbook is a self-hosted service and asset catalog for homes and small businesses. Run it on a trusted network. The UI follows the browser language until you select English or Chinese; that choice is saved in the browser. See the [Chinese README](README.md), [changelog](CHANGELOG.md), and [release checklist](docs/releasing.md).

## v0.13.0 Feishu settings validation and public callback fix

This version is officially published: [v0.13.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0). The tag resolves to `8b478b4c8ab4199baf68ffc33411e3cdac23c92f`; the official `ghcr.io/cosmogao/rollbook:v0.13.0` image, six platform CLI archives, and `install.sh` have been verified. See the [release notes](docs/release-notes-v0.13.0.md). This post-release documentation correction enters later `main` only and is not part of the immutable tag. Publication does not deploy to existing instances; back up and verify restoration before upgrading.

At System Settings → Authentication Settings → Feishu (`/settings/auth?section=feishu`), a displayed HTTPS public callback with a non-443 port can now be saved. Missing App ID, an invalid credential action or missing replacement secret, and a callback that differs from the public entry return localized field-level `422 validation` errors (`client_id`, `secret_action`, `redirect_url`). The public origin comes from direct Host/TLS or single-value headers from a trusted immediate proxy; spoofed, conflicting, or multiple forwarded values are rejected. The sign-in page has no Feishu option while Feishu is disabled. See [public origin and validation](docs/public-auth-origin.md) and [external sign-in setup](docs/external-auth.md) for proxy and error handling. LDAP/OIDC HTTPS, fixed callbacks, explicit bindings, and failure handling retain their security constraints.

Search shortcuts, theme selection, write-only authentication credentials, the lockout recovery path, existing Key permissions, and signed-in web-user permissions retain their behavior. Real LDAP, OIDC, and Feishu IdPs have not been integration tested; no site-wide RBAC or group mapping was added. Keep local sign-in and production provider configuration unchanged; do not enable an external provider as part of this upgrade.

Compared with `v0.12.0`, there is no new database migration or key scheme change; the HTTP API public-origin and settings-validation behavior did change. Before upgrading, stop the service and save a full file-level `/data` snapshot (including SQLite database, `-wal`, and `-shm`) and a separate `/backups` volume if used. Preserve original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE` file, provider environment variables or `_FILE` files, and key material needed to decrypt provider settings. Verify restoration in an isolated environment. Full YAML cannot replace the snapshot or restore page credentials. To roll back, stop the service, restore the complete pre-upgrade snapshot, original configuration, and keys, then run the official `v0.12.0` image; do not point it at upgraded data. If the original pepper is lost or changed, run `rollbook auth local-login enable` locally first to preserve recovery access, then re-enter page credentials. See [Upgrade and rollback](#upgrade-and-rollback) for the stop and snapshot example; its `v0.12.0` upgrade procedure is historical.

## v0.12.0 text control focus fix

This version is officially published: [v0.12.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0). The tag points to `47f96d343eb91c06c6ceb23122de7a1bd058a3af`; the official `ghcr.io/cosmogao/rollbook:v0.12.0` image, six platform CLI archives, and `install.sh` have been verified. This post-release documentation correction enters later `main` only; it is not part of the immutable tag. Publication does not deploy to production or update existing instances automatically. Check the artifacts and back up before upgrading.

Standalone text `input`, `textarea`, and `select` controls now show a visible focus indicator within their own `border-box`, aligned with the border. Actual routes and dialogs include Pending → Filter records (`/pending`). The search page `form.search-box` and desktop and narrow-screen HEADER search and theme controls retain a single border owned by their outer wrapper. Error borders and forced-colors focus feedback remain visible. The operating system popup of a native select is outside page CSS control. See the [text control verification](docs/control-geometry.md) for the route matrix, sanitized screenshots, and reproduction commands. Search shortcuts, theme selection, write-only authentication credentials, and the existing sign-in policy retain their behavior. Real LDAP, OIDC, and Feishu IdPs have not been integration tested; no site-wide RBAC or group mapping was added.

Compared with `v0.11.0`, there is no new database migration or key scheme change. Before upgrading, stop the service and save a complete file-level `/data` snapshot (SQLite database, `-wal`, and `-shm`) and the separate `/backups` volume if used. Preserve the original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE` file, provider environment variables or `_FILE` files, and key material needed to decrypt provider settings. Verify restoration in an isolated environment. Full YAML cannot replace the snapshot or restore page-managed provider credentials. To roll back, stop the service, restore the full pre-upgrade snapshot, original configuration, and keys, then start the official `v0.11.0` image; do not point it at upgraded data. If the original pepper is lost or changed, run `rollbook auth local-login enable` locally first to preserve a recovery path, then re-enter page credentials. See [Upgrade and rollback](#upgrade-and-rollback) for steps.

## v0.11.0 HEADER controls and settings navigation

This version is officially published: [v0.11.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.11.0). Publishing an image and CLI does not upgrade an existing instance.

The desktop HEADER `form.top-search`, narrow-screen `form.mobile-search`, and `header.topbar label.theme-control` now draw one border and a focus indicator aligned with the outer control. Inner inputs, buttons, and the select no longer draw a complete duplicate border or offset focus ring. Ctrl/⌘+K, search submission, theme selection, and browser persistence keep their behavior. See the [HEADER control verification](docs/HEADER-CONTROLS-VERIFICATION.md) for the exact controls and screenshots.

System Settings → Authentication Settings (`/settings/auth`, defaulting to local sign-in) now has six sections: local sign-in, LDAP, OIDC, Feishu, accounts and bindings, and authentication audit. `/settings/auth?section=ldap|oidc|feishu|accounts|audit` opens a section directly and supports reload and browser history. Backup and Restore (`/settings/backup`) and Personal Settings (`/settings/personal`) remain separate. Unsaved edits are guarded when changing sections or leaving; each provider saves independently. Page credentials are write-only. If any provider-specific environment variable or `_FILE` variant exists, the startup environment owns the whole provider and the page is read-only; removing it requires a restart to change sources. A connection test is not a real external sign-in. Check a real test sign-in and the local recovery command before disabling local sign-in, as explained in [external sign-in setup](docs/external-auth.md). Real LDAP, OIDC, and Feishu IdPs have not been integration tested. Every signed-in web user still has full management rights; no site-wide RBAC or group mapping was added.

Compared with `v0.10.0`, there is no new database migration or key scheme change. Before upgrading, stop the service and save a complete file-level `/data` snapshot (SQLite database, `-wal`, and `-shm`), plus `/backups` if used separately. Preserve the original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE`, provider environment variables or `_FILE` files, and the key material needed to decrypt provider settings. Verify recovery from this snapshot in an isolated environment. Full YAML cannot replace the snapshot and excludes page-managed provider credentials. To roll back, stop the service, restore the complete pre-upgrade snapshot, configuration, and keys, then start the official `v0.10.0` image. Do not point the older image at upgraded data. Saved page credentials require the original pepper; if it changes or is lost, run `rollbook auth local-login enable` locally to preserve a recovery path, then re-enter page credentials.

## v0.10.0 authentication settings and search fix

This version is officially published: [v0.10.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.10.0). Publishing the image and CLI does not upgrade existing instances.

System Settings → Authentication Settings (`/settings/auth`) configures and toggles LDAP/LDAPS, generic OIDC and Feishu providers, users, explicit bindings, allow flags, local sign-in, and read-only authentication audit. Personal Settings (`/settings/personal`) manages the current account; Backup and Restore (`/settings/backup`) manages YAML. Every signed-in web user has full management rights; there is no site-wide RBAC or group mapping. Bearer API Keys cannot access these management endpoints. Page credentials are write-only and encrypted on the server with a key derived from the existing pepper; full and scheduled YAML backups exclude them and cannot restore them. If any provider-specific environment variable or `_FILE` variant exists, the startup environment owns the whole provider, the page is read-only and shows the source, and saved page configuration is shadowed. Removing the variable requires a restart to change sources; saving and toggling page configuration without environment ownership takes effect immediately. See [external sign-in setup](docs/external-auth.md) for configuration and callback registration.

Upgrading from `v0.9.0` runs `017_auth_providers.sql`. Stop the service first and save a full file-level `/data` snapshot including the SQLite database, `-wal`, and `-shm` files, plus `/backups` if used separately. Preserve the original `ROLLBOOK_AUTH_PEPPER` or `_FILE` file, provider environment variables or `_FILE` files, and necessary key material. Full YAML cannot replace the snapshot; a full YAML import clears page-managed providers in the target database and rejects a file with local sign-in disabled. The original pepper is needed to decrypt saved credentials. If it changes or is lost, use `rollbook auth local-login enable` locally to preserve a recovery path, then re-enter page credentials. To roll back, restore the complete pre-upgrade snapshot and original configuration, then start the official `v0.9.0` image. Do not point an older image at the migrated database. Real LDAP, OIDC, and Feishu IdPs have not been integration tested.

An empty catalog opens a first-run dialog. Press Escape to close it and return keyboard focus to the current navigation entry. The asset list shows “Permission denied” with a retry action when reading is forbidden. Offline reads show a load error; offline editing is unavailable.

In light and dark themes, search selection, hover and focus highlights coincide with the control's actual border rather than a detached outer ring. `v0.10.0` now has a formal tag, Release, and verified image artifacts; upgrading an instance still requires the backup and rollback steps below.

## v0.9.0 sign-in and UI updates

LDAP/LDAPS, generic OIDC, and independent Feishu OAuth sign-in can be enabled separately and are off by default. LDAP connections use verified LDAPS or StartTLS; OIDC and Feishu require fixed HTTPS callbacks. Local sign-in remains on by default. LDAP/OIDC still require explicit stable-subject binding. Feishu supports explicit binding or automatic binding when an email uniquely matches an enabled existing user; display names never bind accounts. Every web user still has full Rollbook administration; there is no RBAC or group mapping. Disable local sign-in with a local command only after a verified external test sign-in. On the server, `rollbook auth local-login enable` restores the entry point and `rollbook reset-password <existing-login>` can restore a local credential. See [external sign-in setup](docs/external-auth.md) for configuration, commands, session expiry, and recovery. Real LDAP, OIDC, and Feishu IdP integration testing has not been done.

The top-right avatar is the account entry on desktop and narrow screens. Personal settings shows account details, local password change when available, sign out, and sign out everywhere. System settings keeps backup and restore. Sign out ends only the current Rollbook browser session; sign out everywhere ends all Rollbook browser sessions. Neither signs out of upstream SSO or revokes API Keys.

Global search has a single control border and focus ring with keyboard-accessible input, clear, and submit actions; results and APIs are unchanged. The sign-in page and top bar select Light, Dark, or Follow system with one click and update immediately. On Assets → Sites, location cards open details from their main area and expand children with a separate button. Topology site cards receive their own wheel scrolling; the main area has a native scrollbar at the viewport edge.

## Frontend standard

Business pages follow the pinned frontend and visual standard `v1.0.0` (read-only baseline under `docs/frontend-standard/`), paired with approved Rollbook project-level visual overrides in `web/src/styles/brand-overrides.css` per spec §14.7 (softer control borders, borderless light primary buttons, subtle card elevation, calmer dark slate surface steps, and a slate-blue geometric brand mark). Full override tokens and contrast proofs live in [docs/brand-overrides.md](docs/brand-overrides.md) and are validated by `python3 docs/frontend-standard/validate.py` and `python3 scripts/validate-brand-tokens.py`. Stylesheets use layered CSS with zero `!important`, native `confirm`/`prompt` dialogs are replaced with focus-managed Radix Dialogs, and asset forms use three logical sections with semantic `Required` tags and field-bound JSON error reporting. Business behavior, APIs, and authorization remain unchanged. See the [frontend implementation record](docs/frontend-implementation.md) for historical screenshots. Human screen-reader and system soft-keyboard checks remain unverified.

## v0.7.0 Devices & hosts

Assets → Devices & hosts supports smart TVs, game consoles, set-top boxes and media players, speakers and audio devices, cameras and doorbells, printers and scanners, smart home hubs and gateways, appliances, sensors and controllers, and other devices. The six existing host kinds keep their values. Pick a kind, name, and location when creating a device. Model can hold manufacturer and model; aliases and tags accept multiple values. A TV or sensor needs no OS, IP address, management URL, or service. “No IP registered” only describes the catalog record.

Example: add a TV in the living room as Smart TV with model “Example 55” and no OS, IP, or URL. Add a game console with model “Example Console 5” and alias “PS5”. Add a door sensor as Sensor and controller with a “Zigbee” tag and no IP. If its gateway dependency is known, record a manual sensor→gateway dependency; the gateway is not its deployment parent. Router DNS, NAS media, and printer services can be added from each device detail. A service still requires a real device or instance as its host. Pure external/SaaS services without a managed host are outside this release; do not create placeholder hosts.

Global search and the device list match name, ID, aliases, tags, model, and kind. The list combines exact kind and site filters with search and tree view. Topology shows physical devices and independent instances by default, then expands deployment instances, services, and endpoints. The physical/virtual/all layer parameters remain and mean default, instance, and full layers.

Keep a complete database volume snapshot before upgrading. v0.7.0 migrates the SQLite hosts.kind constraint and rebuilds the search index without reclassifying old records. YAML remains schema_version: 1; existing CSV columns and REST/MCP/CLI host contracts remain. Backups containing new kinds cannot be imported directly into v0.6.0. Do not open the migrated database with an older image; restore the full pre-upgrade snapshot to roll back.

## Run locally

Go 1.24 or newer is required. From the repository root:

```sh
export ROLLBOOK_AUTH_PEPPER="$(openssl rand -hex 32)"
go run ./cmd/rollbook bootstrap-user owner
go run ./cmd/rollbook serve
```

The first command creates a pepper for this local shell. Keep the same pepper across restarts in a real deployment; a changed pepper can invalidate credentials. `bootstrap-user` reads the password interactively. The default address is `127.0.0.1:8080`, the database is `./data/rollbook.db`, `/healthz` returns `ok`, and `/` serves the UI. `ROLLBOOK_LISTEN_ADDR` and `ROLLBOOK_DB_PATH` override the defaults. Startup applies forward-only database migrations. SQLite uses WAL, foreign keys, and FTS5.

The first account can also be created on the first `serve` by setting `ROLLBOOK_BOOTSTRAP_USER` and exactly one of `ROLLBOOK_BOOTSTRAP_PASSWORD` or `ROLLBOOK_BOOTSTRAP_PASSWORD_FILE`. Remove these settings after setup. Existing accounts and passwords are never replaced by startup bootstrap. `ROLLBOOK_AUTH_PEPPER` must be at least 32 bytes, or use `ROLLBOOK_AUTH_PEPPER_FILE`; do not set both. The file is read as raw bytes, including a trailing newline. Never commit the pepper.

New and reset passwords need at least eight characters and at least three of uppercase, lowercase, digits, and symbols. They cannot contain the username (case insensitive), match common passwords, or exceed bcrypt's 72-byte limit. Existing passwords remain valid. Changing a password in the UI revokes all sessions. A local administrator can run `rollbook reset-password owner`; it reads the new password interactively, operates on the existing `ROLLBOOK_DB_PATH`, and revokes that user's sessions. The login limiter counts by normalized account and client IP; by default five failures lock login for 15 minutes, with exponential backoff up to an hour. `ROLLBOOK_LOGIN_THRESHOLD`, `ROLLBOOK_LOGIN_LOCK_DURATION`, and `ROLLBOOK_LOGIN_MAX_BACKOFF` adjust this. Only configure `ROLLBOOK_TRUSTED_PROXY_CIDRS` for a trusted single-hop proxy; otherwise the server uses the TCP peer IP and ignores `X-Forwarded-For`.

REST is under `/api/`, Streamable HTTP MCP under `/mcp`; both use `Authorization: Bearer <key>`. The UI uses a session cookie that is `Secure` by default. Key values are displayed only once. A `read` key queries; `propose` submits changes for web approval; `write` applies changes directly. Never store passwords or tokens in catalog notes or reasons. Credential objects should refer to a separate vault. Pending imports are limited to ten per submitter and 100 globally and expire after seven days; startup and hourly cleanup remove the source file while retaining audit metadata.

## Web UI

The seven main menu items are **Overview, Assets, Topology, To do, Changes & context, Agent access, Settings**; mobile navigation uses a drawer. The top bar provides a unified search trigger (press `⌘K` / `Ctrl+K` or click the top bar search entry to open the floating Command Palette over the current page for quick navigation, frequent actions, and debounced live asset search, with a direct link to `/search`), a one-click light/dark theme toggle, and the top-right account menu (housing Light / Dark / Follow system themes, Chinese / English language switching, personal settings, password change, and sign-out). The UI follows the browser language until you switch manually, saving the preference locally.

Overview surfaces pending proposals, assets needing verification, and new upstream versions, then summarizes hosts, services, primary IPs, and uplinks by site with direct links to topology. The full search page (`/search`) searches by IP, domain, port, service name, or alias with type filter chips, rendering only safe HTTP(S) URLs as links.

**Assets** browses sites, devices & hosts, networks, services, and other types with live tab counts; hosts switch between table and guide-line tree views (and responsive cards on narrow screens), while site browsing uses hierarchy cards with separate detail and expand buttons. Asset create/edit forms group fields into **Basic information**, **Location & ownership**, and collapsible **Advanced settings** (housing editable auto-slugged technical IDs and JSON fields). Asset details group deployment, dependencies, endpoints, versions, notes, and changes, placing destructive actions in a **More actions** menu.

**Topology** provides layered Assets, Access path, and Impact views with site filtering and focus selection. Site cards size to their content (using a restrained scrollbar only when large sites overflow, without hijacking canvas zoom), and compact host/instance cards replace bulky full-width buttons. Clicking any site, host, instance, service, or endpoint node opens the right-side **Inspector Drawer** showing badges, site/parent links, copyable monospace IP or safe URL, direct child assets, and actions to open details, view access paths, view impact, or focus in topology.

**To do** combines proposals (rendering visual old-value strikethrough → new-value highlight diffs with conflict warnings and revision checks), assets needing verification, and new versions; bulk rejection requires dialog confirmation. **Changes & context** switches between audit changes and shared context in-page. **Agent access** manages keys, client-tabbed MCP/CLI setup snippets with copy buttons, Skill downloads, and CLI links. **Personal settings** manages account info, preferences, email, Feishu binding, and sessions; **Settings** unifies authentication and backup/restore.

## Install and version

Tagged releases provide a multi-architecture GHCR image, Linux/macOS/Windows amd64 and arm64 CLI archives, `SHA256SUMS`, and `install.sh`. Linux/macOS users can download and run the release's `install.sh` to install under `~/.local/bin`; set `ROLLBOOK_VERSION=v0.13.0` to pin the verified release or `ROLLBOOK_INSTALL_DIR` to choose a destination. Windows users should choose an archive and verify its checksum. The installer only replaces the local CLI. `rollbook version`, the sign-in screen, footer, `GET /api/version`, and MCP `initialize.serverInfo` report the same build version.

YAML backups use `schema_version: 1`; unsupported versions are rejected. Newer databases may not be readable by older binaries. Make a full file-level snapshot before upgrading. The CLI uses REST. Run `rollbook login` to enter a server URL and key without echoing the key; the profile is stored in the user config directory with mode `0600`. `rollbook --profile home login` creates another profile. `ROLLBOOK_URL` and `ROLLBOOK_KEY` override the chosen profile for a process. With no configured URL, it defaults to `http://127.0.0.1:8080`. `--output json|yaml|table` controls REST output; `export` always writes YAML. `rollbook completion bash|zsh|fish` generates shell completion.

```sh
rollbook search Overleaf
rollbook get service:overleaf
rollbook --output table site location:home
rollbook topology service:overleaf --depth 2
rollbook topology service:overleaf --view access
rollbook versions --outdated
rollbook changes --pending
rollbook context get
```

For writes, use `rollbook create @asset.json 'reason'`, `rollbook update <id> --set name=value --reason 'reason'`, or `rollbook propose <id> --set name=value --reason 'reason'`. `rollbook note` and `rollbook verify` are also available. When a command omits `--rev`, the CLI reads the current revision first; retry after a 409 conflict by fetching the object again. REST and MCP create/update accept English enum aliases such as `active` and `physical`, but responses and stored values remain Chinese for compatibility. REST errors honor `Accept-Language: en` or `X-Rollbook-Language: en` without changing codes or status. MCP also supports resources and prompts; inspect `tools/list` for schemas.

## From an empty catalog to the first query

1. Start the server, create the first user, and sign in. The empty catalog offers a first site or clearly fictional sample data using documentation IPs and `.invalid` domains. You can also create a site in Assets.
2. In **Agent access**, create a `read` key and copy it immediately. The page shows HTTP MCP configuration for the current site URL, stdio configuration, a Skill zip download, and a link to the matching CLI Release. Configuration snippets use a placeholder by default; the one-time key appears only if explicitly selected in its creation dialog. Keep snippets containing keys in protected local files.
3. Download `rollbook-skill.zip` while signed in, extract `rollbook/SKILL.md` into the client's skills directory, and configure MCP. For example, Codex can use `~/.agents/skills/rollbook/`, Claude Code `~/.claude/skills/rollbook/`, and Cursor `.cursor/skills/rollbook/`. The zip requires a web session. The source Skill is also at [`skills/rollbook/SKILL.md`](skills/rollbook/SKILL.md).

For an HTTP MCP client, point its Streamable HTTP connection at `https://your-rollbook-host/mcp` and send `Authorization: Bearer <key>`. For a stdio-only client, install the CLI, run `rollbook login` as the same user, then configure `{"mcpServers":{"rollbook":{"command":"rollbook","args":["mcp"]}}}`. Alternatively set `ROLLBOOK_URL` and `ROLLBOOK_KEY` for that client process. The bridge reads newline-delimited JSON-RPC and writes only protocol messages to stdout. A `propose` key permits agent-submitted changes for human review; grant a `write` key only to a trusted agent.

## Upstream version checks

Set a service's `upstream_json` to a supported public provider, for example `{"provider":"github_releases","repository":"owner/repo"}`, `{"provider":"docker_hub","image":"namespace/image"}`, or `{"provider":"endoflife_date","product":"go"}`. Identifiers are not arbitrary URLs. GitHub uses the latest stable Release, Docker Hub compares suitable tags among at most 100 tags, and endoflife.date uses its v1 API. `tag_prefix` and `tag_regex` can narrow tags. Automatic checks run at startup and hourly; successfully checked records are rechecked within 24 hours. A web user or direct-write key can trigger `POST /api/versions/check` or MCP `check_versions`. Failed checks preserve the last successful value. Optional Feishu/WeCom webhook alerts are off by default, send at most a daily summary for updates or approaching end of support, and do not export webhook URLs in YAML backups.

## Docker Compose deployment

Requires Docker Engine and Compose. In the repository root, pin a verified release in `.env` for production (`v0.13.0` is now verified); the example defaults to `latest` for a trial. Run:

```sh
cp .env.example .env
mkdir -p secrets
umask 077
openssl rand -hex 32 | tr -d '\n' > secrets/auth_pepper
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

The `rollbook` container should become healthy and `/healthz` return `ok`. `secret-init` copies the pepper into a volume readable only by UID 10001; `rollbook` mounts it read-only. Keep the original file, permissions, and pepper stable across rebuilds. The default Compose binds port 8080 to loopback and persists `/data` and `/backups`. `docker compose down` preserves volumes; never use `down -v` for an upgrade.

To create the first admin with a Docker secret, set `ROLLBOOK_BOOTSTRAP_USER=owner` in `.env`, then run:

```sh
umask 077
read -rsp 'New admin password: ' bootstrap_password; printf '\n'
printf '%s' "$bootstrap_password" > secrets/bootstrap_password
unset bootstrap_password
docker compose -f compose.yaml -f compose.bootstrap.yaml up -d
```

After the first sign-in, remove the bootstrap setting and password file and run `docker compose up -d`. The optional override is not needed for normal startup. Alternatively, run `docker compose run --rm -it rollbook bootstrap-user owner` and enter a new password interactively. Do not set both bootstrap password sources. Existing users are never overwritten.

Put HTTPS in front of the service before signing in from another machine. With TLS termination at a reverse proxy, add `ROLLBOOK_TRUSTED_PROXY_CIDRS: ${ROLLBOOK_TRUSTED_PROXY_CIDRS:-}` to `rollbook.environment` in `compose.yaml`, and set the variable in `.env` to the proxy's *immediate TCP source* CIDR, such as `127.0.0.1/32` for a same-host proxy. The shipped Compose file does not pass this variable through automatically. Configure the proxy to overwrite `X-Forwarded-Proto` and remove or normalize client-supplied `X-Forwarded-Proto` and `Forwarded` headers. For Nginx, use `proxy_set_header X-Forwarded-Proto $scheme;`. The server only trusts headers from configured TCP peers; direct TLS remains secure. Protocol warnings and session/CSRF cookie `Secure` flags follow each request. Do not expose the backend publicly.

For direct HTTP testing only on a trusted network, set `ROLLBOOK_BIND_ADDR` to the desired host interface and `ROLLBOOK_ALLOW_INSECURE_HTTP=true` in `.env`, then run `docker compose up -d`. Otherwise HTTP login is rejected. HTTP sends passwords and keys in plaintext.

### Upgrade and rollback

Before upgrading from `v0.13.0` to released `v0.14.0`, use the verified official image `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`. Do not treat `main`, `latest`, or `sha-*` as a formal release. Stop the service, use the commands below to snapshot all of `/data` including SQLite, `-wal`, and `-shm`, plus separate `/backups`; preserve original configuration, pepper, provider secrets, and verify restoration in isolation. `018_feishu_email.sql` runs forward only. To roll back, first restore the complete pre-upgrade snapshot and original configuration and keys, then start `ghcr.io/cosmogao/rollbook:v0.13.0@sha256:9946132f927915687972e257b27bca8e74505d526427e0aa5cc3003f5be18e5c`. An old image must not open migrated data. Full YAML cannot replace the snapshot or restore page credentials. The `v0.13.0` procedure below is historical.

Before upgrading from `v0.12.0` to the published [v0.13.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0), preserve the complete `/data`, separate `/backups`, original configuration, and key material described in the `v0.13.0` section above, and verify recovery in an isolated environment. The commands below illustrate stopping the service and taking a file-level snapshot. After verifying recovery, set `ROLLBOOK_VERSION=v0.13.0` in `.env`, run `docker compose pull && docker compose up -d`, and check `docker compose ps`, `/healthz`, and web sign-in. To roll back, stop the service, restore the complete pre-upgrade snapshot, original configuration, and keys, then start the official `v0.12.0` image; do not point the old image at upgraded data. The `ROLLBOOK_VERSION=v0.12.0` instruction below is historical.

Before upgrading from `v0.11.0` to the published `v0.12.0`, preserve `.env`, the original `ROLLBOOK_AUTH_PEPPER` or `ROLLBOOK_AUTH_PEPPER_FILE` file, provider environment variables or their `_FILE` files, and the key material needed to decrypt provider settings. Stop the service before copying the full `/data` volume; keep the SQLite database with its `-wal` and `-shm` files. Save `/backups` when used separately. A full YAML backup contains account and Key hashes and needs protected storage, but excludes page-managed provider credentials and cannot replace a file-level snapshot. Compose example (protect the resulting directories):

```sh
docker compose stop rollbook
mkdir -p snapshot-data snapshot-backups
docker compose cp rollbook:/data/. ./snapshot-data/
docker compose cp rollbook:/backups/. ./snapshot-backups/
```

Verify that the snapshot can be restored in an isolated environment and that the original pepper and provider configuration are preserved. Compared with `v0.11.0`, this release adds no database migration and changes no key scheme; do not rerun or invent `017_auth_providers.sql`. Check the official [v0.12.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0) and image, then set `ROLLBOOK_VERSION=v0.12.0` in `.env`, run `docker compose pull && docker compose up -d`, and check `docker compose ps`, `/healthz`, and web sign-in. Do not run two versions against one database. Page credentials require the original pepper-derived key. If the pepper changes or is lost, run `rollbook auth local-login enable` locally to preserve recovery access, then re-enter page credentials; use `rollbook reset-password <existing-login>` if a local password must be restored. A full YAML import clears page-managed providers in the target database and rejects a file with local sign-in disabled.

**Database migrations only run forward.** To roll back, stop the service, restore the complete pre-upgrade `/data` and separately used `/backups` snapshots, original `.env`, pepper, provider environment configuration, and key material, then start the official `v0.11.0` image. Do not point the old image at upgraded data. Full YAML cannot restore page credentials; catalog YAML exports contain assets only. The GitHub Actions tag pipeline publishes the official image and CLI; it does not deploy your instance.

## Backup and restore

Startup and daily backups write timestamped full YAML files (mode `0600`) to `ROLLBOOK_BACKUP_DIR` or the database directory. A weekly backup is also written on first startup and every seven days. Defaults retain seven daily and four weekly backups. `ROLLBOOK_BACKUP_INTERVAL` and `ROLLBOOK_BACKUP_WEEKLY_INTERVAL` accept Go durations; `ROLLBOOK_BACKUP_DAILY_KEEP` and `ROLLBOOK_BACKUP_WEEKLY_KEEP` set positive retention counts. The UI's **Settings → Backup and restore** can download catalog or full YAML, inspect managed backups, submit YAML for merge/catalog/full restore, and review previews. Full YAML includes account and key hashes and is available only to signed-in web users. Approval checks revisions again, saves a pre-restore snapshot, and revokes all sessions after restore.

A catalog export is for asset migration. CLI examples: `rollbook export > catalog.yaml` downloads a catalog; `rollbook import catalog.yaml` validates and submits it for web approval. A read key can export; propose/write keys can submit, but no key can download a full backup or approve a restore. Unsupported `schema_version` is rejected. A YAML merge adds or updates assets while retaining others and history; catalog restore replaces the catalog; full restore also replaces accounts and keys.

CSV merge import supports `host`, `network`, `ip`, and `service`. Download a UI template or run `rollbook template csv host > hosts.csv`, fill it, then run `rollbook import csv host hosts.csv`; substitute another supported type as needed. Submission creates a preview and approval item. Files are limited to 16 MiB and follow the same pending/expiry limits as YAML. CSV is UTF-8 (optional BOM) with exact, case-sensitive template headers. IDs require type prefixes such as `host:`. For updates supply the current positive `rev`; leave it empty for new objects. An empty cell leaves an existing field unchanged, except required fields cannot be empty. JSON cells must be valid JSON; URL fields must be absolute HTTP(S) URLs; references may name existing objects or objects in the same import. Duplicate IDs and invalid columns or references produce located errors.

Business pages use the pinned frontend and visual standard v1.0.0 with matching light and dark semantic colors, consistent control outlines, and list, detail, form, and overview layouts. Invalid JSON in an asset form is explained next to its field while preserving entered values. See the [frontend implementation record](docs/frontend-implementation.md) for routes and screenshots.

## Web development

The UI lives in `web/src/` and uses React, TypeScript, and Vite. Run `npm ci --prefix web`, then `npm run typecheck --prefix web` and `npm run build --prefix web` after changes. Commit generated `web/dist/` assets with UI changes; Go embeds them, so `go build ./cmd/rollbook` does not need Node.

Licensed under Apache-2.0.
