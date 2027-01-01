# kbj-dl — son's edition

Downloads VODs from **sexkbj.com** & **sexbjcam.com**.

Two ways to use it:

1. **Browser extension (recommended)** — one-click download button on video
   pages, checkbox batch download on model pages. No terminal, no Node.
2. **CLI** — zero dependencies (Node ≥ 18 only), no puppeteer, no yt-dlp.

> Forked from [kpg-anon/kbj-dl](https://github.com/kpg-anon/kbj-dl) and
> rewritten. The original launched a headless browser (puppeteer + stealth)
> to sniff the `.m3u8` request and shelled out to yt-dlp; this edition talks
> to the embed host directly, unpacks its packed player script, downloads
> the HLS segments itself and transmuxes them to MP4.

---

## 浏览器扩展（一键下载，推荐）

### 安装（Chrome / Edge 通用）

1. 下载本仓库的 `kbj-dl-extension.zip` 并解压（或直接用仓库里的 `extension/` 文件夹）。
2. 打开 `chrome://extensions`（Edge 是 `edge://extensions`）。
3. 打开右上角「开发者模式」。
4. 点「加载已解压的扩展程序」，选择解压出来的 `extension` 文件夹。
5. 完成。以后更新代码后，在扩展页点一下刷新图标即可。

### 用法

- **单条下载**：打开任意视频页，播放器下方会出现粉色「⬇ 一键下载这个视频」按钮，点一下就行。
- **按模特批量下载**：打开模特主页（例如 `https://sexkbj.com/actor/imissy0u/`），
  每个视频卡片左上角有勾选框，顶部有批量工具条：
  - 「全选本页」→「⬇ 下载选中」：下载勾选的视频；
  - 「下载全部页」：自动翻完该模特的全部页面，把所有视频加入队列。
  - 分类页、搜索页同样可用。
- **下载队列**：右下角面板和扩展图标弹窗都会显示队列进度
  （第几个/共几个、当前文件名、分片进度、已下载大小）。
  逐个下载，失败会标红并给出「重试」按钮，不会卡住后面的。
- **文件位置**：浏览器默认下载目录下的 `kbj-dl/` 子文件夹，MP4 格式，
  文件名是视频标题。

### 说明

- 扩展只在 sexkbj.com / sexbjcam.com 注入按钮；下载时需要访问 embed
  域名和视频 CDN，所以声明了 `<all_urls>` 主机权限（CDN 域名会轮换，
  没法写死）。代码全在本地，不上传任何数据。
- 下载在浏览器后台完成，关掉视频页不影响；但关掉整个浏览器会中断。
- 大文件流式写入浏览器内部存储再保存，不占内存。

---

## CLI（命令行版）

要求：Node ≥ 18；可选 ffmpeg（有则自动把 TS 转封装成 MP4，没有则保留 .ts）。

```bash
# 直接用（零依赖，不用 npm install）
node index.js "https://sexbjcam.com/2024/12/30/kbj24123046_imissy0u_20241105/"

# 指定输出目录、多个链接
node index.js -o ~/Movies 链接1 链接2

# 从文件批量读链接（一行一个）
node index.js -a links.txt

# 全局安装后用 kbj-dl 命令
npm install -g .
kbj-dl -o ~/Movies 链接
```

选项：`-o/--out` 输出目录，`-c/--concurrency` 并发分片数（默认 8），
`--keep-ts` 不转 MP4，`-h` 帮助。

注意：sexbjcam.com 有 Cloudflare 挑战，机房/数据中心 IP 直连 CLI 可能被拦；
在自己电脑的网络下一般没问题。扩展版跑在你已通过验证的浏览器里，不受影响，
所以优先用扩展。

---

## How it works

1. Fetch the video page, extract the `.responsive-player iframe` embed URL.
2. Fetch the embed page (VidHide-style host), undo the Dean Edwards packer
   obfuscation, pull out the signed `master.m3u8` URL.
3. Pick the highest-bandwidth variant, parse the media playlist
   (AES-128 encrypted segments are decrypted when present).
4. Download segments concurrently, in order.
   - Extension: transmux TS → MP4 with [mux.js](https://github.com/videojs/mux.js)
     (Apache-2.0, bundled in `extension/mux.min.js`), stream to OPFS,
     save via `chrome.downloads`.
   - CLI: concatenate to `.ts`, remux with `ffmpeg -c copy` when available.

## Project layout

```
index.js            CLI entry (zero dependencies)
lib/core.js         shared parsing logic (page/embed/m3u8/playlists)
extension/          Chrome/Edge MV3 extension
  manifest.json
  content.js/css    buttons, batch checkboxes, queue panel
  background.js     download queue manager
  offscreen.js      segment download + transmux engine
  core.js           copy of lib/core.js (extension must be self-contained)
  mux.min.js        mux.js 7.0.3 (Apache-2.0)
  popup.html/js     queue popup
```

## Credits

- Original project: [kpg-anon/kbj-dl](https://github.com/kpg-anon/kbj-dl) by kpganon.
- [mux.js](https://github.com/videojs/mux.js) (Apache-2.0) for TS→MP4 transmuxing in the extension.
- This edition by son ([Nanyangvibecoding](https://github.com/Nanyangvibecoding)).

For personal archiving use. Respect the sites' terms and creators' rights.
