# Third-party notices

OCRemio's own code is under the [MIT license](LICENSE.md). The Windows downloads also contain:

| Part | License | Source |
| --- | --- | --- |
| [mpv](https://mpv.io) (`libmpv-2.dll`), with FFmpeg and other libraries built in | GPL, see [licenses/GPL-3.0.txt](licenses/GPL-3.0.txt) | The exact build and mpv commit are in `libmpv-source.txt`, next to the app |
| [Electron](https://www.electronjs.org) and Chromium | MIT, BSD and others, see `LICENSE.electron.txt` and `LICENSES.chromium.html` next to the app | https://github.com/electron/electron |
| FFmpeg inside Electron (`ffmpeg.dll`) | LGPL 2.1 or later, see [licenses/LGPL-2.1.txt](licenses/LGPL-2.1.txt) | https://github.com/electron/electron |
| [SDL](https://www.libsdl.org) (`SDL2.dll`) and [@kmamal/sdl](https://github.com/kmamal/node-sdl) | zlib and MIT | https://github.com/libsdl-org/SDL |
| [electron-libmpv](https://github.com/REVENGE977/electron-libmpv) and the other npm packages | MIT, ISC and similar, in each package's folder | Listed in `package-lock.json` |

`libmpv-2.dll` is unmodified and can be replaced with your own build. Because it is under the GPL, a
download as a whole is passed on under the terms of the GPL. The MIT license of OCRemio's own code
stays as it is.

The streaming server and FFmpeg's command line tools aren't included. The app downloads them on first
launch.
