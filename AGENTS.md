# AGENTS.md

- Naming: fork repository/module `opencode-bevry`, plugin repository and plugin id `opencode-bevry-plugin` (same pattern as `isocast-bevry`).
- Product shape: one plugin (this repository) and one fork ([bevry-vibes/opencode-bevry](https://github.com/bevry-vibes/opencode-bevry)) carry all Bevry OpenCode customisations. Upstream each customisation as an individual PR to [anomalyco/opencode](https://github.com/anomalyco/opencode), then remove it from this plugin and the fork once merged.
- Keep the plugin's shared logic in sync with the fork built-ins under `packages/desktop/plugins/` (`simple-archive`, `session-project`, `default-open`); the fork's daily sync flags drift.
- The manifest declares `channels = ["dev", "beta", "prod"]` and excludes `local`: Bevry's fork app is built on the `local` channel and embeds the same features as built-ins, so this plugin is for upstream OpenCode Desktop channels.
- Install as a package with `opencode plugin add github:bevry-vibes/opencode-bevry-plugin`, or manually copy/symlink this folder into the desktop app's plugins directory.
- `server.js` is a no-op server entry kept solely so older `opencode plugin add` releases (which do not yet detect GUI-only packages) can install the package; the real implementation is `init.ts`/`plugin.toml`.
- Validate changes with `npm install` then `npm run typecheck`, and keep `plugin.toml` valid against the schema referenced in its first line.
