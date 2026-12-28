# StremioSync in OCRemio

This folder is [StremioSync](https://github.com/t6fb3m59/stremiosync-plugin) 1.4.2
(commit `13952c01dde4e229ec7d9c6f93e3391aecce298b`), Copyright (C) 2026 LogicalKarma and StremioSync
contributors, under the [GNU AGPL 3.0 or later](LICENSE). The changes below are under the same license.

`npm run dist` builds it into `dist/watchparty.js`, which the app runs in the Stremio page.

## Changed by OCRemio, December 2026

- An invite link asks before joining, and says which relays or server the room uses.
- Settings are in the watch party menu, not on a plugin settings page.
- The `@updateUrl` line is gone: the app never downloads a new version of it.
- Skips and chapter marks from OCRemio's own buttons are sent to the room.
- Copy code puts only the code on the clipboard; the one Code field takes it, older links and room codes.
- While everyone has control, anyone's pick moves the whole room, the host too (rooms without a server).
- Shorter settings text, and Back stays at the top of Settings.
