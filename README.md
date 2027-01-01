<p align="center"><img src="extension/icons/icon512.png" width="128" alt="kbj-dl icon"></p>

<h1 align="center">kbj-dl</h1>

<p align="center"><b>一键下载 sexkbj.com / sexbjcam.com 的视频：点一下，进队列，坐等 MP4 落盘。</b><br>
One-click VOD downloader for sexkbj.com &amp; sexbjcam.com — click, queue, done.</p>

<p align="center">
  <img alt="Platform: Chrome or Edge" src="https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-4285F4?logo=googlechrome&logoColor=white">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-34A853">
  <img alt="Zero dependency" src="https://img.shields.io/badge/dependencies-zero-brightgreen">
  <img alt="Node 18 plus" src="https://img.shields.io/badge/Node-18%2B-339933?logo=node.js&logoColor=white">
  <img alt="License: personal use" src="https://img.shields.io/badge/license-personal%20use-lightgrey">
</p>

<p align="center"><a href="README.md">简体中文</a> | <a href="README.en.md">English</a></p>

---

## 🚀 Quick Start（快速开始）

1. **下载**：点这里下载扩展包 [**kbj-dl-extension.zip**](https://github.com/Nanyangvibecoding/kbj-dl/raw/refs/heads/main/kbj-dl-extension.zip)（或在本仓库根目录点 `kbj-dl-extension.zip` → Download）。
2. **解压**：解压到一个固定文件夹（装好后别删、别改名，浏览器要一直读它）。
3. **加载**：Chrome 打开 `chrome://extensions`（Edge 是 `edge://extensions`），打开右上角「开发者模式」，点「加载已解压的扩展程序」，选刚解压的文件夹。
4. **使用**：打开 sexkbj.com / sexbjcam.com 的视频页，点页面里的「⬇ 下载」；或在模特主页勾选多个视频批量下载。
5. **文件在哪**：浏览器默认下载目录下的 `kbj-dl/` 子文件夹，MP4 格式，文件名是视频标题。

> 不想装扩展？也有零依赖的 Node 命令行版，见下方 [CLI](#cli命令行版)。

---

下载 sexkbj.com / sexbjcam.com 的视频（VOD），两种用法：

- **浏览器扩展（推荐）**：视频页一键下载、模特主页批量勾选 + 下载队列，不用开终端。
- **CLI**：`node index.js <链接>`，零依赖（Node ≥ 18），可选 ffmpeg 转 MP4。

## 浏览器扩展（推荐）

### 安装

1. 下载本仓库根目录的 `kbj-dl-extension.zip` 并解压（或直接用仓库里的 `extension/` 文件夹）。
2. Chrome 打开 `chrome://extensions`（Edge 是 `edge://extensions`）。
3. 打开右上角「开发者模式」。
4. 点「加载已解压的扩展程序」，选择解压后的文件夹。
5. 工具栏会出现 kbj-dl 图标，装好了。

### 用法

- **单个视频**：打开视频页，播放器下方会出现「⬇ 下载」按钮，点一下加入队列。
- **批量下载**：打开模特主页（或分类/搜索页），每个视频卡片左上角有勾选框：
  - 「全选本页」→「⬇ 下载选中」：下载勾选的视频；
  - 「下载全部页」：自动翻完该模特的全部页面，把所有视频加入队列。
  - 分类页、搜索页同样可用。
- **下载队列**：右下角面板和扩展图标弹窗都会显示队列进度（第几个/共几个、当前文件名、分片进度、已下载大小）。逐个下载，失败会标红并给出「重试」按钮，不会卡住后面的。
- **文件位置**：浏览器默认下载目录下的 `kbj-dl/` 子文件夹，MP4 格式，文件名是视频标题。

### 说明

- 扩展只在 sexkbj.com / sexbjcam.com 注入按钮；下载时需要访问 embed 域名和视频 CDN，所以声明了 `<all_urls>` 主机权限（CDN 域名会轮换，没法写死）。代码全在本地，不上传任何数据。
- 下载在浏览器后台完成，关掉视频页不影响；但关掉整个浏览器会中断。
- 大文件流式写入浏览器内部存储再保存，不占内存。

### 常见问题

- **点了下载没反应？** 先确认扩展已启用、当前页是视频页；刷新页面再试。队列面板在页面右下角，也可以点工具栏图标看进度。
- **某个视频失败了？** 队列里会标红，点「重试」即可，不影响后面的下载。
- **下载到一半关了浏览器？** 会中断，重新打开后把该视频重新加入队列即可。
- **文件找不到？** 在浏览器默认下载目录的 `kbj-dl/` 子文件夹里，MP4 格式。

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

选项：`-o/--out` 输出目录，`-c/--concurrency` 并发分片数（默认 8），`--keep-ts` 不转 MP4，`-h` 帮助。

注意：sexbjcam.com 有 Cloudflare 挑战，机房/数据中心 IP 直连 CLI 可能被拦；在自己电脑的网络下一般没问题。扩展版跑在你已通过验证的浏览器里，不受影响，所以优先用扩展。

---

## 工作原理

1. 抓取视频页，提取 `.responsive-player iframe` 的 embed URL。
2. 抓取 embed 页（VidHide 风格的托管页），还原 Dean Edwards packer 混淆，取出带签名的 `master.m3u8` URL。
3. 选最高码率的 variant，解析 media playlist（有 AES-128 加密分片时会自动解密）。
4. 并发下载分片并按序拼接。
   - 扩展版：用 [mux.js](https://github.com/videojs/mux.js)（Apache-2.0，打包在 `extension/mux.min.js`）把 TS 转封装成 MP4，流式写入 OPFS，再通过 `chrome.downloads` 保存。
   - CLI 版：拼接为 `.ts`，有 ffmpeg 时用 `ffmpeg -c copy` 转封装。

## 项目结构

```
index.js            CLI 入口（零依赖）
lib/core.js         共享解析逻辑（页面/embed/m3u8/playlist）
extension/          Chrome/Edge MV3 扩展
  manifest.json
  content.js/css    按钮、批量勾选框、队列面板
  background.js     下载队列管理器
  offscreen.js      分片下载 + 转封装引擎
  core.js           lib/core.js 的副本（扩展必须自包含）
  mux.min.js        mux.js 7.0.3（Apache-2.0）
  popup.html/js     队列弹窗
  icons/            扩展图标
```

## 致谢

- 原项目：[kpg-anon/kbj-dl](https://github.com/kpg-anon/kbj-dl)，作者 kpganon。
- [mux.js](https://github.com/videojs/mux.js)（Apache-2.0），用于扩展内的 TS→MP4 转封装。
- 本改造版由 son（[Nanyangvibecoding](https://github.com/Nanyangvibecoding)）制作。

仅供个人存档使用。请尊重站点的服务条款与创作者的权利。
