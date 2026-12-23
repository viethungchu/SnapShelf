# Getting Started

This page walks you from download to your first polished screenshot.

## System requirements

- **Windows:** Windows 10 or 11, x64.
- **Linux:** x64 distribution with a desktop environment. X11 is recommended for
  global shortcuts; see [FAQ](FAQ#global-shortcuts-do-not-work-on-wayland) for
  Wayland notes.
- A display of at least 1280×720 is recommended.

## Install

### Linux — AppImage (portable)

Download `SnapShelf-<version>-x86_64.AppImage` from
[Releases](https://github.com/viethungchu/SnapShelf/releases/latest), then:

```bash
chmod +x SnapShelf-*-x86_64.AppImage
./SnapShelf-*-x86_64.AppImage
```

If FUSE is unavailable, run it with `--appimage-extract-and-run`.

### Linux — Debian / Ubuntu package

```bash
sudo apt install ./SnapShelf-<version>-amd64.deb
snapshelf
```

The package installs to `/opt/SnapShelf/` and adds **SnapShelf** to your
Applications menu (Graphics). Remove it with `sudo apt remove snapshelf`.

### Windows — Installer

Run `SnapShelf-Setup-<version>.exe`. The installer is per-user (no administrator
password needed), lets you choose the install folder, and creates Desktop and
Start Menu shortcuts. Silent install: `SnapShelf-Setup-<version>.exe /S`.

### Windows — Portable

Run `SnapShelf-<version>-portable.exe` directly. It unpacks into a temporary
folder on launch and stores captures in your normal `Pictures\SnapShelf` folder.

### If Windows SmartScreen shows a warning

SnapShelf's Windows binaries are not code-signed yet, so Microsoft Defender
SmartScreen may show:

> Von Microsoft Defender SmartScreen wurde der Start einer unbekannten App
> verhindert. Die Ausführung dieser App stellt u. U. ein Risiko für den PC dar.

This is an unknown-publisher warning, not a virus detection. To continue:

1. Download only from the official
   [GitHub Releases](https://github.com/viethungchu/SnapShelf/releases/latest)
   page.
2. On the SmartScreen dialog, click **Weitere Informationen**.
3. Click **Trotzdem ausführen**.

Some Linux desktops may also ask you to trust the AppImage; mark it executable
with `chmod +x` and allow it to run if prompted.

## Your first capture

1. Launch SnapShelf. The workspace opens with the six **Quick capture** tiles.
2. Click **Region** (or press `Ctrl+Shift+1`).
3. The screen freezes and an overlay appears. Drag a rectangle around what you
   want; the badge shows the live pixel size.
4. Release the mouse. SnapShelf captures the region, saves it to your library
   and opens it in the editor.
5. Pick a tool on the left (for example the rectangle or arrow tool), draw on
   the image, and add a text note if you like.
6. Click **Copy & close** to save the edit, copy a PNG to your clipboard and
   return to the workspace. Or press `Save` to stay in the editor.

Other quick actions:

- **Full screen** (`Ctrl+Shift+2`) captures the whole display instantly.
- **Window** (`Ctrl+Shift+3`) opens a picker of open windows.
- **Delayed** (`Ctrl+Shift+5`) lets you choose a region, then counts down from
  3 seconds (configurable in Settings).
- **Scrolling** (`Ctrl+Shift+4`) captures a tall page in several frames.
- **Previous** (`Ctrl+Shift+6`) repeats your last region capture.
- Press `Esc` in the overlay to cancel.

> Clicking **Region** while the overlay is open lets you drag once; releasing
> the mouse captures immediately. Press `Enter` with no selection to capture the
> whole display.

## Where are my captures stored?

By default, captures and thumbnails go to:

| Platform | Captures folder | App state |
| --- | --- | --- |
| Linux | `~/Pictures/SnapShelf` | `~/.config/SnapShelf/state.json` |
| Windows | `%USERPROFILE%\Pictures\SnapShelf` | `%APPDATA%\SnapShelf\state.json` |

You can choose any folder in **Settings → Library → Change…**. Existing captures
and thumbnails are moved to the new folder automatically.

## Working with captures

- **Import** images with the **Import** button or drag-and-drop PNG/JPEG files.
- **Paste** an image from your clipboard with the **Paste** button or `Ctrl+V`.
- Hover a card and click the **heart** to favorite it, or **⋯ → Rename**.
- Use the search box and the sort menu to find captures by name, source or size.
- Open a capture into the editor by clicking its card; use the back arrow to
  return to the workspace.

## Next steps

- [Features](Features) — everything SnapShelf can do
- [Shortcuts](Shortcuts) — all default key bindings
- [FAQ](FAQ) — common questions and fixes
