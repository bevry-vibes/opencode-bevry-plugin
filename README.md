# Bevry's plugin for OpenCode

Bevry's plugin for [OpenCode](https://opencode.ai) Desktop. One plugin, one fork: Bevry's OpenCode customisations live in this plugin and in [Bevry's fork for OpenCode](https://github.com/bevry-vibes/opencode-bevry). Each customisation is upstreamed to [anomalyco/opencode](https://github.com/anomalyco/opencode) as an individual PR and then removed from the plugin and fork once merged.

## What it adds

- **Simple Archive** — Archive/restore commands, a collapsible **Hidden** sidebar group, and restore buttons for hidden and server-archived sessions.
- **Session Project** — **Change Project…** in the session right-click menu and session titlebar menu. Lists the server's projects, plus **Add project…** to pick an unlisted directory with the folder picker starting at the session's current directory. (Picking an unlisted directory is offered for same-machine servers.)
- **Default App Open** — **Open in Default App** in the session panel tab strip for open Files tabs.

In the session right-click menu, **Change Project…** (`order: -80`) appears before **Archive** (`order: -70`), matching the fork host's pinned and non-pinned menu order.

## Install

### Package install (recommended)

```sh
opencode plugin add github:bevry-vibes/opencode-bevry-plugin
```

This installs the package and adds it to your global OpenCode configuration. The desktop app discovers the `./gui-experimental` manifest from the package and loads its GUI half. Restart or reload the app if needed, then check **Settings › Extensions › Plugins**.

Requires an OpenCode Desktop build that supports Psychoscript GUI plugins (contract 1.22+; for example `opencode v0.0.0-dev-1640`). The package includes a no-op `server.js` entry so older CLI releases such as `2.5.1` can still run `opencode plugin add`; their desktop app must still be a Psychoscript-capable build to render the GUI.

Use either the package install or the manual folder install, not both: installing both makes **Settings › Extensions › Plugins** list the plugin twice (once for the package's server entry and once for the folder copy).

### Manual folder install

Copy or symlink this folder into the OpenCode Desktop plugins directory:

- macOS: `~/Library/Application Support/rune-opencode/plugins/opencode-bevry-plugin`
- Windows: `%APPDATA%\rune-opencode\plugins\opencode-bevry-plugin`
- Linux: your XDG data directory's `rune-opencode/plugins/opencode-bevry-plugin`

The app also reads `~/.config/opencode/plugins` and `--plugin-dir <folder>`. Then enable or reload the plugin under **Settings › Extensions › Plugins**.

OpenCode Desktop reads the plugin folder directly; there is no build step. Saving a file reloads the plugin in place.

## Compatibility

- Requires [OpenCode](https://opencode.ai) Desktop with plugin contract 1.22+ (1.x hosts run 1.22 plugins). Desktop GUI only; not TUI, CLI, or web.
- **Add project…** passes a `directory` start path to `Workspace.PickDirectoryAsync`. Hosts implementing plugin contract 1.24+ (such as the fork's built-in host) open the folder picker at the session's current directory; older hosts ignore the extra field and open at the active workspace folder.
- Declared channels: `dev`, `beta`, `prod`. It intentionally does not load on the `local` channel because [Bevry's fork for OpenCode](https://github.com/bevry-vibes/opencode-bevry) builds its app on `local` and embeds these features as built-ins.
- Plugin id: `opencode-bevry-plugin`. Stores: `hidden`, `hidden-expanded`, `hidden-migration`.
- Upgrading from the earlier local build (id `simple-archive`): while OpenCode is closed, run `sqlite3 "$HOME/Library/Application Support/rune-opencode/opencode.sqlite" < scripts/migrate-simple-archive.sql` to move the `plugin.simple-archive` state rows to `plugin.opencode-bevry-plugin`. The plugin cannot read another plugin's store namespace at runtime; the migration script is not part of the published package files.

## Development

```sh
npm install
npm run typecheck
```

- `plugin.toml` follows the `@opencode/plugin/gui-experimental/plugin.schema.json` schema.
- The package's `./gui-experimental` export points directly at `./plugin.toml`, so the same folder works as both a manual folder plugin and an npm/Git package.
- Bevry's fork keeps matching built-in versions in `packages/desktop/plugins/`; its daily automation flags drift between the two.

## License

[MIT](LICENSE)
