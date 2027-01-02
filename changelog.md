# Changelog

## 1.0.6

- **Search autocomplete:** start typing in the search bar and matching movies and shows appear under it, with their poster and year. Click one to go straight to it. What you type goes to Cinemeta, Stremio's own catalog. The switch is Settings > OCRemio > Features > Search Autocomplete.
- **Time remaining:** the right end of the timeline now shows how much time is left. Click it to switch to the end time or the total time, and it stays that way for everything you watch.
- **Fixed Continue Watching starting over:** a movie or episode could start right after the intro or recap instead of where you left off. This only happened if you had Auto-Skip Intros & Recaps turned on.
- Play on a hover card now resumes titles that are also in one of the rows on your home page. It opened the source list before.

## 1.0.5

- **Downloads:** save movies and episodes from your debrid service and watch them offline. A download button sits next to play, and the Downloads button at the bottom left shows what's downloading and what's done.
- **Hover cards:** rest the mouse on a movie or show to see its trailer, a description and buttons. Trailers start muted. Turn the sound on and it stays on, at 15% volume, until you mute it again.
- **Choose Random** on the Library page opens a case with your movies and shows and picks one to watch.
- **Settings > OCRemio > Features** has the options for everything OCRemio adds. Watch Together, Remove Finished Movies and the Trakt account moved there from Player.
- A notice at the top right of the home page when a new version is out. It opens the release page, nothing is installed by itself.
- Addons no longer lights up in the sidebar for a moment when you leave History.

## 1.0.4

- **Watch Together:** watch with friends in sync. Create a room, send the code, and whoever picks a title brings everyone along.
- The sidebar no longer jumps when you switch pages.

## 1.0.3

A security update. Everyone on 1.0.2 should install it.

- External players, links and downloads are checked more strictly.
- If you set a player path by hand, OCRemio asks you once to approve it. The path has to be a program on this computer, not on a network share.

## 1.0.2

More accurate skip buttons, videos that start faster, and a way to clear the cache.

**New**

- **Clear Cache** in Settings > Player shows how much space watched streams take up and deletes them.
- **Default subtitle style** for add-on subtitles. They now look like embedded ones and follow your subtitle settings in Stremio. Classic, Yellow and Boxed are still there.

**Skip buttons**

- Intro times are a lot more accurate. The app now asks IntroDB and SkipDB as well as TheIntroDB, goes with what most of them agree on and lines that up with your file's chapters.
- It tells extended and normal cuts of the same episode apart.
- No button when the databases contradict each other and the chapters don't settle it, instead of one in the middle of a scene.
- No more buttons for studio logos, for opening scenes that a database took for a recap, or for a recap in the very first episode of a show.
- Skip credits stops at a scene in the middle of the credits when there is one.
- Much lighter: it no longer runs ffmpeg to check the video while you watch.
- Fixed wrong intro times on slow streams, buttons missing after going back to the player, and buttons not returning after the connection was gone.

**Better**

- Videos start faster. The sound device and the end of the file are made ready while the video is still loading.
- Linux: the built-in player works without installing extra libraries, and the AppImage no longer needs libfuse2.
- The streaming server's log no longer grows forever.

**Fixed**

- The video and subtitles loaded again, up to three times, when you started watching within a few seconds of opening the app.
- Some torrents started without the add-on's trackers, which left them with fewer peers.
- Videos didn't stream when the check for a new streaming server got stuck.
- A black picture when a new video started right as the last one stopped.
- Words in italics were tiny in add-on subtitles.
- Downloads failed for files with a "%" in their name.
- The window grew a little on every start, and forgot it was maximized when you closed it while minimized.
- Updates got stuck when your Downloads folder was moved or has another name.
- Updating turned "Launch when Windows starts" off.
- Windows ARM64: FFmpeg was downloaded again on every start.
- stremio:// links didn't open the app on macOS, stopped working after closing the portable version, and stayed behind after uninstalling.

## 1.0.1

Lighter, faster, and a player that looks like it belongs in Stremio.

**New**

- **Subtitle styles.** Classic, Yellow or Boxed in the subtitles menu, for add-on subtitles only. Embedded ones keep their own look.
- **Night mode.** A switch in the audio menu that evens out loud and quiet parts.
- **Downloaded amount** in the top bar, next to the peers and speed.
- **More media info.** Bit depth, frame rate, DTS-HD MA, DTS:X and add-on subtitles. It comes from what mpv is decoding, so a wrong release name no longer shows wrong info.

**Better**

- Age rating, stats and skip button restyled to match Stremio's own controls. The skip button fills up as the intro plays.
- Skip button shows up about 7 seconds sooner on files without chapters, and right away after seeking into an intro.
- Add-on subtitles load faster, and a stuck download no longer holds them up.
- Lighter player, faster start and a much smaller install.
- Closing the window now quits the app by default. "Close to system tray" is still in the settings, and a saved choice is kept.

**Fixed**

- The subtitles menu kept redrawing its size buttons while open.
- Add-on subtitles started before the video did.
- Skipping could jump to the end of the video, or past a long first chapter called "Opening".
- The skip button covered open menus and flashed back after a skip.
- Slow or failed skip lookups blocked the next episode.
- The title and age rating ran into the peers and clock.
- Linux .deb: installs the ALSA sound library it needs.

## 1.0.0

The first release of Stremio Premium. Everything Stremio does, plus:

**New in this fork**

- **Skip intro, recap and credits.** Timings from the file's chapters, TheIntroDB and AniSkip, lined up with the cuts in your copy of the episode. One click, or fully automatic.
- **Media info from the file.** Resolution, codec, HDR10 / HDR10+ / Dolby Vision, Atmos and channel layout, read straight from the video.
- **Pause screen** with the title logo, media info, audio and subtitle tracks, year and genre.
- **Live stream stats** in the player bar: peers, speed, clock and when the episode ends.
- **Maturity ratings** as a title starts, for movies, shows and anime.
- **No Stremio Service needed.** The streaming server and ffmpeg are set up by the app.

**From [Stremio Enhanced](https://github.com/REVENGE977/stremio-enhanced) by [REVENGE977](https://github.com/REVENGE977)**

- Embedded mpv with upscaling shaders (Anime4K, FSRCNNX, ArtCNN, FidelityFX CAS) and frame interpolation
- Seek bar thumbnails and a stats overlay
- Themes, plugins and a marketplace, gamepad navigation and Discord Rich Presence
