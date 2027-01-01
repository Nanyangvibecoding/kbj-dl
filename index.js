#!/usr/bin/env node
/*
 * kbj-dl (son's edition) — download VODs from sexkbj.com & sexbjcam.com.
 *
 * Zero dependencies: Node >= 18 built-in fetch does the page/embed parsing
 * and segment downloading; ffmpeg (if present) remuxes TS -> MP4.
 * The original kpg-anon/kbj-dl needed puppeteer + yt-dlp; this edition
 * talks to the embed host directly, so no browser is launched at all.
 *
 * Usage:
 *   kbj-dl [options] <video-page-url> [more urls...]
 *   kbj-dl -a links.txt
 * Options:
 *   -o, --out <dir>     output directory (default: current directory)
 *   -c, --concurrency N parallel segment downloads (default: 8)
 *   --keep-ts           keep the .ts file instead of remuxing to .mp4
 *   -h, --help          show this help
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const core = require('./lib/core');

function parseArgs(argv) {
  const opts = { urls: [], out: process.cwd(), concurrency: 8, keepTs: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-o' || a === '--out') opts.out = path.resolve(argv[++i]);
    else if (a === '-c' || a === '--concurrency') opts.concurrency = Math.max(1, +argv[++i] || 8);
    else if (a === '--keep-ts') opts.keepTs = true;
    else if (a === '-a') {
      const file = argv[++i];
      opts.urls.push(...fs.readFileSync(file, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean));
    } else opts.urls.push(a);
  }
  return opts;
}

async function fetchBuffer(url, referer, tries = 3) {
  let lastErr;
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': core.UA, Referer: referer || '' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      lastErr = e;
      await new Promise(res => setTimeout(res, 800 * (t + 1)));
    }
  }
  throw lastErr;
}

async function decryptSegment(buf, seg, keyCache, referer) {
  if (!seg.key) return buf;
  if (!keyCache.has(seg.key.uri)) keyCache.set(seg.key.uri, await fetchBuffer(seg.key.uri, referer));
  const key = keyCache.get(seg.key.uri);
  const crypto = require('crypto');
  let iv;
  if (seg.key.ivHex) iv = Buffer.from(seg.key.ivHex.padStart(32, '0'), 'hex');
  else { iv = Buffer.alloc(16); iv.writeUInt32BE(seg.seq >>> 0, 12); }
  const decipher = crypto.createDecipheriv('aes-128-cbc', key, iv);
  return Buffer.concat([decipher.update(buf), decipher.final()]);
}

async function downloadSegments(segments, referer, tsPath, concurrency, label) {
  const total = segments.length;
  const keyCache = new Map();
  const fd = fs.openSync(tsPath, 'w');
  let next = 0, done = 0, bytes = 0;
  // Write strictly in order: buffer out-of-order completions.
  const pending = new Map();
  let writeIndex = 0;
  async function worker() {
    while (next < total) {
      const i = next++;
      const seg = segments[i];
      let buf = await fetchBuffer(seg.url, referer);
      buf = await decryptSegment(buf, seg, keyCache, referer);
      pending.set(i, buf);
      while (pending.has(writeIndex)) {
        const b = pending.get(writeIndex);
        fs.writeSync(fd, b);
        bytes += b.length;
        pending.delete(writeIndex);
        writeIndex++;
      }
      done++;
      if (done % 10 === 0 || done === total) {
        process.stdout.write(`\r${label}: ${done}/${total} segments (${(bytes / 1048576).toFixed(1)} MB)   `);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
  } finally {
    fs.closeSync(fd);
  }
  process.stdout.write('\n');
  return bytes;
}

function remuxToMp4(tsPath, mp4Path) {
  return new Promise((resolve) => {
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-i', tsPath, '-c', 'copy', '-movflags', '+faststart', mp4Path]);
    ff.on('error', () => resolve(false)); // ffmpeg not installed
    ff.on('close', code => resolve(code === 0 && fs.existsSync(mp4Path)));
  });
}

async function downloadOne(url, opts, index, total) {
  const label = `Download ${index + 1}/${total}`;
  const base = core.fileBaseFromUrl(url);
  console.log(`${label}: ${url}`);
  const { embedUrl, m3u8Url } = await core.resolveVideo(url);
  console.log(`${label}: embed ${embedUrl || '(direct m3u8)'}`);
  const referer = embedUrl || url;
  const { segments, variant } = await core.resolveSegments(m3u8Url, referer);
  if (!segments.length) throw new Error('playlist has no segments');
  const mins = Math.round(segments.reduce((s, x) => s + x.duration, 0) / 60);
  console.log(`${label}: ${segments.length} segments, ~${mins} min${variant && variant.resolution ? ', ' + variant.resolution : ''}`);
  fs.mkdirSync(opts.out, { recursive: true });
  const tsPath = path.join(opts.out, base + '.ts');
  const bytes = await downloadSegments(segments, referer, tsPath, opts.concurrency, label);
  if (!opts.keepTs) {
    const mp4Path = path.join(opts.out, base + '.mp4');
    if (await remuxToMp4(tsPath, mp4Path)) {
      fs.unlinkSync(tsPath);
      console.log(`${label}: saved ${mp4Path} (${(fs.statSync(mp4Path).size / 1048576).toFixed(1)} MB)`);
      return mp4Path;
    }
    console.log(`${label}: ffmpeg unavailable/failed, keeping TS`);
  }
  console.log(`${label}: saved ${tsPath} (${(bytes / 1048576).toFixed(1)} MB)`);
  return tsPath;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.urls.length) {
    console.log(fs.readFileSync(__filename, 'utf8').match(/\/\*[\s\S]*?\*\//)[0].replace(/^ \* ?/gm, '').replace(/^\/\*|\*\/$/g, ''));
    process.exit(opts.help ? 0 : 1);
  }
  let ok = 0;
  for (let i = 0; i < opts.urls.length; i++) {
    try {
      await downloadOne(opts.urls[i], opts, i, opts.urls.length);
      ok++;
    } catch (e) {
      console.error(`Download ${i + 1}/${opts.urls.length}: FAILED ${opts.urls[i]} — ${e.message}`);
    }
  }
  console.log(`All downloads complete: ${ok}/${opts.urls.length} succeeded.`);
  process.exit(ok === opts.urls.length ? 0 : 1);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { downloadOne, parseArgs };
