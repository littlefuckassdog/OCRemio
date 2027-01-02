<div align="center">

<img src="./images/icon.png" width="96" alt="">

# OCRemio

Normal Stremio with offline downloads, trailers when you hover over a poster, intro and credit skip, and a Trakt watch history.

[![License](https://img.shields.io/badge/license-MIT-7B5BF5?style=flat-square)](LICENSE.md)

[What's new](#whats-new-in-ocremio) · [Set up Trakt](#set-up-trakt) · [Install](#install) · [How skipping works](#how-skipping-works)

</div>

![Watch history with totals, plays per day and everything watched, day by day](./images/screenshots/watch-history.jpg)

OCRemio is a fork of [stremio-premium](https://github.com/tr33k/stremio-premium) by tr33k, which is built on [Stremio Enhanced](https://github.com/REVENGE977/stremio-enhanced) by REVENGE977. You sign in with your normal Stremio account, and your library and add-ons work as usual. You don't need to install Stremio Service, the app runs the streaming server itself.

Not affiliated with or endorsed by Stremio or Smart Code OOD. "Stremio" is a trademark of its owner. The app doesn't host or provide any content, and it doesn't unlock Stremio's paid features.

OCRemio uses Trakt but is not endorsed or certified by Trakt.

## What's new in OCRemio

### Watch Together

Watch with friends in sync. Click **Watch together**, create a room, click **Copy code** and send it to your friend, who pastes it under **Join**. Play, pause and seek then stay in step, and when someone picks a title, everyone's app opens it. Only the host's picks count if the host keeps control.

<img src="./images/screenshots/watch-together.jpg" width="640" alt="Watch Together open in OCRemio, with the Copy code button and two people in the room">

- Everyone needs OCRemio and plays from their own add-ons. Stream links and debrid keys are never sent.
- Rooms go through public [Nostr](https://nostr.com) relays, encrypted with the room code. The relays can see your IP address. You can use your own server instead.
- Anyone with the code can join, and names aren't verified. People in the room can open titles and start playback in your app, so only join people you trust.
- It works with the built-in player, not with external players.
- To turn it off, go to Settings > OCRemio > Features > Watch Together.

It's [StremioSync](https://github.com/t6fb3m59/stremiosync-plugin) by LogicalKarma, built in with a few [changes](vendor/stremiosync/OCREMIO-CHANGES.md).

### Hover cards

Rest the mouse on a movie or show for two seconds and a card opens over it, with the trailer, a description and buttons to play it, add it to your library or see more.

<img src="./images/screenshots/hover-card.jpg" width="640" alt="A card open over a poster, with the trailer playing, a description and buttons to play it, add it to the library or see more">

- Trailers start muted. Click the speaker to hear them at 15% volume, and they stay on until you mute them again.
- Titles without a trailer that can play here show a picture instead.
- The volume, the wait and turning the cards or trailers off are under Settings > OCRemio > Features.

Trailers come from YouTube, which can see your IP address and may show ads.

### Search autocomplete

Start typing in the search bar and matching movies and shows appear under it, with their poster and year. Click one to go straight to it, or use the arrow keys and Enter. Enter without picking one searches all your add-ons, as before.

The suggestions come from Cinemeta, Stremio's own catalog, which gets what you type as you type it. To turn them off, go to Settings > OCRemio > Features > Search Autocomplete.

### Choose Random

Can't decide? **Choose Random** on the Library page opens a case with the posters of your library. They roll past, and the one it stops on is what you watch. Pick movies, shows or both before you open it.

<img src="./images/screenshots/choose-random.webp" width="640" alt="Posters rolling past in Choose Random until one is picked">

### Watch history

A History tab in the sidebar shows everything you've watched according to [Trakt](https://trakt.tv), day by day.

- Switch between movies, shows or both.
- See your total, the past 30 days and a chart of plays per day.
- It only reads your history and never changes it.

It needs a Trakt account, see [Set up Trakt](#set-up-trakt).

### Offline downloads

A download button next to play saves a movie or episode from your debrid service. The Downloads button at the bottom left shows what's running, with pause and continue, and everything you saved.

<img src="./images/screenshots/downloads.jpg" width="640" alt="The Downloads page, with one movie downloading and the saved ones below it">

- Only sources from a debrid service can be downloaded. Torrents don't get the button.
- You can follow a download from the movie's own page too, and pause or cancel it there.
- Files go to an OCRemio folder in your Videos folder. You can pick another one on the Downloads page.
- A download that gets interrupted continues where it stopped, also after a restart.
- Without internet, OCRemio opens and plays your downloads as long as you've used it online before. If Stremio's page can't be opened at all, you get a list of your downloads that opens them in your computer's video player.

<img src="./images/screenshots/download-button.jpg" width="640" alt="A movie page with download buttons next to play, and the first source at 21%">

### Auto remove from library when a movie is finished

If you use your library as a watchlist, finished movies no longer pile up in it. A movie is removed once you've played it to the end or stopped in its last 5%.

<img src="./images/screenshots/removed-from-library.png" width="438" alt="Message saying Removed from Library, You finished Dune: Part Two">

- Series are never removed.
- It works with the built-in player and with external players.
- It's on by default. The switch is Settings > OCRemio > Features > Remove Finished Movies.

### Time remaining on the timeline

The right end of the timeline shows how much time is left. Click it to switch to the end time or the total time, and it stays that way for everything you watch.

- You can also pick it under Settings > OCRemio > Features > Time on the Timeline.

### Import to Trakt

A button on the Library page copies the movies in your library to your Trakt watchlist. Movies that are already there are skipped, and your Stremio library isn't changed. If your Trakt plan limits the size of the watchlist, the movies you added most recently go in first and the app lists the ones left out.

## Set up Trakt

The history and the import use a Trakt app of your own. It's free, you don't need Trakt VIP, and you only do this once.

1. Open [My Apps](https://developer.trakt.tv/apps) on Trakt's developer site and sign in. Trakt asks you to connect a verified GitHub account.
2. Create a new app. The name can be anything. Leave it as a Development app, and don't request a client secret.
3. As the redirect URI, enter exactly `urn:ietf:wg:oauth:2.0:oob`
4. Copy the app's **Client ID**.
5. In OCRemio, go to Settings > OCRemio > Features > Trakt Account, paste the Client ID and click **Connect**.
6. Click **Open Trakt** and enter the code that OCRemio shows.

Your sign-in is encrypted with your system's own key storage and kept away from plugins and themes. To sign out, click **Disconnect** in the same place.

Trakt deletes apps that go unused for 30 days. If that happens, create a new one and paste its Client ID.

## Also included

These come from stremio-premium.

### Skip intro, recap and credits

Click the button to skip, or × to keep watching. There's a setting to skip intros and recaps automatically. The times come from the file's chapters and from free databases that viewers fill in, [more on that below](#how-skipping-works).

![Skip credits button in the player, with the credits marked on the seek bar](./images/screenshots/skip-button.jpg)

### Player info

- Resolution, codec, frame rate, HDR format and audio format. This is read from the video that's playing, not from the release name.
- Peers, download speed, clock and the time the video ends.
- Age rating and content warnings when a title starts. They come from IMDb and Wikidata, or Kitsu for anime.
- Title logo, tracks and source when you pause.

### Subtitle styles

Add-on subtitles can be shown in four styles. Default looks like embedded subtitles and follows the color, outline, size and position from Stremio's settings. Embedded subtitles only follow those settings, and picture-based ones (PGS) can't be restyled at all.

<img src="./images/screenshots/subtitle-styles.jpg" width="640" alt="Subtitles menu with the Default, Classic, Yellow and Boxed styles">

### Night mode

A switch in the audio menu that makes loud parts quieter and quiet parts louder. The audio delay is in the same menu.

<img src="./images/screenshots/night-mode.jpg" width="640" alt="Audio menu with the delay and night mode">

### Clear Cache

Torrents you stream are saved on your disk while you watch. Under Settings > Player you can see how much space they take up and delete them. Your library, watch progress and downloads are kept.

<img src="./images/screenshots/clear-cache.jpg" width="640" alt="Clear Cache setting with 2.4 GB saved">

### From Stremio Enhanced

- mpv as the built-in player
- Upscaling shaders (Anime4K, FSRCNNX, ArtCNN, FidelityFX CAS) and frame interpolation
- Seek bar thumbnails and a stats overlay
- Themes, plugins and a marketplace for both
- Gamepad support and Discord Rich Presence

## Install

| Platform | Download |
| --- | --- |
| **Windows** (x64) | [Installer or portable, on the release page](https://github.com/littlefuckassdog/OCRemio/releases/latest) |

The portable version runs without installing, but it keeps its settings and sign-in in the same folder as the installed one. It adds nothing to the Start menu, so Windows search won't list it as an app. To get it there, right-click the file and choose Pin to Start. For macOS, Linux or Windows on ARM, [build it yourself](#build). OCRemio has only been tested on Windows x64.

The app isn't code-signed, so Windows and macOS may warn you the first time. On Windows, click More info > Run anyway. Only do this for files from the [release page](https://github.com/littlefuckassdog/OCRemio/releases).

On first launch the app downloads the streaming server, and FFmpeg if you don't have it, so you need to be online. If you used stremio-premium or Stremio Enhanced before, your sign-in and settings are copied over.

### Updating

When a new version is out, a notice at the top right of the home page opens its release page. The app checks GitHub for this, but it never downloads or installs an update itself. Install the new version over the old one, and you stay signed in and keep your settings.

<img src="./images/screenshots/new-version.jpg" width="640" alt="The home page with a New version 1.0.5 notice at the top right">

[UPDATING.md](UPDATING.md) explains how to bring in new versions of the original.

### Uninstalling

On Windows, uninstalling also removes your sign-in and everything else the app stored. On macOS and Linux, delete the data folder yourself:

- macOS: `~/Library/Application Support/ocremio`
- Linux: `~/.config/ocremio`

## How skipping works

If the file has chapters with names like "Opening" or "Credits", the app uses those. They're exact for your copy.

It also asks [IntroDB](https://introdb.app), [TheIntroDB](https://theintrodb.org) and [SkipDB](https://skipdb.tv), for everything the chapters don't name. If none of them know the episode and it's an anime, it asks [AniSkip](https://github.com/aniskip) too. They get the title's ID, the season and episode, and the length of the video. Nothing about your account is sent.

All of these databases have some wrong entries, so the app compares them:

1. Impossible times are dropped, like an intro in the second half of the episode. So are studio logos.
2. Times made for a much longer or shorter cut count less.
3. The time most databases agree on is used.
4. If there are chapters near that time, or two chapters as far apart as the intro is long, the app moves the time to them. Those chapters don't need names.
5. If the databases disagree and the chapters don't help, there is no intro or recap button.

The video itself is never scanned, so this doesn't slow down playback.

It doesn't work, or not well, when:

- Nobody has added the episode yet. This is common with new and little-known shows.
- Only one database has the episode and its time is wrong. There's nothing to compare it with.
- The file has no chapters. The times can then be off by a few seconds.
- You have another cut than the one that was timed, and the file has no chapters.
- Stremio doesn't know what the video is, for example your own files. Named chapters still work.

You can add missing times or correct wrong ones on [IntroDB](https://introdb.app) and [TheIntroDB](https://theintrodb.org).

## Build

Requires Node.js 22+.

```bash
git clone https://github.com/littlefuckassdog/OCRemio.git
cd OCRemio
npm install
npm run dev
```

Run the tests with `npm test`. Package the app with `npm run build:win:x64`, and find it in `release-builds`. There are also `build:win:arm64`, `build:mac:arm64`, `build:mac:x64`, `build:linux:x64` and `build:linux:arm64`.

## Credits

Built on [Stremio Enhanced](https://github.com/REVENGE977/stremio-enhanced), created by [@REVENGE977](https://github.com/REVENGE977). [stremio-premium](https://github.com/tr33k/stremio-premium), which this is forked from, is by [@tr33k](https://github.com/tr33k).

Powered by [Stremio Web](https://github.com/Stremio/stremio-web), [mpv](https://mpv.io) and [Electron](https://www.electronjs.org).

Skip times by [IntroDB](https://introdb.app), [TheIntroDB](https://theintrodb.org), [AniSkip](https://github.com/aniskip) and [SkipDB](https://skipdb.tv), whose data is available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

Watch history by [Trakt](https://trakt.tv).

Player screenshots show [Sintel](https://durian.blender.org), © Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The hover card, download and update screenshots show [Blender's open movies](https://studio.blender.org/films/), © Blender Foundation, [Creative Commons Attribution](https://studio.blender.org/remixing/).

## License

OCRemio's own code is [MIT](LICENSE.md), with the copyright notices of the original authors. Watch Together is [AGPL 3.0 or later](vendor/stremiosync/LICENSE), and [the other parts](THIRD-PARTY-NOTICES.md) have their own licenses. The downloads also contain parts under other licenses, such as mpv under the GPL, see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
