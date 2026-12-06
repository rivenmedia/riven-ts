# @repo/plugin-peerflix

Peerflix Stremio addon scraper for Riven.

## Configuration

Enable the plugin and set the full manifest URL, including the `enc_...` path:

```env
RIVEN_SETTING__enabledPlugins=["peerflix"]
RIVEN_PLUGIN_SETTING__REPO_PLUGIN_PEERFLIX__manifestUrl="https://addon.peerflix.mov/enc_.../manifest.json"
```

The URL can also be the addon base URL (`https://addon.peerflix.mov/enc_.../`).
