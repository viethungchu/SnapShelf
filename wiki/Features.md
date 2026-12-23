# Features

SnapShelf covers the whole screenshot loop: capture, annotate, organise and
share. Here is what each part does.

## Capture

All capture modes work from the sidebar, the **Quick capture** tiles, the tray
menu and configurable global shortcuts.

### Region

- A frozen snapshot of the display opens in a full-screen overlay.
- Drag to select; the live badge shows width × height in physical pixels.
- Releasing the mouse captures immediately.
- `Enter` with no selection captures the whole display; `Esc` cancels.

### Full screen

Captures the display under the cursor immediately (no overlay). Output follows
the PNG/JPEG format and clipboard settings.

### Window

Opens a dark picker listing open windows with thumbnails and titles. Click a
window to capture it; the picker closes automatically.

### Delayed

Pick a region on the frozen overlay, then use the countdown (3 s, 5 s or 10 s,
configurable in Settings) to open menus, hover tooltips or arrange windows
before the capture is taken.

### Previous region

Repeats the last region selection instantly — ideal for repeated screenshots of
the same panel. The last region is remembered across restarts.

### Scrolling

1. Choose the scrolling mode and drag the region you want to capture.
2. A small controller window appears and takes the first frame.
3. Scroll the page behind it and click **Capture next frame**.
4. SnapShelf detects the vertical overlap between frames and stitches only the
   new content. Unchanged viewports are reported as duplicates ("No new content
   detected") and frames with no overlap are appended.
5. Click **Finish** to open the tall result in the editor.

Frames are stitched in the main process with a configurable maximum height so a
runaway selection cannot produce an unbounded image.

![Scrolling capture controller](images/scrolling.png)

## Annotation editor

The editor keeps every mark as an editable layer until you save.

| Tool | What it is for |
| --- | --- |
| **Select** | Move, resize and nudge existing layers |
| **Crop** | Crop the image, or rotate 90° left/right |
| **Rectangle / Ellipse** | Outline callouts |
| **Arrow / Line** | Point at things with straight strokes |
| **Pen** | Freehand strokes |
| **Highlighter** | Translucent marker strokes |
| **Text** | Inline text notes; `Shift+Enter` for a new line |
| **Step** | Auto-numbered badges (`1`, `2`, `3`, …) |
| **Blur** | Pixelate sensitive areas |
| **Redact** | Solid opaque blocks over private information |

Other editor features:

- **Inspector sidebar:** colours, stroke width, opacity, font size, blur
  strength, a layer list with click-to-select and delete, and image metadata.
- **History:** undo/redo for drawing, moving, styling, crop and rotate.
- **View:** zoom in/out, fit to screen, 100% view.
- **Save:** writes the flattened image back to the library and marks the item as
  edited.
- **Copy & close:** saves, copies a PNG to the clipboard and returns to the
  workspace.
- **Non-destructive workflow:** drawing layers stay vector until you save;
  rotate and crop flatten layers into the base image and can be undone.

## Workspace and library

- **Views:** responsive card grid and compact list view.
- **Smart thumbnails:** very tall captures get a portrait thumbnail with
  `contain` scaling so they remain identifiable.
- **Search:** matches names, capture sources and `widthxheight`.
- **Sort:** newest, oldest or name.
- **Favorites:** heart a capture, then filter with **Favorites** in the sidebar.
- **Organise:** rename, save a copy to any path, copy image to clipboard, delete
  (with confirmation; the file and thumbnail are removed).
- **Bring images in:** import PNG/JPEG via the file dialog or drag-and-drop;
  paste from the clipboard via **Paste** or `Ctrl+V`.

## Settings

Every setting saves automatically:

- **Image format:** PNG (lossless) or JPEG with a 1–100 quality slider.
- **Copy captures to clipboard:** automatically put new captures on the
  clipboard.
- **Open the editor after capturing:** turn off to go straight to the workspace.
- **Delayed capture countdown:** 3 s, 5 s or 10 s.
- **Close to tray:** closing the window keeps SnapShelf running.
- **Start SnapShelf automatically:** creates an XDG autostart entry on Linux
  (installed, AppImage or development builds) or a Windows Startup Apps login
  item for installed, portable and development builds. The app starts quietly in
  the tray; if no tray is available it opens its window instead.
- **Captures folder:** change the library location and migrate existing files.
- **Global shortcuts:** click a shortcut field, press a combination, and save.
  Conflicts and unavailable shortcuts are flagged; **Reset to defaults** restores
  the original map.
- **Updates:** checks GitHub Releases at startup (on by default) and shows a
  dismissible update banner. On Windows installed builds, **Update now**
  downloads the Setup installer and opens it after SnapShelf quits; AppImage
  builds replace themselves and restart automatically; `.deb` and portable
  builds download the matching package to Downloads and reveal it.
  **Check for updates** runs a check on demand; automatic checks can be
  disabled for fully offline use.

## System integration

- **Tray icon:** quick capture actions, **Open SnapShelf**, **Quit**.
- **Single instance:** launching SnapShelf again surfaces the hidden window.
- **Global shortcuts:** capture or open the workspace from any application.
- **Autostart:** optional launch at login on Linux and Windows, using the
  platform's native mechanism (XDG autostart / Windows login item).
- **Local-only:** captures never leave your machine. The only network request
  is the optional GitHub Releases update check (no capture data is sent) and it
  can be turned off in Settings.

## Data and privacy

| Data | Location |
| --- | --- |
| Captures & thumbnails | `~/Pictures/SnapShelf` or the folder chosen in Settings |
| Settings, capture index, last region | `state.json` in the app's `userData` folder |
| Logs | `<userData>/logs` |

On Linux `userData` is `~/.config/SnapShelf`; on Windows it is
`%APPDATA%\SnapShelf`. State is written atomically.
