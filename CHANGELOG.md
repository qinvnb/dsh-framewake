# Changelog

## 0.4.7

- Fix HTTP 503 errors on DSH 0.4.0-rc.1 when loading startup videos, managing the video library, or changing playback and window settings. All seven routes now use the authenticated peer supplied by DSH and retain legacy authentication and origin checks.
- Load only the selected clip during startup, reuse the media index for range requests, and return incremental library changes when the client has the current revision.

## 0.4.6

- Remove native browser `<video controls>` (progress bar, play button, and initial seek buffering spinner) from library preview cards; cards now display clean chromeless covers with muted hover playback and click-to-preview.

## 0.4.5

- Remove the bottom-right sound toggle and skip buttons from the startup/preview video overlay, keeping only the unobtrusive bottom-left `Esc 跳过` hint (which also skips on click).

## 0.4.4

- Remove the large preview at the top of settings and show playable video cards in the library instead.
- Preview any library clip with the shared startup player without changing the selected launch video.

## 0.4.3

- Rename the plugin display name, settings navigation, page heading, icon title and playback label to 启动设置 (Startup Settings).
- Keep the package identity, storage paths and existing preferences unchanged.

## 0.4.2

- Add Windows startup window dimensions with native presets, custom width/height and Apply now.
- Use a bundled .NET/Win32 helper with included C# source; no PowerShell execution-policy changes.
- Find the actual Desktop ancestor even when the plugin host runs using the Electron executable.
- Support the initially hidden Desktop window and monitor DPI before it becomes visible.
- Preserve video and window preferences; clamp oversized dimensions to the monitor work area.

## 0.3.0

- Import multiple videos into a persistent library; choose the startup clip independently of importing.
- Migrate the previously selected single video into the library without copying or deleting the original.
- Add full-video playback and 1–300 second playback duration; shorter clips loop for the specified duration, excluding buffering.
- Use DSH's native Menu for duration and fitting controls.
- Generate the client player from the same implementation used by Host boot injections. Preview and startup now share fitting, sound, timing, controls and exit behavior.

## 0.2.1

- Play from DSH's structured Host boot injections instead of waiting for the React plugin module.
- Keep a single player across early boot and client loading; do not restart the video when the client mounts.
- Default to cover fitting, and update the current installation to fill the window.
- Keep early-boot skip, error, autoplay and timeout exits independent of React.
- The desktop shell's earliest native loading stage still precedes Host injections; it is not replaced.

## 0.2.0

- Name the plugin 映启 · Framewake (`dsh-framewake`).
- Add a dedicated settings section and a matching custom navigation icon.
- Add a standalone plugin icon and branded settings page with playback status.
- Retain file selection, drag and drop, automatic saving and full-window preview.
- Add Chinese and English documentation and the MIT license.

## 0.1.0

- Initial personal prototype, previously named `dsh-qinv-startup`.
