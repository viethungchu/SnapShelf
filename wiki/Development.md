# Development

SnapShelf is built with **Electron 45**, **React 19**, **TypeScript** and
**Vite**. Packaging is handled by **electron-builder** with Linux AppImage/deb
and Windows NSIS/portable targets.

Repository: https://github.com/viethungchu/SnapShelf

## Project layout

```text
src/
  shared/            Types, default shortcuts, settings schema
  main/
    main.ts          Windows, capture flows, tray, shortcuts, library, IPC
    imageUtils.ts    Crop, overlap detection, scrolling stitch
    shortcuts.ts     Global shortcut registration + conflicts
    store.ts         Atomic JSON state store
  preload.ts         contextBridge API exposed as window.snapshelf
  renderer/
    pages/           Workspace, Overlay, Picker, Scrolling, Countdown,
                     Editor (+ model), Settings
    components/      Shell, sidebar, topbar, shared UI
    styles/          Ink sidebar, cream canvas, coral accent theme
dist-electron/       Bundled main + preload (esbuild, CJS)
dist/                Production renderer (Vite)
build/               App + tray icons for packaging
scripts/             dev, build-electron, generate-icons, release helpers
tests/               unit.mjs, e2e.mjs, fixtures/demo-bg + demo.html
wiki/                Source pages for this GitHub wiki
docs/                RELEASING.md
```

## How capture works

1. The main process grabs a display bitmap with `desktopCapturer.getSources`.
2. Region, delayed and scrolling flows open transparent overlay windows over a
   frozen image of the display.
3. The selected rectangle is cropped in the main process using physical pixels.
4. The capture is saved to the library folder with a thumbnail, and its metadata
   is written atomically to `state.json`.
5. Scrolling capture collects manual frames while the user scrolls, detects the
   vertical overlap between the previous stitched image and the new frame, and
   writes the combined PNG.

The renderer never touches the filesystem directly: it calls the typed API
exposed by the preload script, and library/temp images are served through a
custom `snapfile://` protocol.

## Build from source

Requirements: Node.js 20+ (developed on Node 24), npm, and the usual Electron
Linux build libraries. Building Windows targets from Linux also needs Wine
(`wine`, `wine64`, `wine32:i386`).

```bash
git clone git@github.com:viethungchu/SnapShelf.git
cd SnapShelf
npm install
npm run typecheck
npm run build
npm start                 # build + launch Electron
```

## Tests

```bash
npm run test:unit   # 26 unit tests for scrolling stitcher, auto-start + updates
npm run test:e2e    # builds, then runs the full Electron E2E suite (42 checks)
npm test            # same as test:e2e
```

The E2E suite drives the real Electron app with Playwright: all six capture
modes, the complete editor tool set, crop/rotate/undo/redo, workspace import,
paste, search, sort, favorites, rename, delete, settings, autostart, shortcut
conflicts, update banner/settings, library migration, scrolling stitch +
duplicate detection, tray behaviour and global shortcuts. It runs headlessly by starting Xvfb (`:98`) and
openbox when `DISPLAY` is unset.

Useful environment flags:

- `E2E_KEEP=1` keeps the temporary user-data/library directory.
- `E2E_SHOTS=<dir>` changes where screenshots are written (default
  `test-results/e2e`).
- `SNAPSHELF_DISABLE_TRAY=1` skips tray creation.
- `SNAPSHELF_DISABLE_UPDATE_CHECK=1` disables update checks;
  `SNAPSHELF_UPDATE_FEED_URL` overrides the release feed URL for tests.
- `SNAPSHELF_USER_DATA` and `SNAPSHELF_TEMP_DIR` override paths for testing.

## Packaging

```bash
npm run dist:linux   # AppImage + deb
npm run dist:win     # NSIS installer + portable exe
```

- Packaging scripts pass `--publish never`; publishing is done by the release
  workflow, not by electron-builder.
- Windows cross-builds from Linux need an X server for Wine:
  `DISPLAY=:99 WINEDEBUG=-all npm run dist:win`.
- On low-memory machines set `ELECTRON_BUILDER_COMPRESSION_LEVEL=5` so the
  portable 7-Zip step does not get OOM-killed.

## Releasing

Releases are automated from `main` with one command:

```bash
./scripts/publish-release.sh 1.0.2
```

Pushing the `v*` tag triggers
[`.github/workflows/release.yml`](https://github.com/viethungchu/SnapShelf/blob/main/.github/workflows/release.yml),
which runs the full test suite, builds Linux and Windows packages on separate
runners and publishes the GitHub Release.

See
[`docs/RELEASING.md`](https://github.com/viethungchu/SnapShelf/blob/main/docs/RELEASING.md)
for the complete tutorial, troubleshooting and rollback instructions.

## Contributing

Issues and pull requests are welcome on
[GitHub](https://github.com/viethungchu/SnapShelf). Before opening a PR:

1. Keep changes consistent with the existing TypeScript/React structure.
2. Run `npm run typecheck` and `npm run test:e2e`.
3. Describe what changed and how you tested it.

## License

MIT
