# SnapShelf

**Capture. Polish. Share.**

SnapShelf is a desktop screenshot studio for **Windows and Linux**, inspired by
the "capture → annotate → keep it on a shelf" workflow of tools like
Screenpresso. It combines fast region, window, full-screen, delayed and
scrolling capture with a layered annotation editor and a searchable capture
library.

![SnapShelf workspace](images/workspace.png)

## Why SnapShelf?

- **One place for every screenshot.** Captures, imports and clipboard pastes
  land in a tidy, searchable shelf instead of getting lost in folders.
- **Markup that stays editable.** Rectangles, arrows, steps, text, blur and more
  are layers until you save, with full undo/redo.
- **Scrolling capture built in.** Select a region, scroll the page, and SnapShelf
  stitches the frames into one tall image.
- **Privacy first.** Everything runs locally. There is no telemetry, no account
  and no network upload; the optional GitHub update check can be turned off.
- **Fast to reach.** Global shortcuts, a tray menu and a single-instance app keep
  capture one keypress away.

## Capture modes

| Mode | What it does | Default shortcut |
| --- | --- | --- |
| **Region** | Drag a box on a frozen screen; release to capture | `Ctrl+Shift+1` |
| **Full screen** | Grab the current display immediately | `Ctrl+Shift+2` |
| **Window** | Pick an open window from a thumbnail picker | `Ctrl+Shift+3` |
| **Scrolling** | Stitch a long page while you scroll | `Ctrl+Shift+4` |
| **Delayed** | Pick a region, then capture after a countdown | `Ctrl+Shift+5` |
| **Previous** | Recapture the exact same region again | `Ctrl+Shift+6` |
| **Open SnapShelf** | Bring the workspace to the front | `Ctrl+Shift+0` |

[See all shortcuts →](Shortcuts)

## A real annotation editor

SnapShelf's editor works on non-destructive layers over the original image:

- **Tools:** select/move, rectangle, ellipse, arrow, line, pen, highlighter,
  text, numbered step badges, blur and redact.
- **Crop & rotate:** crop to any area and rotate 90° left/right; annotations are
  flattened into the base image when you crop or rotate, and both are undoable.
- **Style controls:** colours, stroke widths, opacity, font size and blur strength.
- **History & zoom:** undo/redo, zoom in/out, fit to screen, 100% view.
- **Save or send:** `Save` updates the library item; `Copy & close` saves and
  puts a PNG on the clipboard, returning you to the workspace.

![SnapShelf editor](images/editor.png)

## A workspace that stays organised

- Card grid and compact list views.
- Search by name, source or dimensions; sort by newest, oldest or name.
- Favorites, rename, save a copy, copy image, delete.
- Import PNG/JPEG files or paste from the clipboard with `Ctrl+V`.
- Tall scrolling captures get a portrait thumbnail so they stay readable.

## Built for the desktop

- **Tray icon** with quick capture actions, **Open SnapShelf** and **Quit**.
- **Close to tray** keeps SnapShelf running in the background; launching it
  again restores the hidden window.
- **Start SnapShelf automatically** at login on Linux (XDG autostart) and
  Windows (Startup Apps), including installed, AppImage and portable builds.
- **Settings** for PNG/JPEG output, JPEG quality, clipboard copy, editor
  behaviour, delayed timer, library folder, global shortcuts and one-click
  update checks/downloads.
- **Recordable global shortcuts** with conflict detection and reset to defaults.

![SnapShelf settings](images/settings.png)

## Download

Grab the latest signed-agnostic installers from
[**GitHub Releases**](https://github.com/viethungchu/SnapShelf/releases/latest).

| Platform | Artifact | Notes |
| --- | --- | --- |
| Linux x64 | `SnapShelf-<version>-x86_64.AppImage` | Portable, no install needed |
| Linux x64 | `SnapShelf-<version>-amd64.deb` | Debian / Ubuntu package |
| Windows x64 | `SnapShelf-Setup-<version>.exe` | Per-user installer, optional install folder |
| Windows x64 | `SnapShelf-<version>-portable.exe` | Single-file portable build |

> **Windows SmartScreen warning:** SnapShelf's Windows builds are not
> code-signed yet, so SmartScreen may show "Von Microsoft Defender SmartScreen
> wurde der Start einer unbekannten App verhindert…". To install:
>
> 1. Download only from the official [GitHub Releases](https://github.com/viethungchu/SnapShelf/releases/latest) page.
> 2. On the SmartScreen dialog, click **Weitere Informationen**.
> 3. Click **Trotzdem ausführen**.

New to SnapShelf? Start with [Getting Started](Getting-Started).

## Learn more

- [Getting Started](Getting-Started) — install, capture your first screenshot, where files live
- [Features](Features) — a closer look at capture, editing, the workspace and settings
- [Shortcuts](Shortcuts) — global, overlay, editor and workspace key bindings
- [FAQ](FAQ) — common questions and troubleshooting
- [Development](Development) — architecture, building from source and tests
- [Source code](https://github.com/viethungchu/SnapShelf) — MIT licensed on GitHub

---

*SnapShelf is an independent project and is not affiliated with Screenpresso.*
