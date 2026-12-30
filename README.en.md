# Startup Settings · 启动设置

<img src="icon.svg" alt="Startup Settings icon" width="80" />

[中文](./README.md) | English

[![npm version](https://img.shields.io/npm/v/dsh-framewake)](https://www.npmjs.com/package/dsh-framewake)

Configure startup videos, playback duration and Windows window dimensions for DeepSeek Harness. Includes a dedicated settings page and a custom frame-and-play icon.

[Install](#installation) · [Updates and migration](#updates-and-migration) · [Offline installation](#offline-installation) · [Usage](#usage)

## Features

- Import multiple local videos or drag them into a persistent library, then choose the launch video.
- Preview videos directly in library cards, or preview any clip with the startup player without changing the selected launch video.
- Playback validation, automatic saving, and DSH-native dropdown menus.
- Optional Windows startup window size: presets, custom width/height, apply now, and monitor work-area clamping.
- Play the full video or set 1–300 seconds; short clips loop and buffering pauses the timer.
- Startup and full-window preview share the same player, fitting, sound, duration and fade-out behavior.
- Controls for launch playback, sound and contain / cover fitting.
- Fade out when playback ends; skip with the button or Escape.
- Release the interface on loading or playback failure.
- No runtime dependencies, media downloads or access to account/model settings.

## Installation

Requires **Node.js 24 or later**.

### Install from npm (recommended)

In DSH, open **Plugins → Add plugin**, enter [`dsh-framewake`](https://www.npmjs.com/package/dsh-framewake), then install and enable the plugin. Quit DSH completely and reopen it, then import videos in **Settings → 启动设置**. Window sizing is available only in the Windows desktop app.

If you prefer the command line, choose the command for your environment.

**Desktop**

Launch the app once to initialize its profile. Use the `dsh` command bundled with Desktop. You can install or repair it from **Manage dsh Command…** in the app menu. Quit the app completely before running the command, then reopen it.

```sh
dsh plugin --profile desktop add dsh-framewake
```

**Web**

```sh
dsh plugin --profile web add dsh-framewake
```

### Updates and migration

Run the `@latest` command for the profile where you installed the plugin. This updates it to the latest npm release. If you installed a local `.tgz`, the same command switches the plugin to npm without an uninstall. Keep the old file until you verify the new version in DSH’s plugin list.

**Desktop** (quit the app first)

```sh
dsh plugin --profile desktop add dsh-framewake@latest
```

**Web**

```sh
dsh plugin --profile web add dsh-framewake@latest
```

### Offline installation

Download `dsh-framewake-<version>.tgz` from **Assets** on the [latest GitHub release](https://github.com/qinvnb/dsh-framewake/releases/latest). Save it in a permanent location on the target machine. Enter its absolute path in **Plugins → Add plugin** and keep the file in place after installation. Quit DSH completely and reopen it.

For Web, you can also use the CLI. Replace the example path with the absolute path to the downloaded file.

```sh
dsh plugin --profile web add "/absolute/path/to/dsh-framewake-<version>.tgz"
```

### Install from source

To build from source on Windows, run `npm pack` in the repository root. This compiles the window helper and creates a `.tgz` file. Install it using the offline steps above.

## Usage

Open **Settings → 启动设置**, import videos, select one from the library, set the duration, then preview it. Changes save automatically. Later imports preserve the current selection.
Supports MP4 / WebM up to 256 MB and 5 minutes; H.264 MP4 is recommended.

The intro starts from DSH's structured Host boot injections, before the React plugin client loads. It plays only once per launch.
Cover fitting is the default; contain fitting remains available in settings. Electron's earliest native loading stage still precedes Host injections and is not replaced.
Browser autoplay restrictions may mute sound until the user interacts.
Both startup and full-screen preview release the interface if playback does not start within 10 seconds or stays paused or buffering for 12 seconds. Repeated buffering events cannot extend the wait. Playback must resume before a new buffering interval can begin.

### Windows window size

Enable the window-size setting, choose a preset or save custom dimensions, then restart or use Apply now. It is disabled by default. Dimensions follow Windows display scaling (width 520–7680, height 600–4320), restore a maximized window, and center it within the current monitor work area. Display resolution is unchanged.

The bundled .NET/Win32 helper only targets the DSH Desktop ancestor of this plugin host. It changes no application files or system script policy and installs no service. Its C# source is included; `npm run build:window` compiles it with the Windows .NET Framework compiler. Non-Windows, missing desktop ancestors, or blocked helpers leave video playback available. Resizing happens after the host plugin loads; the earliest native loading window may still use the default size. A standalone browser preview cannot resize DSH.

## Data

Settings and imported copies stay under `$DSH_HOME/storages/dsh-framewake/` (default DSH home: `~/.dsh`).
Original files are not changed or uploaded. Clearing the selection, removing a library entry or uninstalling does not delete video files.

## Verification

Loading, HTTP import, settings persistence and video range requests were checked with Windows x64 and official DSH Desktop `0.2.2-rc.3`.
File selection, drop handling and playback cleanup have behavior tests. Real file selection, automatic saving, preview and Escape were checked in a standalone browser. Actual DSH native-window interactions and other platforms have not been fully verified.

Run `npm run build` after editing `src/client.js` or the shared player in `boot.js`, then `npm test`. Packing also builds the generated client. DSH code and test videos are not included in the package.

## License

[MIT](LICENSE). Supply your own appropriately licensed video; no demo media is included.
