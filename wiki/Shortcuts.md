# Shortcuts

All global shortcuts can be changed in **Settings → Shortcuts**. If a key
combination is already taken by another action or unavailable on your system,
SnapShelf shows an inline warning and asks you to pick another combination.

## Global shortcuts

These work even when SnapShelf is hidden in the tray.

| Action | Default (Windows / Linux) |
| --- | --- |
| Capture region | `Ctrl+Shift+1` |
| Capture full screen | `Ctrl+Shift+2` |
| Capture window | `Ctrl+Shift+3` |
| Scrolling capture | `Ctrl+Shift+4` |
| Delayed capture | `Ctrl+Shift+5` |
| Capture previous region | `Ctrl+Shift+6` |
| Open SnapShelf | `Ctrl+Shift+0` |

## Overlay

| Key / action | Result |
| --- | --- |
| Drag | Select a region; releasing captures immediately |
| `Enter` | Capture the entire display (when nothing is selected) |
| `Esc` | Cancel the current drag, or close the overlay |

## Editor

| Key | Tool / action |
| --- | --- |
| `V` | Select / move |
| `C` | Crop (and show rotate left/right buttons) |
| `R` | Rectangle |
| `O` | Ellipse |
| `A` | Arrow |
| `L` | Line |
| `P` | Pen |
| `H` | Highlighter |
| `T` | Text |
| `N` | Step badge |
| `B` | Blur |
| `D` | Redact |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` or `Ctrl+Y` | Redo |
| `Ctrl+S` | Save |
| `Ctrl+=` / `Ctrl++` | Zoom in |
| `Ctrl+-` | Zoom out |
| `Ctrl+0` | Fit to screen |
| `Ctrl+1` | 100% view |
| Arrow keys | Nudge selected layer by 1 px |
| `Shift` + arrow keys | Nudge selected layer by 10 px |
| `Delete` / `Backspace` | Delete selected layer |
| `Enter` (crop tool) | Apply crop |
| `Esc` | Cancel crop / deselect / return to Select |
| `Enter` (text tool) | Commit text |
| `Shift+Enter` (text tool) | Insert a line break |
| `Esc` (text tool) | Cancel text editing |

> Undo clears the current selection. Click a layer again before nudging or
> styling it further.

## Workspace

| Key | Action |
| --- | --- |
| `Ctrl+V` | Paste a clipboard image (when no text field is focused) |

## Platform notes

- On Linux, `Ctrl` is used in the shortcut labels above. Global shortcuts are
  registered through Electron and work best in an **X11** session. On stock
  **Wayland** sessions, desktop security may block applications from grabbing
  arbitrary global hotkeys — use the tray menu or an X11 session if a shortcut
  fails to register.
- On Windows, display scaling is respected: captures are saved in physical
  pixels.
- Linux tray icons require a StatusNotifier/AppIndicator-capable panel. Without
  one, SnapShelf still runs and closing the window quits normally.
