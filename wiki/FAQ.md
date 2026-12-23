# FAQ

## Is SnapShelf free?

Yes. SnapShelf is open source under the MIT license. You can use it personally
or commercially, inspect the code and contribute on
[GitHub](https://github.com/viethungchu/SnapShelf).

## Does SnapShelf send my screenshots anywhere?

No. Capture, editing, thumbnail generation and storage all happen locally in the
app. SnapShelf has no accounts, telemetry or network uploads. The only network
request is the optional update check against GitHub Releases, which sends no
capture data and can be disabled in **Settings → Updates**.

## Why does Windows SmartScreen or my Linux desktop warn about the download?

The Windows builds are not code-signed yet, so Microsoft Defender SmartScreen
shows a warning for an unknown publisher. The message
"Von Microsoft Defender SmartScreen wurde der Start einer unbekannten App
verhindert" is not a virus detection — it appears for any new unsigned app that
does not yet have download reputation.

To install safely:

1. Download only from the official
   [GitHub Releases](https://github.com/viethungchu/SnapShelf/releases/latest)
   page.
2. On the SmartScreen dialog, click **Weitere Informationen**.
3. Click **Trotzdem ausführen**.

On Linux, mark the AppImage executable (`chmod +x`) and allow it to run if your
desktop asks.

Code signing removes this warning for future releases once a trusted certificate
or signing service is configured; see `docs/CODE_SIGNING.md` in the repository.

## Where are my screenshots saved?

By default in `~/Pictures/SnapShelf` (Linux) or
`%USERPROFILE%\Pictures\SnapShelf` (Windows). Thumbnails live in a `.thumbs`
subfolder. Change the location in **Settings → Library → Change…**; existing
captures and thumbnails are moved automatically.

## How do I update to a new version?

Download the latest installer or AppImage from
[Releases](https://github.com/viethungchu/SnapShelf/releases/latest) and install
it over the old version (Linux `.deb`: `sudo apt install ./SnapShelf-<version>-amd64.deb`).
Your library and settings in `Pictures/SnapShelf` and `state.json` are kept.

SnapShelf checks GitHub Releases at startup by default and shows an update
banner in the window when a newer version exists. You can also open
**Settings → Updates → Check for updates**. Turn off **Check for updates
automatically** for fully offline use.

The update banner's button is platform-aware:

- **Windows installed build:** **Update now** downloads the new Setup `.exe`,
  quits SnapShelf and opens the installer. Click through the installer to
  finish; your captures and settings are kept.
- **Linux AppImage:** **Update now** downloads the new AppImage, replaces the
  current file and restarts SnapShelf automatically.
- **Linux `.deb`:** **Download update** saves the new `.deb` to Downloads and
  opens the folder; open the file with your software installer.
- **Windows portable `.exe`:** **Download update** saves the new portable exe to
  Downloads and opens the folder. Quit SnapShelf, then replace the old exe.
- Development or unsupported builds open the GitHub Releases page instead.

## Which image formats are supported?

Captures are saved as **PNG** or **JPEG** (quality 1–100), chosen in Settings.
Imports accept PNG and JPEG files. Clipboard images are pasted as PNG.

## Can I paste an image from the clipboard?

Yes. Use the **Paste** button in the workspace, or press `Ctrl+V` when no text
field is focused. If **Copy captures to clipboard** is enabled in Settings, new
captures are placed on the clipboard automatically. **Copy & close** in the
editor and **Copy image** on a workspace card also copy PNG data.

## Global shortcuts do not work on Wayland

Electron registers global shortcuts through the operating system. Many Wayland
compositors do not allow applications to grab arbitrary global hotkeys. Use the
tray menu, the SnapShelf window, or log into an **X11** session if you rely on
global shortcuts. Shortcut registration problems are shown in **Settings →
Shortcuts**.

## There is no tray icon on Linux

SnapShelf uses the system tray / StatusNotifier protocol. Some minimal desktop
environments or panels do not provide a tray host. The app still works; closing
the last window then exits SnapShelf as usual.

## Scrolling capture says "No new content detected"

SnapShelf compares each new frame with the previously stitched image. That
message means the visible page area did not change between captures, so the
frame was rejected to avoid duplicates. Scroll or resize the target content
before clicking **Capture next frame** again.

## Scrolling capture produced a seam or skipped content

The stitcher detects overlap between consecutive frames. For the best result:

- Keep the scrolling capture region fixed on the page content.
- Scroll by less than the region height each time (so some content overlaps).
- Avoid pages with sticky headers or animations inside the capture area.

Frames with no detectable overlap are appended below the previous image instead
of failing.

## A shortcut says it conflicts or is unavailable

Another SnapShelf action already uses that combination, or the desktop reserved
it. Pick a different combination in **Settings → Shortcuts**, or click **Reset to
defaults** to restore the original shortcuts.

## Where is the state file?

In the Electron `userData` folder: `~/.config/SnapShelf` on Linux and
`%APPDATA%\SnapShelf` on Windows. `state.json` holds settings, the capture index
and the last region. Deleting it resets settings and the shelf index (captured
image files are not deleted).

## Is macOS supported?

The shipped installers and automated tests target **Windows and Linux**. The
code is built with cross-platform Electron and React, but macOS is not packaged
or tested.

## How do I report a bug or request a feature?

Open an issue on the
[issue tracker](https://github.com/viethungchu/SnapShelf/issues) with your OS,
SnapShelf version (shown at the bottom of the sidebar) and steps to reproduce.

## Where can I find release notes?

Every release on the
[Releases page](https://github.com/viethungchu/SnapShelf/releases) includes
auto-generated notes listing the commits and changes in that version.
