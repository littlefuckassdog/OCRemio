# Bringing in a new version of the original

Stremio Reimagined is a personal build of [stremio-premium](https://github.com/tr33k/stremio-premium).
It never updates itself. Your changes are commits on the local `personal` branch, and pushing is
turned off. Run these in a terminal in this folder:

```
git switch personal
git status                 # should say there's nothing to commit
git tag before-update      # a way back
git fetch origin
git merge origin/main
```

If git reports conflicts, open the files it names, keep both sides where they belong, then
`git add` them and `git commit`. Things to watch for:

- `package.json`, `build/installer.nsh`, `src/utils/migrateDataFolder.ts`, `src/core/Properties.ts`:
  keep the "Stremio Reimagined" / `stremio-reimagined` names and `"publish": null`. They stop the
  original's installer from replacing this app.
- `src/core/Updater.ts`, `src/preload/ui/settings/updatesSettings.ts`: keep our short versions.
  The original's download its own releases.

Then check it and build the installer, which ends up in `release-builds`:

```
npm ci
npm test
npm run build:win:x64
```

Close the app and run the new installer. Your sign-in, settings and Trakt connection stay.

To undo the merge: `git reset --hard before-update`. Remove the tag with `git tag -d before-update`
before the next update.
