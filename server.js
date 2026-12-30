// No-op server entry so `opencode plugin add` on releases that predate
// Psychoscript GUI package detection still recognises and installs this package.
// The desktop GUI plugin in ./plugin.toml is the actual implementation.
export default {
  id: "opencode-bevry-plugin",
  setup() {},
}
