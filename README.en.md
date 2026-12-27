# Rollbook

Rollbook is a self-hosted service and asset catalog for homes and small businesses. Run it on a trusted network. The UI follows the browser language until you select English or Chinese; that choice is saved in the browser. See the [Chinese README](README.md), [changelog](CHANGELOG.md), and [release checklist](docs/releasing.md).

## v0.18.0 Preview and permanently delete a service and its nested notes

In the [web UI](#web-ui), review a service, its ports, endpoints, versions and nested notes, then delete them together with one confirmation. External references or pending proposals on any listed record block deletion. The preview and confirmation buttons appear in separate columns. If the list changes, preview it again.

**Tag pending.** The [v0.18.0 release](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0) link will work after publication. There are no new database migrations since `v0.17.0`. Publishing does not upgrade existing instances automatically. See the [release notes](docs/release-notes-v0.18.0.md) and [Upgrade and rollback](#upgrade-and-rollback).

## v0.17.0 Batch asset verification with authorized evidence

Trusted agents can verify sites, hosts and services in batches using an independent inventory or snapshot. Inspect the evidence summary in **Recent changes**. When a pending part move or hardware plan depends on the current host revision, Rollbook defers verification for that host so a person can still review the proposal. See [Batch verification by agents](#batch-verification-by-agents).

[v0.17.0 is available on GitHub](https://github.com/CosmoGao/rollbook/releases/tag/v0.17.0). A separate documentation PR adds the [artifact verification record](docs/release-notes-v0.17.0.md#正式产物核验) to the [release notes](docs/release-notes-v0.17.0.md) on `main` after release. The tag stays unchanged. There are no new database migrations since `v0.16.1`. Publishing does not upgrade existing instances automatically. Read [Upgrade and rollback](#upgrade-and-rollback) first.

## v0.16.1 Page layout and asset page reload fixes

[v0.16.1 is available on GitHub](https://github.com/CosmoGao/rollbook/releases/tag/v0.16.1). The [release notes](docs/release-notes-v0.16.1.md) list the fixes and [verified artifacts](docs/release-notes-v0.16.1.md#正式产物核验). A separate documentation PR adds the verification record to `main` after release. The tag stays unchanged. Publishing does not upgrade existing instances automatically.

- On wide screens, each page centers its main column. On asset detail pages, **Core fields** and **Change history** now line up with the other sections.
- On narrow screens, long names wrap and tabs and filters reflow. The top bar and sidebar stay in place when you reach the bottom of the main column. Tab focus rings remain fully visible. Even in short windows, you can press Tab to reach Save and Cancel in the edit dialog.
- You can now open or reload **Sites**, **Services** and **Networks** directly, just like **Devices & hosts**. Unknown static assets still return 404.

There are no new database migrations or changes to REST, MCP, CLI, permissions, authentication or key management since `v0.16.0`. Stop the service and take a cold snapshot before upgrading. See [Upgrade and rollback](#upgrade-and-rollback).

## v0.16.0 Hardware management

Track each unit from purchase through installation and retirement, then use available stock to estimate what to buy for an upgrade. See the [release notes](docs/release-notes-v0.16.0.md) for release status. Read [Upgrade and rollback](#upgrade-and-rollback) before migrating from `v0.15.0`. The four migrations are irreversible.

### Hardware parts and kits

Open **Assets → Hardware parts** (`/assets?tab=parts`) to register individual HDDs, SSDs, memory modules, power supplies, motherboards, CPUs and other parts. Choose a category, condition and quantity and give a reason. Add serial numbers, storage locations and warranty information later if needed. For a 2 × 32 GB kit, enter 2 units, 32 GB per unit and the total price. Each unit has its own ID and condition. Filter by model, specification (such as `DDR5`), category or condition. Totals count each matching purchase once per currency. Unknown amounts are separate from zero.

Record exact decimal amounts with a currency. Enter `0` for a free item and leave unknown amounts blank. An explicit warranty end date takes precedence. Otherwise add calendar months to the purchase date, using the last day of the target month if needed. Missing inputs leave expiry unknown. Find parts by ID or model in global search. See the [warranty rules](docs/design.md#硬件配件) and [kit example](skills/rollbook/SKILL.md#硬件配件).

### Installation, board replacement and retirement

Open **Manage parts** on a physical device to install stock or replace just PSU1 while leaving PSU2 in place. Select a part to see its current location, shared purchase and movement history. Each unit can be installed in only one place. A named slot can hold only one part per device. On an active device with a motherboard installed, **Replace board** asks for the old board's destination and a slot check for each retained part. The device ID, IPs and services stay unchanged.

Temporary deactivation preserves installations and plans. **Retire device** is permanent and requires an explicit destination for every part. Use the offline preview first if you need to release IPs or deactivate related services. You cannot delete a device referenced by a pending move or movement history. See the [transfer proposal](skills/rollbook/SKILL.md#装拆与移装) for a batch move. A conflict rolls back the entire batch.

### Monitors

In **Assets → Devices & hosts** (`/assets/hosts`), create a monitor or edit an **Other device** and explicitly select **Monitor**. The original ID, model, location, aliases, tags, notes and audit trail stay with the device. A monitor needs no computer, OS, IP or management URL. Edit its location and usage as it moves. Track its purchase date, amount paid, currency, warranty and planned replacement date and reason.

Review any pending part moves for the device before converting it. Devices with a part installation history cannot become monitors. Select **Unassigned site** to filter by a specific location outside a site. You can convert, edit and move devices without IP addresses there. Devices with IP addresses require a location in a site with matching networks.

When you change the location hierarchy or add or edit a network, each monitor IP must still reference the unique longest-prefix match at its site. Rollbook lists the affected monitors and IP addresses and rejects conflicting changes. Resolve the bindings first or include the correct references in the same merge import. A conflict rolls back the entire merge or restore.

Select **Monitor**, a location, **Idle**, **4K UHD** and **USB-C**. Enter `65` as minimum USB-C power. Each result shows its own refresh rate and power. Leave unknown power blank and use `0` for confirmed zero output. See the [proposal example](skills/rollbook/SKILL.md#显示器).

### Quarterly hardware plans

Open **Assets → Quarterly plans** (`/assets?tab=plans`) and choose a reference date. The 90-day warranty window includes the reference date and day 90. Filter separately for expired, covered or unknown warranties. Replacement reminders come from part and monitor records. Only explicit plans affect the budget.

For a 64 GB to 128 GB upgrade, set a target of four modules, select the two installed 32 GB units to retain and enter CNY 350 per new module. The initial estimate is CNY 700. In **Reserve spare**, filter by `32 GB`, check compatibility and reserve one to bring the estimate down to CNY 350. Releasing it restores CNY 700. Installing it on the target device fulfills the reservation. Repair or retirement releases it. Check the calculation details for unit IDs and history.

Returning a repaired part to stock requires a new reservation. Approving device retirement once, individually or in a batch, cancels all current plans for that device and releases their reservations, including those added after the request. Catalog and full restores check reservations against confirmed specifications and movement history before replacing any live data.

Group demand by device, category and quarter. A monitor has its own plan. Use a target of zero for retirement without replacement. Leave unknown prices blank. Subtract retained and confirmed reused units from the target, with a minimum shortfall of zero. Totals are separate per currency and exclude historical payments. See the [query and proposal examples](skills/rollbook/SKILL.md#季度更新清单).

### Hardware interfaces

Replace the fictional IDs with real ones and prepare the appropriate `request.json` using the [Skill](skills/rollbook/SKILL.md). Give a reason for each change and read the latest `rev` before editing. In quarterly queries, `category` and `q` only filter available spares. Check compatibility manually.

| Action | REST | MCP | CLI |
| --- | --- | --- | --- |
| Find parts | `GET /api/parts?q=DDR5` | `list_parts` | `rollbook parts DDR5` |
| Installed parts | `GET /api/parts?host_id=host:nas` | `list_parts` | `rollbook parts --host host:nas` |
| Part history | `GET /api/parts?id=part:012345abcdef-01` | `list_parts` | `rollbook parts --id part:012345abcdef-01` |
| Register or edit | `POST /api/parts` | `save_part` | `rollbook save-part @request.json` |
| Move parts, replace a board or retire a device | `POST /api/parts/moves` | `move_parts` | `rollbook move-parts @request.json` |
| Find monitors | `GET /api/monitors?state=idle&resolution=4K&interface=USB-C&min_usb_c_watts=65` | `list_monitors` | `rollbook monitors --state idle --resolution 4K --interface USB-C --min-usb-c-watts 65` |
| Propose a monitor conversion | `POST /api/changes/proposals` | `propose_change` | `rollbook propose host:screen --set kind=monitor --set 'monitor={"state":"unknown"}' --reason 'Check display label'` |
| Quarterly plans | `GET /api/plans?category=memory&q=32GB` | `list_plans` | `rollbook plans --category memory --q 32GB` |
| Change plans or reservations | `POST /api/plans` | `change_plan` | `rollbook change-plan @request.json` |

A `read` key can query, a `propose` key submits proposals and a `write` key can apply permitted changes directly. **Spare reservations and permanent device retirement requested with any API key require web approval in To do (`/pending`).** Pending reservations do not lock inventory. Keep passwords, tokens and private keys out of the catalog, notes and reasons. Record only vault references.

## v0.15.0 unified settings and UI refresh

The sidebar **Settings** item opens the unified system settings page `/settings` directly. Its sections cover local sign-in, LDAP / LDAPS, generic OIDC, Feishu, accounts and bindings, authentication audit, and backup and restore; `/settings?section=ldap|oidc|feishu|accounts|audit|backup` opens each section directly. Switching sections preserves drafts without prompts and marks unsaved sections, while leaving Settings or refreshing prompts for confirmation. The top-right account menu opens **Personal settings** (`/settings/personal`) with four sections—account info, interface preferences (language and three-state theme), email and Feishu binding (preserving the `/settings/personal` callback), and security and sessions—and fixes the binding form checkbox sizing.

The Web UI completes a layered CSS architecture refactor (zero `!important`, Radix Dialogs replacing all native `confirm`/`prompt` dialogs) and project-level visual refresh: `web/src/styles/brand-overrides.css` and [docs/brand-overrides.md](docs/brand-overrides.md) document the approved overrides under `docs/frontend-standard` §14.7 alongside the new slate-blue geometric brand mark (`icon.svg`, `icon-192.png`, `icon-512.png`, `BrandMark`) and refined sign-in page. The workspace adds a floating `⌘K` / `Ctrl+K` Command Palette, a right-side Topology Inspector Drawer (bottom sheet on narrow screens `<768px`) with content-sized compact cards, three-section asset forms with semantic `Required` tags, visual old→new proposal diffs, localized audit action and conflict field labels, and consistent search-box focus geometry.

Source verification confirms **no new database migrations and no Go backend API, permission, or key-scheme changes** relative to `v0.14.0`. The [v0.15.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.15.0), multi-architecture image, and six-platform CLI artifacts are verified (see the [release notes](docs/release-notes-v0.15.0.md)); the official pinned image is `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`. **Tag pushes in CI only publish images and the Release and never touch production hosts automatically** or alter existing sign-in policies. Before upgrading, stop the service, take complete file-level snapshots of `/data` (including SQLite, `-wal`, and `-shm`) and any separate `/backups` volume, preserve the original `.env`, `ROLLBOOK_AUTH_PEPPER` (or `_FILE`), and identity-provider key material, and verify restoration in isolation (full YAML cannot replace file-level snapshots and excludes page credentials). Rollback targets the previous official image `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`. See [Upgrade and rollback](#upgrade-and-rollback).

## v0.14.0 Feishu email and authorization binding

`v0.14.0` adds an email field and a Feishu binding link in Personal Settings (`/settings/personal`); System Settings → Accounts and bindings (now unified at `/settings?section=accounts`) can edit email. Email is optional, trimmed and ASCII case folded, and unique across local users. Existing allowed stable subject bindings remain authoritative; a returned email uniquely matching a different user causes a conflict. With no subject binding, only an email uniquely matching an enabled existing Rollbook user can create a binding and session. Missing or unmatched email requires local sign-in followed by Feishu binding. Disabled bindings and users cannot be bypassed. Names are never used to match and accounts are never created automatically. Local sign-in remains available. Enable and publish `auth:user.id:read` and `contact:user.email:readonly` on the existing Feishu app; both scopes are requested. Without email permission or `data.email`, email matching is unavailable; no unique match means no session, and a user may sign in locally before binding. Missing email permission does not block the formal release. The same app and callback serve login and binding, and the public HTTPS callback must include any nonstandard port such as `:5443`. See [external authentication](docs/external-auth.md).

This release adds the forward migration `018_feishu_email.sql`: `users.email` with a nonempty unique index and `auth_pending.purpose`, `user_id`, and `session_hash`. Authentication and binding flows change, with no new pepper or key scheme; the [v0.14.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.14.0), image and CLI artifacts are verified (see the [release notes](docs/release-notes-v0.14.0.md)); the official image is `ghcr.io/cosmogao/rollbook:v0.14.0@sha256:5b116dabebd401bcda38197db329680f7ca05fc2c277fd9f4ecb6998f39a01bc`. Publishing does not deploy or change production settings. Before a future upgrade, stop the service, snapshot all of `/data` (including SQLite, `-wal`, and `-shm`) and any separate `/backups`, retain the original environment, pepper or `_FILE`, identity provider and encryption materials, and verify recovery in isolation. Full YAML is not a file level snapshot and excludes page credentials. To roll back, stop the service, restore the pre-upgrade snapshot and matching keys and configuration, then start the previous official image. Switching only the image cannot safely read a migrated database.

## v0.13.0 Feishu settings validation and public callback fix

This version is officially published: [v0.13.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.13.0). The tag resolves to `8b478b4c8ab4199baf68ffc33411e3cdac23c92f`; the official `ghcr.io/cosmogao/rollbook:v0.13.0` image, six platform CLI archives, and `install.sh` have been verified. See the [release notes](docs/release-notes-v0.13.0.md). This post-release documentation correction enters later `main` only and is not part of the immutable tag. Publication does not deploy to existing instances; back up and verify restoration before upgrading.

At System Settings → Feishu (now unified at `/settings?section=feishu`), a displayed HTTPS public callback with a non-443 port can now be saved. Missing App ID, an invalid credential action or missing replacement secret, and a callback that differs from the public entry return localized field-level `422 validation` errors (`client_id`, `secret_action`, `redirect_url`). The public origin comes from direct Host/TLS or single-value headers from a trusted immediate proxy; spoofed, conflicting, or multiple forwarded values are rejected. The sign-in page has no Feishu option while Feishu is disabled. See [public origin and validation](docs/public-auth-origin.md) and [external sign-in setup](docs/external-auth.md) for proxy and error handling. LDAP/OIDC HTTPS, fixed callbacks, explicit bindings, and failure handling retain their security constraints.

Search shortcuts, theme selection, write-only authentication credentials, the lockout recovery path, existing Key permissions, and signed-in web-user permissions retain their behavior. Real LDAP, OIDC, and Feishu IdPs have not been integration tested; no site-wide RBAC or group mapping was added. Keep local sign-in and production provider configuration unchanged; do not enable an external provider as part of this upgrade.

Compared with `v0.12.0`, there is no new database migration or key scheme change; the HTTP API public-origin and settings-validation behavior did change. Before upgrading, stop the service and save a full file-level `/data` snapshot (including SQLite database, `-wal`, and `-shm`) and a separate `/backups` volume if used. Preserve original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE` file, provider environment variables or `_FILE` files, and key material needed to decrypt provider settings. Verify restoration in an isolated environment. Full YAML cannot replace the snapshot or restore page credentials. To roll back, stop the service, restore the complete pre-upgrade snapshot, original configuration, and keys, then run the official `v0.12.0` image; do not point it at upgraded data. If the original pepper is lost or changed, run `rollbook auth local-login enable` locally first to preserve recovery access, then re-enter page credentials. See [Upgrade and rollback](#upgrade-and-rollback) for the stop and snapshot example.

## v0.12.0 text control focus fix

This version is officially published: [v0.12.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.12.0). The tag points to `47f96d343eb91c06c6ceb23122de7a1bd058a3af`; the official `ghcr.io/cosmogao/rollbook:v0.12.0` image, six platform CLI archives, and `install.sh` have been verified. This post-release documentation correction enters later `main` only; it is not part of the immutable tag. Publication does not deploy to production or update existing instances automatically. Check the artifacts and back up before upgrading.

Standalone text `input`, `textarea`, and `select` controls now show a visible focus indicator within their own `border-box`, aligned with the border. Actual routes and dialogs include Pending → Filter records (`/pending`). The search page `form.search-box` and desktop and narrow-screen HEADER search and theme controls retain a single border owned by their outer wrapper. Error borders and forced-colors focus feedback remain visible. The operating system popup of a native select is outside page CSS control. See the [text control verification](docs/control-geometry.md) for the route matrix, sanitized screenshots, and reproduction commands. Search shortcuts, theme selection, write-only authentication credentials, and the existing sign-in policy retain their behavior. Real LDAP, OIDC, and Feishu IdPs have not been integration tested; no site-wide RBAC or group mapping was added.

Compared with `v0.11.0`, there is no new database migration or key scheme change. Before upgrading, stop the service and save a complete file-level `/data` snapshot (SQLite database, `-wal`, and `-shm`) and the separate `/backups` volume if used. Preserve the original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE` file, provider environment variables or `_FILE` files, and key material needed to decrypt provider settings. Verify restoration in an isolated environment. Full YAML cannot replace the snapshot or restore page-managed provider credentials. To roll back, stop the service, restore the full pre-upgrade snapshot, original configuration, and keys, then start the official `v0.11.0` image; do not point it at upgraded data. If the original pepper is lost or changed, run `rollbook auth local-login enable` locally first to preserve a recovery path, then re-enter page credentials. See [Upgrade and rollback](#upgrade-and-rollback) for steps.

## v0.11.0 HEADER controls and settings navigation

This version is officially published: [v0.11.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.11.0). Publishing an image and CLI does not upgrade an existing instance.

`v0.11.0` fixed duplicate borders and misaligned focus rings on the search and theme controls in the top bar. It preserved Ctrl/⌘+K, search submission and saved theme preferences. See [HEADER control verification](docs/HEADER-CONTROLS-VERIFICATION.md) for historical screenshots and [Web UI](#web-ui) for the current controls.

System authentication settings (local sign-in, LDAP, OIDC, Feishu, accounts and bindings, and authentication audit) support deep links, reload, and browser history, and are now unified alongside Backup and Restore under System Settings (`/settings`, using `?section=ldap|oidc|feishu|accounts|audit|backup`); Personal Settings (`/settings/personal`) remains separate. Unsaved edits are guarded when changing sections or leaving; each provider saves independently. Page credentials are write-only. If any provider-specific environment variable or `_FILE` variant exists, the startup environment owns the whole provider and the page is read-only; removing it requires a restart to change sources. A connection test is not a real external sign-in. Check a real test sign-in and the local recovery command before disabling local sign-in, as explained in [external sign-in setup](docs/external-auth.md). Real LDAP, OIDC, and Feishu IdPs have not been integration tested. Every signed-in web user still has full management rights; no site-wide RBAC or group mapping was added.

Compared with `v0.10.0`, there is no new database migration or key scheme change. Before upgrading, stop the service and save a complete file-level `/data` snapshot (SQLite database, `-wal`, and `-shm`), plus `/backups` if used separately. Preserve the original environment variables, `ROLLBOOK_AUTH_PEPPER` or its `_FILE`, provider environment variables or `_FILE` files, and the key material needed to decrypt provider settings. Verify recovery from this snapshot in an isolated environment. Full YAML cannot replace the snapshot and excludes page-managed provider credentials. To roll back, stop the service, restore the complete pre-upgrade snapshot, configuration, and keys, then start the official `v0.10.0` image. Do not point the older image at upgraded data. Saved page credentials require the original pepper; if it changes or is lost, run `rollbook auth local-login enable` locally to preserve a recovery path, then re-enter page credentials.

## v0.10.0 authentication settings and search fix

This version is officially published: [v0.10.0 Release](https://github.com/CosmoGao/rollbook/releases/tag/v0.10.0). Publishing the image and CLI does not upgrade existing instances.

System Settings (now unified at `/settings`, covering authentication sections and `?section=backup` for Backup and Restore) configures and toggles LDAP/LDAPS, generic OIDC and Feishu providers, users, explicit bindings, allow flags, local sign-in, and read-only authentication audit, while Personal Settings (`/settings/personal`) manages the current account. Every signed-in web user has full management rights; there is no site-wide RBAC or group mapping. Bearer API Keys cannot access these management endpoints. Page credentials are write-only and encrypted on the server with a key derived from the existing pepper; full and scheduled YAML backups exclude them and cannot restore them. If any provider-specific environment variable or `_FILE` variant exists, the startup environment owns the whole provider, the page is read-only and shows the source, and saved page configuration is shadowed. Removing the variable requires a restart to change sources; saving and toggling page configuration without environment ownership takes effect immediately. See [external sign-in setup](docs/external-auth.md) for configuration and callback registration.

Upgrading from `v0.9.0` runs `017_auth_providers.sql`. Stop the service first and save a full file-level `/data` snapshot including the SQLite database, `-wal`, and `-shm` files, plus `/backups` if used separately. Preserve the original `ROLLBOOK_AUTH_PEPPER` or `_FILE` file, provider environment variables or `_FILE` files, and necessary key material. Full YAML cannot replace the snapshot; a full YAML import clears page-managed providers in the target database and rejects a file with local sign-in disabled. The original pepper is needed to decrypt saved credentials. If it changes or is lost, use `rollbook auth local-login enable` locally to preserve a recovery path, then re-enter page credentials. To roll back, restore the complete pre-upgrade snapshot and original configuration, then start the official `v0.9.0` image. Do not point an older image at the migrated database. Real LDAP, OIDC, and Feishu IdPs have not been integration tested.

An empty catalog opens a first-run dialog. Press Escape to close it and return keyboard focus to the current navigation entry. The asset list shows “Permission denied” with a retry action when reading is forbidden. Offline reads show a load error; offline editing is unavailable.

In light and dark themes, search selection, hover and focus highlights coincide with the control's actual border rather than a detached outer ring. `v0.10.0` now has a formal tag, Release, and verified image artifacts; upgrading an instance still requires the backup and rollback steps below.

## v0.9.0 sign-in and UI updates

LDAP/LDAPS, generic OIDC, and independent Feishu OAuth sign-in can be enabled separately and are off by default. LDAP connections use verified LDAPS or StartTLS; OIDC and Feishu require fixed HTTPS callbacks. Local sign-in remains on by default. LDAP/OIDC still require explicit stable-subject binding. Feishu supports explicit binding or automatic binding when an email uniquely matches an enabled existing user; display names never bind accounts. Every web user still has full Rollbook administration; there is no RBAC or group mapping. Disable local sign-in with a local command only after a verified external test sign-in. On the server, `rollbook auth local-login enable` restores the entry point and `rollbook reset-password <existing-login>` can restore a local credential. See [external sign-in setup](docs/external-auth.md) for configuration, commands, session expiry, and recovery. Real LDAP, OIDC, and Feishu IdP integration testing has not been done.

The top-right avatar is the account entry on desktop and narrow screens. Personal settings shows account details, local password change when available, sign out, and sign out everywhere. System settings keeps backup and restore. Sign out ends only the current Rollbook browser session; sign out everywhere ends all Rollbook browser sessions. Neither signs out of upstream SSO or revokes API Keys.

Global search has a single control border and focus ring with keyboard-accessible input, clear, and submit actions. Results and APIs are unchanged. Choose Light, Dark, or Follow system on the sign-in page or in the top-right account menu. The top bar button toggles between Light and Dark. On Assets → Sites, location cards open details from their main area and expand children with a separate button. Topology site cards scroll independently. The main area has a native scrollbar at the viewport edge.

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
go test ./...
export ROLLBOOK_AUTH_PEPPER="$(openssl rand -hex 32)"
go run ./cmd/rollbook bootstrap-user owner
go run ./cmd/rollbook serve
```

The export command creates a pepper for this local shell. Keep the same pepper across restarts in a real deployment; a changed pepper can invalidate credentials. `bootstrap-user` reads the password interactively. The default address is `127.0.0.1:8080`, the database is `./data/rollbook.db`, `/healthz` returns `ok`, and `/` serves the UI. `ROLLBOOK_LISTEN_ADDR` and `ROLLBOOK_DB_PATH` override the defaults. Startup applies forward-only database migrations. SQLite uses WAL, foreign keys, and FTS5.

The first account can also be created on the first `serve` by setting `ROLLBOOK_BOOTSTRAP_USER` and exactly one of `ROLLBOOK_BOOTSTRAP_PASSWORD` or `ROLLBOOK_BOOTSTRAP_PASSWORD_FILE`. Remove these settings after setup. Existing accounts and passwords are never replaced by startup bootstrap. `ROLLBOOK_AUTH_PEPPER` must be at least 32 bytes, or use `ROLLBOOK_AUTH_PEPPER_FILE`; do not set both. The file is read as raw bytes, including a trailing newline. Never commit the pepper.

New and reset passwords need at least eight characters and at least three of uppercase, lowercase, digits, and symbols. They cannot contain the username (case insensitive), match common passwords, or exceed bcrypt's 72-byte limit. Existing passwords remain valid. Changing a password in the UI revokes all sessions. A local administrator can run `rollbook reset-password owner`; it reads the new password interactively, operates on the existing `ROLLBOOK_DB_PATH`, and revokes that user's sessions. The login limiter counts by normalized account and client IP; by default five failures lock login for 15 minutes, with exponential backoff up to an hour. `ROLLBOOK_LOGIN_THRESHOLD`, `ROLLBOOK_LOGIN_LOCK_DURATION`, and `ROLLBOOK_LOGIN_MAX_BACKOFF` adjust this. Only configure `ROLLBOOK_TRUSTED_PROXY_CIDRS` for a trusted single-hop proxy; otherwise the server uses the TCP peer IP and ignores `X-Forwarded-For`.

REST is under `/api/`, Streamable HTTP MCP under `/mcp`; both use `Authorization: Bearer <key>`. The UI uses a session cookie that is `Secure` by default. Use HTTPS for sign-in. Key values are displayed only once. A `read` key queries; `propose` submits changes for web approval; `write` can apply permitted changes directly, subject to the hardware approval rules above. Never store passwords or tokens in catalog notes or reasons. Credential objects should refer to a separate vault. Pending imports are limited to ten per submitter and 100 globally and expire after seven days; startup and hourly cleanup remove the source file while retaining audit metadata.

## Web UI

The seven main menu items are **Overview, Assets, Topology, To do, Changes & context, Agent access, Settings**; mobile navigation uses a drawer. The top bar provides a unified search trigger (press `⌘K` / `Ctrl+K` or click the top bar search entry to open the floating Command Palette over the current page for quick navigation, frequent actions, and debounced live asset search, with a direct link to `/search`), a one-click light/dark theme toggle, and the top-right account menu (housing Light / Dark / Follow system themes, Chinese / English language switching, personal settings, password change, and sign-out). The UI follows the browser language until you switch manually, saving the preference locally.

Overview surfaces pending proposals, assets needing verification, and new upstream versions, then summarizes hosts, services, primary IPs, and uplinks by site with direct links to topology. The full search page (`/search`) searches by IP, domain, port, service name, or alias with type filter chips, rendering only safe HTTP(S) URLs as links.

**Assets** browses sites, devices & hosts, networks, services, and other types with live tab counts; hosts switch between table and guide-line tree views (and responsive cards on narrow screens), while site browsing uses hierarchy cards with separate detail and expand buttons. Asset create/edit forms group fields into **Basic information**, **Location & ownership**, and collapsible **Advanced settings** (housing editable auto-slugged technical IDs and JSON fields) with semantic `Required` tags. Asset details group deployment, dependencies, endpoints, versions, notes, and changes, placing destructive actions in a **More actions** menu; deactivating a host previews its impact on direct objects first.

**Delete a service and its records together.** Only signed-in web users can preview or confirm a group deletion. All API keys are denied. To keep the service history, mark the service **Inactive**.

1. In **Assets → Services**, open the service details and select **More → Deleted** to open the deletion dialog. Enter a reason and select **Preview deletion**. This step leaves all records intact.
2. Check each asset’s name, ID and status. Expand **Note details** to see note IDs and creation times. The list includes the service, its ports, endpoints, versions and all nested notes. Starting from a port, endpoint or version includes only that record and its nested notes. Its parent service stays intact. The host, other services, shared gateways and credentials are always preserved.
3. If deletion is blocked, resolve the listed manual dependencies, references from other endpoints’ proxy chains, credential or context references, or pending proposals. Then preview again. The preview puts focus on **Cancel** on the right. Select **Permanently delete N** to submit the whole group. **You cannot undo a successful deletion.** A conflict leaves the records intact and preserves your reason. Preview again before confirming.

**Topology** provides layered Assets, Access path, and Impact views with site filtering and focus selection. Site cards size to their content (using a restrained scrollbar only when large sites overflow, without hijacking canvas zoom), and compact host/instance cards replace bulky full-width buttons. Clicking any site, host, instance, service, or endpoint node opens the right-side **Inspector Drawer** (adapting to a bottom sheet on narrow screens `<768px`) showing badges, site/parent links, copyable monospace IP or safe URL, direct child assets, and actions to open details, view access paths, view impact, or focus in topology.

**To do** combines proposals (rendering visual old-value strikethrough → new-value highlight diffs with localized conflict field labels and revision checks), assets needing verification, and new versions; bulk rejection requires dialog confirmation. **Changes & context** switches between localized audit changes (`/changes`) and shared context (`/contexts`) in-page. **Agent access** manages keys, five-client tabbed MCP/CLI setup snippets with copy buttons, Skill downloads, and CLI links. **Personal settings** (`/settings/personal`) manages account info, interface preferences, email, Feishu binding, password, and sessions; **Settings** (`/settings`) unifies authentication and backup/restore.

## Install and version

Hardware commands require a matching `v0.16.0+` CLI and server. Batch verification with evidence requires a matching `v0.17.0+` CLI and server.

**These installation steps apply once `v0.18.0` has been published and verified.** Download the archive for your platform (Linux, macOS or Windows on amd64 or arm64), `install.sh` and `SHA256SUMS` from the [v0.18.0 release](https://github.com/CosmoGao/rollbook/releases/tag/v0.18.0). Check the SHA-256 of `SHA256SUMS` against the [release notes](docs/release-notes-v0.18.0.md#正式产物核验), then use the list to verify your archive and script. After installation, run `rollbook version` and check that it reports `v0.18.0` and the short commit ID of the tagged commit.

On Linux and macOS, run `ROLLBOOK_VERSION=v0.18.0 sh install.sh` to install under `~/.local/bin` or set `ROLLBOOK_INSTALL_DIR` to choose a destination. The script accepts only a version number. Omit the container image digest. On Windows, extract the matching archive. Installing the CLI replaces only the local binary and leaves the database unchanged. `rollbook version`, the sign-in screen, footer, `GET /api/version`, and MCP `initialize.serverInfo` report the same build version. The web UI shows the version for tagged builds and adds a short commit ID for main builds.

YAML backups use `schema_version: 1`; unsupported versions are rejected. Newer databases may not be readable by older binaries. Make a full file-level snapshot before upgrading. The CLI uses REST. Run `rollbook login` to enter a server URL and key without echoing the key; the profile is stored in the user config directory with mode `0600`. `rollbook --profile home login` creates another profile. `ROLLBOOK_URL` and `ROLLBOOK_KEY` override the chosen profile for a process. With no configured URL, it defaults to `http://127.0.0.1:8080`. `--output json|yaml|table` controls REST output; `export` always writes YAML. `rollbook completion bash|zsh|fish` generates shell completion.

Use the commands individually. Replace sample IDs and files and check that the location exists before creating a host.

```sh
rollbook search Overleaf
rollbook get service:overleaf
rollbook --output table site location:home
rollbook create '{"id":"host:demo","type":"host","name":"Demo","fields":{"kind":"physical","location_id":"location:home"}}' 'Register workstation'
rollbook update host:demo --set name=Demo2 --reason 'Correct label'
rollbook propose host:demo --set fields.model=Example --reason 'Confirm model'
rollbook propose create @new-service.json 'Register service'
rollbook note host:demo --body 'Checked' --kind 运维笔记 --reason 'Inspection'
rollbook verify host:demo --reason 'Checked on site'
rollbook changes --pending
rollbook topology service:overleaf --depth 2
rollbook topology service:overleaf --view access
rollbook topology host:server --depth 2
rollbook network network:example
rollbook versions --outdated
rollbook versions --check
rollbook context get
rollbook context put @context.json
```

When `update`, `propose`, `note` or `verify` omits `--rev`, the CLI fetches the current revision first. After a 409 conflict, read the object again and compare changes before retrying. Use `--set` for fields like `name` or `fields.kind`. Quote values containing spaces. JSON numbers, booleans and objects are parsed as JSON. Use `rollbook propose <id> --action delete --reason 'reason'` to propose deletion. A new context file must include an `id`. For an update include `id`, `rev`, `body_md` and `reason`.

Topology is also available through `GET /api/services/{id}/topology`, `GET /api/hosts/{id}/topology` and the MCP `topology` tool. Use `view=access` for the path from the endpoint through the reverse proxy, service and host to its parent. The default graph includes `nodes`, `edges` and `details`.

REST and MCP create/update accept English enum aliases such as `active` and `physical`, but responses and stored values remain Chinese for compatibility. REST errors honor `Accept-Language: en` or `X-Rollbook-Language: en` without changing codes or status. MCP also supports resources and prompts; inspect `tools/list` for schemas.

## Batch verification by agents

Use a matching `v0.17.0+` CLI and server. All three key levels (`read`, `propose` and `write`) can list sites, hosts and services that have never been verified or were last verified over 30 days ago. Only a trusted agent with a `write` key can verify evidence. Web sessions cannot do this. No API key can approve proposals.

```sh
rollbook unverified
rollbook verify-evidence --inventory https://inventory.example.invalid/records
rollbook verify-evidence --snapshot observations.jsonl
```

Replace the example URL or file with an authorized, independent source. Choose either of the last two commands or specify both the online inventory and a fallback JSONL snapshot in one command. The CLI makes read-only GET requests using an optional, separate `ROLLBOOK_INVENTORY_TOKEN`. The source must supply the registered asset ID, facts and actual collection time. Observations must fall within the last 24 hours, no earlier than the object's `updated_at` and no later than the current time.

MCP clients first check `tools/list`, then use `list_unverified` to page through targets, `get_asset` to reread each object, `verify_evidence` to submit evidence and `get_changes` to inspect the audit trail. Verification requires `protocol=evidence-v1` and `can_verify=true` on every page. Stop if required MCP tools are missing. If an older server lacks verification capabilities, the CLI exits before collecting evidence or writing. Never fall back to the manual paths `verify`, `mark_verified` or `verify-batch`.

- **A match** updates only verification and revision metadata. In **Changes & context → Recent changes** (`/changes`), the **Agent evidence check** entry shows a sanitized source reference, collection time, `base_rev → rev` and the names of matching fields.
- **`pending_host_review`** means a pending part move or hardware plan (including a spare reservation) depends on the current host `rev`. Verification pauses for that host without changing its revision, recording a successful check or listing it in `connection_help`. Continue with other objects. After a person approves or rejects the proposal, collect fresh evidence on the next run.
- **Review the report** by checking each `outcome`. For revision conflicts, expired observations or missing evidence, the CLI rereads the object and collects evidence again, up to three attempts per item. Unresolved items stay pending. Request connectivity help only for IDs in `connection_help` that were unreachable on all three attempts with no usable fallback.

See the [input format and isolated example](docs/design.md#agent-证据核实) and [MCP steps](skills/rollbook/SKILL.md#agent-证据核实). Run `go test -v -count=1 -run '^TestEvidenceMixedRun$' ./cmd/rollbook` without external accounts or inventory access.

## From an empty catalog to the first query

1. Start the server, create the first user, and sign in. The empty catalog offers a first site or clearly fictional sample data using documentation IPs and `.invalid` domains. You can also create a site in Assets.
2. In **Agent access**, create a `read` key and copy it immediately. The page shows HTTP MCP configuration for the current site URL, stdio configuration, a Skill zip download, and a link to the matching CLI Release. Configuration snippets use a placeholder by default; the one-time key appears only if explicitly selected in its creation dialog. Keep snippets containing keys in protected local files.
3. Download `rollbook-skill.zip` while signed in, extract `rollbook/SKILL.md` into the client's skills directory, and configure MCP. For example, Codex can use `~/.agents/skills/rollbook/`, Claude Code `~/.claude/skills/rollbook/`, and Cursor `.cursor/skills/rollbook/`. The zip requires a web session. The source Skill is also at [`skills/rollbook/SKILL.md`](skills/rollbook/SKILL.md).

For an HTTP MCP client, point its Streamable HTTP connection at `https://rollbook.example.invalid/mcp` (replace the example host) and send `Authorization: Bearer <key>`. For a stdio-only client, install the CLI, run `rollbook login` as the same user, then configure `{"mcpServers":{"rollbook":{"command":"rollbook","args":["mcp"]}}}`. Alternatively set `ROLLBOOK_URL` and `ROLLBOOK_KEY` for that client process. The bridge reads newline-delimited JSON-RPC and writes only protocol messages to stdout. A `propose` key permits agent-submitted changes for human review. Grant a `write` key only to a trusted agent. [Hardware approval rules](#hardware-interfaces) still apply. To verify the CLI, run `rollbook login` and then `rollbook search 示例`.

## Upstream version checks

Set a service's `upstream_json` to a supported public provider, for example `{"provider":"github_releases","repository":"owner/repo"}`, `{"provider":"docker_hub","image":"namespace/image"}`, or `{"provider":"endoflife_date","product":"go"}`. Identifiers are not arbitrary URLs. GitHub uses the latest stable Release, Docker Hub compares suitable tags among at most 100 tags, and endoflife.date uses its v1 API. `tag_prefix` and `tag_regex` can narrow tags. Automatic checks run at startup and hourly; successfully checked records are rechecked within 24 hours. A web user or direct-write key can trigger `POST /api/versions/check` or MCP `check_versions`. Failed checks preserve the last successful value. Configure optional Feishu or WeCom webhook alerts in **To do → New versions** (`/pending?tab=outdated`). They are off by default and send at most a daily summary for updates or approaching end of support. Webhook URLs and delivery records stay in the local database, outside YAML backups. File-level snapshots include both.

## Docker Compose deployment

Requires Docker Engine and Compose. Use the following trial setup only in a fresh checkout. The default tag is `latest`. Pin a verified version and digest in `.env` for production. For an existing instance, follow [Upgrade and rollback](#upgrade-and-rollback) to avoid overwriting configuration or regenerating the pepper.

```sh
umask 077
cp .env.example .env
mkdir -p secrets
openssl rand -hex 32 | tr -d '\n' > secrets/auth_pepper
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8080/healthz
```

The `rollbook` container should become healthy and `/healthz` return `ok`. `secret-init` copies the pepper into a volume readable only by UID 10001; `rollbook` mounts it read-only. Keep the original file, permissions, and pepper stable across rebuilds. The default Compose binds port 8080 to loopback and persists `/data` and `/backups`. `docker compose down` preserves volumes; never use `down -v` for an upgrade. For bind mounts, persist both directories and grant UID/GID `10001:10001` read and write access. Set `ROLLBOOK_BACKUP_DIR=/backups` in `.env` to store YAML backups on the separate volume. Copy them periodically to a secure location. Keep `secrets/auth_pepper` at mode `0600`. The service reads `/run/secrets/auth_pepper`. Do not also set `ROLLBOOK_AUTH_PEPPER`.

To create the first admin with a Docker secret, set `ROLLBOOK_BOOTSTRAP_USER=owner` in `.env`, then run:

```bash
umask 077
read -rsp 'New admin password: ' bootstrap_password; printf '\n'
printf '%s' "$bootstrap_password" > secrets/bootstrap_password
unset bootstrap_password
docker compose -f compose.yaml -f compose.bootstrap.yaml up -d
```

After the first sign-in, remove the bootstrap setting and password file and run `docker compose up -d`. The optional override is unnecessary for normal startup. Use `ROLLBOOK_BOOTSTRAP_PASSWORD` only for local testing with explicit pass-through in `rollbook.environment` because Compose and the container environment expose the password. Do not set both bootstrap password sources. Existing users are never overwritten. For interactive setup, choose one command and enter a password when prompted.

```sh
docker compose run --rm -it rollbook bootstrap-user owner
# For a running service
docker compose exec rollbook rollbook bootstrap-user owner
```

Put HTTPS in front of the service before signing in from another machine. With TLS termination at a reverse proxy, add `ROLLBOOK_TRUSTED_PROXY_CIDRS: ${ROLLBOOK_TRUSTED_PROXY_CIDRS:-}` to `rollbook.environment` in `compose.yaml`, and set the variable in `.env` to the proxy's *immediate TCP source* CIDR, such as `127.0.0.1/32` for a same-host proxy. The shipped Compose file does not pass this variable through automatically. Configure the proxy to overwrite `X-Forwarded-Proto` and remove or normalize client-supplied `X-Forwarded-Proto` and `Forwarded` headers. For Nginx, use `proxy_set_header X-Forwarded-Proto $scheme;`. The server only trusts headers from configured TCP peers; direct TLS remains secure. Protocol warnings and session/CSRF cookie `Secure` flags follow each request. Do not expose the backend publicly.

For direct HTTP testing only on a trusted network, set `ROLLBOOK_BIND_ADDR` to the desired host interface and `ROLLBOOK_ALLOW_INSECURE_HTTP=true` in `.env`, then run `docker compose up -d`. Otherwise HTTP login is rejected. HTTP sends passwords and keys in plaintext. HTTP testing removes the Secure flag from session and CSRF cookies on HTTP requests.

### Upgrade and rollback

**The pinned GHCR image and multi-platform index digest will appear here once `v0.18.0` has been published and verified.** Both `linux/amd64` and `linux/arm64` use the same digest. Wait for the verification record in the [release notes](docs/release-notes-v0.18.0.md#正式产物核验) before upgrading. Pushing a tag only publishes images and the Release. Deployment is separate.

- **`v0.16.x / v0.17.0 → v0.18.0`** adds no database migrations. The SQLite schema stays at `022`. You still need to stop the service, take a cold snapshot and rehearse recovery as described below.
- **`v0.15.0 → v0.16.x+`**, including a direct upgrade to `v0.18.0`, applies four irreversible, forward-only migrations on first startup (`018 → 022`). They run in order as `019_parts.sql`, `020_part_moves.sql`, `021_monitors.sql` (rebuilds `hosts` and runs `PRAGMA foreign_key_check` before commit) and `022_hardware_plans.sql`. Upgrades from older versions first apply any missing earlier migrations.

**Never open a database migrated to `022` with `v0.15.0` or an earlier image. Never let two versions share a database.**

Verify the official image and digest before scheduling downtime. **Stop the service and take a cold file-level snapshot before upgrading.** Stop all writers. Save all of `/data` (the SQLite database and any `-wal` and `-shm` files) and the separate `/backups` volume. These commands create a private directory next to the repository, archive each volume and list the files. The service stays stopped.

```sh
set -eu
umask 077
snapshot=$(mktemp -d ../rollbook-snapshot.XXXXXX)
docker compose stop rollbook
docker compose cp rollbook:/data/. - > "$snapshot/data.tar"
docker compose cp rollbook:/backups/. - > "$snapshot/backups.tar"
tar -tf "$snapshot/data.tar" > "$snapshot/data.list"
tar -tf "$snapshot/backups.tar" > "$snapshot/backups.list"
printf '%s\n' "$snapshot"
```

1. Check the file lists. Encrypt and retain both archives together with the original Compose configuration, `.env`, environment variables, `ROLLBOOK_AUTH_PEPPER` or the file referenced by `ROLLBOOK_AUTH_PEPPER_FILE`, the secrets volume and identity-provider key material. The supplied Compose file uses `secrets/auth_pepper` and does not automatically pass through provider environment variables. A `full` YAML backup excludes encrypted provider credentials saved in the UI and cannot replace the cold snapshot.
2. Restore a copy in isolation. Check ownership, permissions and sign-in policy. Rehearse the upgrade with the verified, pinned target image. From `v0.16.x` or `v0.17.0`, confirm the schema stays at `022`. From `v0.15.0`, rehearse `018 → 022`. Before and after the rehearsal, `PRAGMA integrity_check` should return `ok` and `PRAGMA foreign_key_check` should return no rows. Stop the upgrade if any check fails.
3. After the rehearsal passes, set `ROLLBOOK_VERSION` in `.env` to `v0.18.0` followed by `@` and the verified multi-platform index digest, including its `sha256:` prefix. Run `docker compose pull rollbook && docker compose up -d`. Check `docker compose ps` and `/healthz`. Confirm that `/api/version` returns `version=v0.18.0` and that `commit` matches the first seven characters of the tagged commit ID. Verify web sign-in, existing assets and the backup directory. Avoid `main`, `latest` and `sha-*` in production.

**To roll back, stop the service and save the upgraded data separately.** Writes since the snapshot will not carry over automatically. Restore the pre-upgrade `/data` and `/backups` snapshots, configuration and keys as a set. Keep files from the newer database out of the restored volumes. Confirm the schema matches the original version, start the corresponding pinned official image and check health, version, sign-in and existing assets.

- For [`v0.17.0`](docs/release-notes-v0.17.0.md#容器镜像) (`022`), use `ghcr.io/cosmogao/rollbook:v0.17.0@sha256:2750b7db16e514a597a8b970e8a09ed956d34e3c7dffec3ca62eca97ca16120b`.
- For [`v0.16.1`](docs/release-notes-v0.16.1.md#容器镜像) (`022`), use `ghcr.io/cosmogao/rollbook:v0.16.1@sha256:289651388355fa7f4d95d0d7a74b0d83f84cc7bceb7d476a4e10fb12aea4b192`.
- For `v0.16.0` (`022`), use `ghcr.io/cosmogao/rollbook:v0.16.0@sha256:55388cc902970f6cde1fac6d486d0ab588222b94787793a2edc6252e6de98156`.
- For `v0.15.0` (`018`), use `ghcr.io/cosmogao/rollbook:v0.15.0@sha256:799f491e33adf5dd00370ce89511ba619248c94e297f099fd887edf68eb3c6f6`.

See the [changelog](CHANGELOG.md) for earlier upgrades and rollbacks.

## Backup and restore

**Both `catalog` and `full` YAML files from `v0.15.0` and earlier lack hardware tables. Restoring either over the current catalog clears hardware data added since the backup.** Starting with `v0.16.0`, both formats retain purchases, parts, moves, device retirements, monitors, plans and reservations. Restore checks reservations against audits, specifications and movement history. A `catalog` restore replaces the catalog. A `full` restore also replaces accounts and keys and clears provider settings saved in the UI. It excludes encrypted provider credentials saved there. Full restore rejects files with local sign-in disabled.

Startup and daily backups write timestamped full YAML files (mode `0600`) to `ROLLBOOK_BACKUP_DIR` or the database directory. A weekly backup is also written on first startup and every seven days. Defaults retain seven daily and four weekly backups. `ROLLBOOK_BACKUP_INTERVAL` and `ROLLBOOK_BACKUP_WEEKLY_INTERVAL` accept Go durations; `ROLLBOOK_BACKUP_DAILY_KEEP` and `ROLLBOOK_BACKUP_WEEKLY_KEEP` set positive retention counts. The UI's **Settings → Backup and restore** (`/settings?section=backup`) can download catalog or full YAML, inspect managed backups, submit YAML for merge/catalog/full restore, and review previews. Full YAML includes password and key hashes. Protect it as sensitive data. Only signed-in web users can download it. Approval checks revisions again, saves a pre-restore snapshot, and revokes all sessions after restore.

In **Settings → Backup and restore**, select the restore mode matching the file and review the preview before approving. A `read` key suffices for `rollbook export > catalog.yaml`. The CLI command `rollbook import merge.yaml` only submits a merge (`kind: merge`) and requires a `propose` or `write` key and web approval. A merge adds or updates supported assets and excludes dedicated hardware tables. API keys cannot download a full backup, submit a replacement restore or approve imports. An unsupported `schema_version` or failed validation leaves the database unchanged.

CSV merge import supports `host`, `network`, `ip`, and `service`. Download a UI template from **Settings → Backup and restore** (`/settings?section=backup`) or run `rollbook template csv host > hosts.csv`, fill it, then run `rollbook import csv host hosts.csv`; substitute another supported type as needed. Submission creates a preview and approval item. Files are limited to 16 MiB and follow the same pending/expiry limits as YAML. CSV is UTF-8 (optional BOM) with exact, case-sensitive template headers. IDs require type prefixes such as `host:`. For updates supply the current positive `rev`; leave it empty for new objects. An empty cell leaves an existing field unchanged, except required fields cannot be empty. JSON cells must be valid JSON; URL fields must be absolute HTTP(S) URLs; references may name existing objects or objects in the same import. Duplicate IDs and invalid columns or references produce located errors.

## Web development

The UI lives in `web/src/` and uses React, TypeScript, and Vite. Run `npm ci --prefix web`, then `npm run typecheck --prefix web` and `npm run build --prefix web` after changes; when editing styles or visual tokens, also run `python3 docs/frontend-standard/validate.py` and `python3 scripts/validate-brand-tokens.py`. Commit generated `web/dist/` assets with UI changes and verify that rebuilding `web/dist/` matches the source before committing; Go embeds them, so `go build ./cmd/rollbook` does not need Node.

Licensed under Apache-2.0.
