# SnapShelf

**Capture. Polish. Share.**

SnapShelf is a desktop screenshot studio for Windows and Linux, inspired by the
"capture → annotate → keep it on a shelf" workflow of tools like Screenpresso.
It combines fast region / window / full-screen / delayed / scrolling capture with
a layered annotation editor and a searchable capture library.

Built with Electron 45, React 19, TypeScript and Vite.

> **Wiki:** https://github.com/viethungchu/SnapShelf/wiki — introduction, getting
> started, feature tour, shortcuts, FAQ and development notes. The page sources
> live in [`wiki/`](wiki) and are published with `./scripts/publish-wiki.sh`.

---

## Install

Pre-built artifacts for the latest release are on
[GitHub Releases](https://github.com/viethungchu/SnapShelf/releases/latest) (the
commands below use `<version>` for the release version). Until Windows code
signing is configured (see [`docs/CODE_SIGNING.md`](docs/CODE_SIGNING.md)),
SmartScreen may show a "Windows protected your PC" prompt — choose
**Weitere Informationen → Trotzdem ausführen** (**More info → Run anyway**).
Some Linux launchers may ask you to trust the AppImage.

### Linux (x64)

| Artifact | Size | Use |
| --- | --- | --- |
| `release/SnapShelf-<version>-x86_64.AppImage` | ~127 MB | Portable, no install needed |
| `release/SnapShelf-<version>-amd64.deb` | ~101 MB | Debian / Ubuntu package |

**AppImage**

```bash
VERSION=1.0.0
chmod +x "release/SnapShelf-$VERSION-x86_64.AppImage"
"release/SnapShelf-$VERSION-x86_64.AppImage"
```

If FUSE is unavailable, run `"release/SnapShelf-$VERSION-x86_64.AppImage" --appimage-extract-and-run`.

**Debian / Ubuntu**

```bash
VERSION=1.0.0
sudo apt install "./release/SnapShelf-$VERSION-amd64.deb"
snapshelf
```

The package installs to `/opt/SnapShelf/` and adds a **SnapShelf** entry under
Applications → Graphics (desktop file `snapshelf.desktop`, executable `snapshelf`).
`sudo apt remove snapshelf` uninstalls it; captured files in `~/Pictures/SnapShelf`
are left alone.

### Windows (x64, Windows 10/11)

| Artifact | Size | Use |
| --- | --- | --- |
| `release/SnapShelf-Setup-<version>.exe` | ~122 MB | Installer (per-user, no admin required) |
| `release/SnapShelf-<version>-portable.exe` | ~111 MB | Single-file portable build |

The installer lets you choose the install folder and creates Desktop and Start
Menu shortcuts; it can be run silently with e.g. `SnapShelf-Setup-1.0.0.exe /S`.
The portable executable unpacks itself to a temporary folder on launch and keeps
its library in the normal `Pictures\SnapShelf` folder.

---

## Features

### Capture

- **Region** — frozen-screen overlay, drag a box, release to capture. Live size
  badge in physical pixels; `Enter` captures the whole display, `Esc` cancels.
- **Full screen** — captures the current display immediately.
- **Window** — picker lists open windows with thumbnails and titles.
- **Delayed** — pick a region, then capture after a countdown (default 3 s,
  configurable 2–10 s in Settings).
- **Previous region** — instantly recaptures the last region you selected.
- **Scrolling** — select a region, then step the page while SnapShelf captures
  viewports. Frames are stitched vertically using pixel-row overlap detection;
  unchanged frames are rejected as duplicates ("No new content detected") and a
  hard cap prevents runaway images. Finish opens the stitched result in the editor.

### Editor

Non-destructive layers over the original image:

- Select/move, rectangle, ellipse, arrow, line, pen, highlighter, text, step
  badges (auto-numbered), blur, redact, and crop/rotate (90° left/right).
- Layer list with click-to-select and per-layer delete; the inspector edits
  colours, stroke widths, opacity, font sizes and blur strength for the selected
  annotation (or as the default for new ones).
- Undo / redo history, zoom controls, fit / 100% view. Rotate and crop flatten
  annotations into the base image (both are undoable).
- **Save** (updates the library item and marks it edited) and **Copy & close**
  (saves, writes a PNG to the clipboard and returns to the workspace).

### Workspace / library

- Responsive card grid and compact list view; tall scrolling captures get a
  portrait thumbnail so they are readable at a glance.
- Search by name, source or dimensions; sort by newest, oldest or name.
- Favorites filter, rename, save a copy to any path, copy image to clipboard,
  delete (with confirmation, removes file + thumbnail).
- Import PNG/JPEG files through the file dialog or drag-and-drop; paste from the
  clipboard with the **Paste** button or `Ctrl+V`.

### Settings

- Output format PNG or JPEG (with 1–100 quality slider).
- Copy captures to clipboard automatically.
- Open the editor after capturing (on/off).
- Close to tray (on/off) and **Start SnapShelf automatically** at login: XDG
  autostart on Linux (deb and AppImage) and a login item / Windows Startup Apps
  entry on Windows (installed and portable builds).
- Delayed capture timer.
- Library folder picker — existing captures and thumbnails are migrated to the
  new folder automatically.
- Recordable global shortcuts with duplicate/conflict detection and one-click
  reset to defaults.
- **Updates:** checks GitHub Releases at startup (on by default) and shows a
  dismissible update banner, plus a manual **Check for updates** button. On
  Windows installed builds, **Update now** downloads the Setup installer and
  opens it after SnapShelf quits; AppImage builds download, replace themselves
  and restart automatically; `.deb` and portable builds download the matching
  package to Downloads and reveal it. Development/unknown builds open the
  release page. Turn automatic checks off for fully offline use.

### System integration

- Tray icon with capture shortcuts, **Open SnapShelf** and **Quit**.
- Closing the window hides to the tray; launching SnapShelf again restores the
  hidden window (single-instance lock).
- Global shortcuts via Electron `globalShortcut`.

---

## Default shortcuts

Global shortcuts (work even when SnapShelf is hidden; all can be changed in
Settings → Shortcuts):

| Action | Default (Windows / Linux) |
| --- | --- |
| Capture region | `Ctrl+Shift+1` |
| Capture full screen | `Ctrl+Shift+2` |
| Capture window | `Ctrl+Shift+3` |
| Scrolling capture | `Ctrl+Shift+4` |
| Delayed capture | `Ctrl+Shift+5` |
| Capture previous region | `Ctrl+Shift+6` |
| Open SnapShelf | `Ctrl+Shift+0` |

The shipped artifacts and test suite target Windows and Linux.

### Overlay

| Key / action | Result |
| --- | --- |
| Drag | Select a region; releasing captures immediately |
| `Enter` | Capture the entire display (when nothing is selected) |
| `Esc` | Cancel the drag, or close the overlay |

### Editor

| Key | Tool / action |
| --- | --- |
| `V` | Select / move |
| `C` | Crop (and rotate buttons) |
| `R` / `O` | Rectangle / Ellipse |
| `A` / `L` | Arrow / Line |
| `P` / `H` | Pen / Highlighter |
| `T` / `N` | Text / Step badge |
| `B` / `D` | Blur / Redact |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Undo / Redo |
| `Ctrl+S` | Save |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` / `Ctrl+1` | Zoom in / out / fit / 100% |
| Arrow keys (`Shift` = 10 px) | Nudge the selected layer |
| `Delete` / `Backspace` | Delete the selected layer |
| `Enter` (crop tool) | Apply crop |
| `Esc` | Cancel crop / deselect / return to Select |

### Workspace

| Key | Action |
| --- | --- |
| `Ctrl+V` | Paste clipboard image (when no text field is focused) |

---

## Where data is stored

| Item | Location |
| --- | --- |
| Captures & thumbnails | `~/Pictures/SnapShelf` (Linux) / `%USERPROFILE%\Pictures\SnapShelf` (Windows), or the folder chosen in Settings → Library |
| App state (`state.json`) | Linux: `~/.config/SnapShelf/state.json` · Windows: `%APPDATA%\SnapShelf\state.json` |
| Logs | `<userData>/logs` |

`state.json` stores settings, the capture index, the last region and is written
atomically. Captures are never uploaded anywhere. SnapShelf makes no network
request except the optional update check against the GitHub Releases API when
**Check for updates automatically** is on (default) or when you press **Check
for updates**; it sends no capture data or identifiers. Turn automatic checks
off for fully offline use.

Advanced overrides (mainly for tests): `SNAPSHELF_USER_DATA` changes the
`userData` folder, `SNAPSHELF_TEMP_DIR` changes the scratch folder for overlay
frames, `SNAPSHELF_DISABLE_TRAY=1` skips tray creation,
`SNAPSHELF_DISABLE_UPDATE_CHECK=1` disables update checks, and
`SNAPSHELF_UPDATE_FEED_URL` points update checks at a local fixture.

---

## Build from source

Requirements: Node.js 20+ (developed on Node 24), npm, and the usual Electron
Linux build libraries. Building the Windows targets from Linux additionally
needs Wine (`wine`, `wine64`, `wine32:i386`).

```bash
npm install
npm run typecheck
npm run build
npm start                 # build + launch Electron

npm run dist:linux        # AppImage + deb into release/
npm run dist:win          # NSIS installer + portable exe into release/
```

### Notes for packaging

- **Windows cross-builds** require an X server for Wine. In a headless container:

  ```bash
  DISPLAY=:99 WINEDEBUG=-all npm run dist:win
  ```

- **Low-memory machines**: electron-builder's portable target uses 7-Zip with
  `-mx=9` by default, which can get OOM-killed on 8 GB hosts. Set
  `ELECTRON_BUILDER_COMPRESSION_LEVEL=5` (or lower) when building the portable
  exe:

  ```bash
  DISPLAY=:99 WINEDEBUG=-all ELECTRON_BUILDER_COMPRESSION_LEVEL=5 npm run dist:win
  ```

- **Windows code signing** is optional and driven by GitHub Actions secrets:
  set `WINDOWS_CSC_LINK` (base64 `.pfx` or URL) and `WINDOWS_CSC_KEY_PASSWORD`
  to sign the app, NSIS installer and portable exe automatically; the workflow
  verifies every `release/*.exe` with `Get-AuthenticodeSignature`. Without the
  secrets, `electron-builder` produces unsigned binaries and Windows SmartScreen
  warns users. See [`docs/CODE_SIGNING.md`](docs/CODE_SIGNING.md) for the
  options (including SignPath Foundation free OSS signing and Azure Artifact
  Signing), exact secret setup and the code-signing policy.
- The `dist*` scripts pass `--publish never` to electron-builder, so local builds
  and CI build jobs never try to publish themselves; the workflow's `publish`
  job creates the GitHub Release instead.
- App and tray icons in `build/` are generated with `npm run icons` and
  committed; `scripts/build-electron.mjs` copies the tray and 256 px icons into
  `dist-electron/assets/` on every build (and fails if they are missing).

---

## Releasing a new version

> Step-by-step walkthrough, troubleshooting and rollback instructions:
> [`docs/RELEASING.md`](docs/RELEASING.md).

Release artifacts are **not committed to Git** — `release/` is in `.gitignore`.
Git holds the source, version bump and annotated tag; the binaries are built and
attached to a GitHub Release.

1. Start from a clean `main` branch and pick a version greater than the current
   one (e.g. `1.0.1`).
2. Prepare and push the release with the one-command wrapper:

   ```bash
   ./scripts/publish-release.sh 1.0.1
   ```

   The wrapper switches to `main`, runs `git pull --ff-only`, validates the
   release with `npm run release -- 1.0.1 --dry-run`, then runs
   `npm run release -- 1.0.1 --push`. Add `--full` to also run the E2E suite
   locally before committing (`./scripts/publish-release.sh 1.0.1 --full`).

   Under the hood, `scripts/release.mjs` checks the branch and version, bumps
   `package.json` and `package-lock.json`, runs `typecheck` and the unit tests,
   commits `Release v1.0.1` and creates the annotated tag `v1.0.1`; `--push`
   pushes `main` and the tag to `origin`. You can still run the helper directly
   (`npm run release -- 1.0.1 --dry-run` or without `--push`).
3. Pushing the `v*` tag triggers
   [`.github/workflows/release.yml`](.github/workflows/release.yml):
   - **verify** (Ubuntu 24.04) — installs Xvfb/openbox/xdotool, runs `npm ci`,
     typecheck, unit tests and the full E2E suite.
   - **build-linux** — builds the AppImage and `.deb`.
   - **build-windows** — builds the NSIS installer, `.exe.blockmap` and portable
     exe on `windows-latest` with `ELECTRON_BUILDER_COMPRESSION_LEVEL=5`.
   - **publish** — creates the GitHub Release for the tag with auto-generated
     release notes and attaches all four artifacts plus the blockmap.
4. Track the run at
   `https://github.com/viethungchu/SnapShelf/actions`; the published release is at
   `https://github.com/viethungchu/SnapShelf/releases`.

To publish artifacts built locally instead, skip `--push` and upload them with
the GitHub CLI or the Releases web UI (`gh release create v1.0.1 release/...`).
Re-running the workflow for an existing tag fails at the publish step because the
release already exists; delete the draft/release or publish a new tag.

---

## Tests

```bash
npm run test:unit   # 26 unit tests for scrolling stitcher, auto-start + updates
npm run test:e2e    # builds, then runs the full Electron E2E suite (42 checks)
npm test            # same as test:e2e
```

### Unit tests (`tests/unit.mjs`)

Bundles `src/main/imageUtils.ts`, `src/main/autoStart.ts` and `src/main/updateCheck.ts` with esbuild.

- **Scrolling stitcher (7):** 60 px overlap, 30 px (minimum) overlap, identical
  frames, fewer than 10 new rows, unrelated frames appended with no overlap,
  maximum height limit, and mixed frame heights.
- **Auto-start (9):** Linux XDG desktop entries for installed, AppImage and
  development builds (including paths with spaces), Windows login items for
  installed, portable (`PORTABLE_EXECUTABLE_FILE`) and development builds,
  writing/removing the desktop file, calling the Windows login-item API, and
  returning errors instead of throwing.
- **Updates (10):** semver comparison including `v` prefixes and prereleases,
  newer/current/older release handling, invalid tags, release URL allow-listing,
  matching release assets to each build type (AppImage, deb, NSIS, portable),
  plain-filename checks, streaming download with progress/size verification,
  partial-file cleanup on failures, successful GitHub API parsing, and
  HTTP/network/timeout errors.

### End-to-end tests (`tests/e2e.mjs`)

Drives the real Electron app via Playwright:

1. Adds the demo target window (`tests/fixtures/demo-bg.cjs` + `demo.html`).
2. Starts its own Xvfb display `:98` at 1440×900 with openbox when `DISPLAY` is
   unset, and re-execs inside `dbus-run-session` when no session bus is present.
3. Launches SnapShelf with an isolated `HOME`, `userData` and temp directory so
   it never touches your real library or autostart entries.
4. Covers all six capture modes, the overlay, the complete editor tool set,
   select/nudge/undo/redo, rotate, crop, save, copy & close (verifying the
   clipboard image), workspace import/paste/search/sort/favorite/rename/save
   copy/copy/delete, global shortcuts (`xdotool`), scrolling capture with real
   wheel scrolling and overlap stitching, duplicate detection, settings
   (real mouse-wheel scrolling down to the shortcut editor, JPEG quality, 5 s
   delay, clipboard, auto-start file create/remove, shortcut conflict + reset,
   update banner/link/dismiss, update settings check + toggle, library folder
   migration, editor-off + JPEG capture), tray close-to-tray / second-instance
   restore, and the bundled tray icon assets.
5. Saves numbered screenshots to `test-results/e2e/` and fails on any uncaught
   page error or console error.

Environment variables:

- `E2E_SHOTS=<dir>` — screenshot output directory.
- `E2E_KEEP=1` — keep the temporary user-data/library directory and print its path.
- `DISPLAY=:99` — use an existing 1440×900 X display instead of starting `:98`.

System tools: `Xvfb`, `openbox`, `dbus-run-session` are required for headless runs;
`xdotool` is optional (without it, scrolling multi-frame and global-shortcut
checks are skipped with a notice). On a machine with `DISPLAY` set, make sure the
display is 1440×900 (the capture-size assertions assume that resolution).

### What was verified during development

- `npm run typecheck` and `npm run build` pass.
- `npm run test:e2e` passes: **42 checks**, no page or console errors.
- Linux packages: `dpkg -i` installs cleanly; both the installed
  `/opt/SnapShelf/snapshelf` and the AppImage were launched from the packaged asar
  with Playwright (`isPackaged: true`) and completed a full-screen capture.
- Windows packages: installer payload (`$PLUGINSDIR/app-64.7z`) was extracted with
  7-Zip and its `SnapShelf.exe` and `resources/app.asar` SHA-256 hashes match
  `release/win-unpacked` byte-for-byte; `file` confirms valid PE32/PE32+ binaries.
- The NSIS installer could not be fully clicked through under Wine in this
  container: the process-check page reports a false "SnapShelf cannot be closed"
  condition. That is a Wine limitation rather than an installer payload issue
  (payload verified as above), but the installer was not run on a real Windows
  machine.

---

## Architecture

```
src/
  shared/            Types, default shortcuts, settings schema, IPC names
  main/
    main.ts          Electron main process: windows, capture flows, tray,
                     shortcuts, library persistence, autostart, IPC
    imageUtils.ts    BMP/bitmap helpers, crop, overlap detection, stitching
    shortcuts.ts     globalShortcut registration + conflict reporting
  preload.ts         contextBridge API exposed as window.snapshelf
  renderer/
    pages/           WorkspacePage, OverlayPage, WindowPickerPage, ScrollPage,
                     CountdownPage, EditorPage (+ model.ts), SettingsPage
    styles/          Warm editorial UI: ink sidebar, cream canvas, coral accent
                     (Manrope UI + Fraunces headings, bundled via Fontsource)
dist-electron/       esbuild CJS bundles for main + preload
dist/                Vite production renderer
build/               Packaging icons (ico + png set + tray icons)
scripts/             dev, build-electron, generate-icons
tests/               unit.mjs, e2e.mjs, fixtures/demo-bg.cjs + demo.html
```

Capture uses `desktopCapturer.getSources` to grab a frozen frame per display;
region/delayed/scrolling open transparent overlay windows over the frozen image,
and the selected rectangle is cropped in the main process (physical pixels).
Scrolling capture takes manual frame captures while the demo/target page is
scrolled, detects the vertical overlap between consecutive frames, and stitches
them into one tall PNG. The `snapfile://` custom protocol serves library files and
temporary images to the renderer; all writes and image processing happen in the
main process.

Cross-platform notes:

- **Wayland**: global shortcuts rely on Electron's `globalShortcut`; on stock
  Wayland sessions (GNOME/KDE) apps cannot grab arbitrary global hotkeys, so use
  the tray menu or X11 session if shortcuts do not register. The Settings page
  reports registration failures; screen capture itself works through the portal
  when available.
- **Windows**: captured physical pixels follow display scaling; multi-monitor
  capture overlays are created per display.
- **Tray**: Qt/StatusNotifier applets are required on Linux for the tray icon.
  Without one, SnapShelf still runs; closing the window then quits normally.
- The app is named **SnapShelf** and deliberately does not use the Screenpresso
  name or branding.

## License

MIT
