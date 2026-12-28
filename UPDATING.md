# Bringing in a new version of the original

OCRemio is based on [stremio-premium](https://github.com/tr33k/stremio-premium) and never updates
itself. Run these in a terminal in this folder:

```
git remote add upstream https://github.com/tr33k/stremio-premium.git   # only the first time
git status                 # should say there's nothing to commit
git tag before-update      # a way back
git fetch upstream
git merge upstream/main
```

If git reports conflicts, open the files it names, keep both sides where they belong, then
`git add` them and `git commit`. Things to watch for:

- `package.json`, `build/installer.nsh`, `src/utils/migrateDataFolder.ts`, `src/core/Properties.ts`:
  keep the "OCRemio" / `ocremio` names and `"publish": null`. They stop the
  original's installer from replacing this app.
- `package.json`: keep `"author": "OCR"`. Windows shows it as the company.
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
