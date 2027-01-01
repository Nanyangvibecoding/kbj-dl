<p align="center"><img src="extension/icons/icon512.png" width="128" alt="kbj-dl icon"></p>

<h1 align="center">kbj-dl</h1>

<p align="center"><b>One-click VOD downloader for sexkbj.com &amp; sexbjcam.com — click, queue, done.</b><br>
一键下载 sexkbj.com / sexbjcam.com 的视频：点一下，进队列，坐等 MP4 落盘。</p>

<p align="center">
  <img alt="Platform: Chrome or Edge" src="https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-34A853">
  <img alt="Zero dependency" src="https://img.shields.io/badge/dependencies-zero-brightgreen">
  <img alt="Node 18 plus" src="https://img.shields.io/badge/Node-18%2B-339933?logo=node.js&logoColor=white">
  <img alt="License: personal use" src="https://img.shields.io/badge/license-personal%20use-lightgrey">
</p>

<p align="center"><a href="README.md">简体中文</a> | <a href="README.en.md">English</a></p>

---

## 🚀 Quick Start

1. **Download** the extension package: [**kbj-dl-extension.zip**](https://github.com/Nanyangvibecoding/kbj-dl/raw/refs/heads/main/kbj-dl-extension.zip) (or click `kbj-dl-extension.zip` in this repo → Download).
2. **Unzip** it to a permanent folder (don't delete or rename it afterwards — the browser reads it from there).
3. **Load it**: open `chrome://extensions` (Edge: `edge://extensions`), enable **Developer mode** (top right), click **Load unpacked**, and select the unzipped folder.
4. **Use it**: open a video page on sexkbj.com / sexbjcam.com and click the in-page **⬇ Download** button, or batch-select videos on a model page.
5. **Where files go**: a `kbj-dl/` subfolder in your browser's default download directory, as MP4 named after the video title.

> Prefer the terminal? There's also a zero-dependency Node CLI — see [CLI](#cli) below.

---

Downloads VODs from sexkbj.com & sexbjcam.com. Two ways to use it:

- **Browser extension (recommended)** — one-click download on video pages, batch selection + download queue on model pages. No terminal needed.
- **CLI** — `node index.js <url>`, zero dependencies (Node ≥ 18), optional ffmpeg remux to MP4.

## Browser extension (recommended)

### Install

1. Download `kbj-dl-extension.zip` from this repo and unzip it (or use the `extension/` folder directly).
2. Open `chrome://extensions` (Edge: `edge://extensions`).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.
5. The kbj-dl icon appears in your toolbar. Done.

### Usage

- **Single video**: open a video page — a **⬇ Download** button appears under the player. Click it to queue the download.
- **Batch download**: open a model page (or a category/search page). Every video card gets a checkbox:
  - **Select all on page** → **⬇ Download selected** queues the checked videos;
  - **Download all pages** walks through every page of that model and queues everything.
  - Works on category and search pages too.
- **Download queue**: the panel in the bottom-right corner and the toolbar popup show queue progress (item x of y, current file, segment progress, bytes downloaded). Downloads run one at a time; failures are marked red with a **Retry** button and never block the rest of the queue.
- **Output**: MP4 files named after the video title, saved to a `kbj-dl/` subfolder in your browser's default download directory.

### Notes

- The extension only injects buttons on sexkbj.com / sexbjcam.com. Downloading needs access to the embed host and video CDNs, hence the `<all_urls>` host permission (CDN domains rotate and can't be hard-coded). Everything runs locally; nothing is uploaded anywhere.
- Downloads run in the browser background — closing the video tab is fine, closing the whole browser interrupts them.
- Large files are streamed to internal browser storage before saving, so memory use stays low.

### FAQ

- **Clicked download and nothing happened?** Make sure the extension is enabled and you're on a video page; refresh and try again. The queue panel is in the bottom-right corner, or click the toolbar icon to see progress.
- **A video failed?** It turns red in the queue — click **Retry**. The rest of the queue is unaffected.
- **Closed the browser mid-download?** The download is interrupted; just queue that video again.
- **Can't find the file?** Look in the `kbj-dl/` subfolder of your browser's default download directory (MP4).

---

## CLI

Requirements: Node ≥ 18; optional ffmpeg (remuxes TS to MP4 automatically; without it you get a .ts file).

```bash
# run directly (zero dependencies, no npm install needed)
node index.js "https://sexbjcam.com/2024/12/30/kbj24123046_imissy0u_20241105/"
# output directory, multiple URLs
node index.js -o ~/Movies <url1> <url2>
# batch from a file (one URL per line)
node index.js -a links.txt
# or install globally for the kbj-dl command
npm install -g .
kbj-dl -o ~/Movies <url>
```

Options: `-o/--out` output directory, `-c/--concurrency` parallel segments (default 8), `--keep-ts` skip MP4 remux, `-h` help.

Note: sexbjcam.com sits behind a Cloudflare challenge, so the CLI may be blocked from datacenter IPs. From a normal home connection it's usually fine. The extension runs inside your already-verified browser and is unaffected — prefer the extension.

---

## How it works

1. Fetch the video page and extract the `.responsive-player iframe` embed URL.
2. Fetch the embed page (VidHide-style host), unpack the Dean Edwards packer obfuscation, and extract the signed `master.m3u8` URL.
3. Pick the highest-bitrate variant and parse the media playlist (AES-128 encrypted segments are decrypted automatically).
4. Download segments concurrently and concatenate them in order.
   - Extension: transmuxes TS → MP4 with [mux.js](https://github.com/videojs/mux.js) (Apache-2.0, bundled as `extension/mux.min.js`), streams to OPFS, then saves via `chrome.downloads`.
   - CLI: concatenates to `.ts`, then remuxes with `ffmpeg -c copy` if available.

## Project layout

```
index.js            CLI entry (zero dependencies)
lib/core.js         shared resolver logic (page/embed/m3u8/playlist)
extension/          Chrome/Edge MV3 extension
  manifest.json
  content.js/css    buttons, batch checkboxes, queue panel
  background.js     download queue manager
  offscreen.js      segment download + transmux engine
  core.js           copy of lib/core.js (extensions must be self-contained)
  mux.min.js        mux.js 7.0.3 (Apache-2.0)
  popup.html/js     queue popup
  icons/            extension icons
```

## Credits

- Original project: [kpg-anon/kbj-dl](https://github.com/kpg-anon/kbj-dl) by kpganon.
- [mux.js](https://github.com/videojs/mux.js) (Apache-2.0) for in-extension TS → MP4 transmuxing.
- This edition by son ([Nanyangvibecoding](https://github.com/Nanyangvibecoding)).

For personal archival use only. Please respect the sites' terms of service and creators' rights.
