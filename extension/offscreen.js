/*
 * kbj-dl offscreen worker: resolve page -> embed -> m3u8, download HLS
 * segments (concurrent, ordered), transmux TS -> MP4 with mux.js, stream
 * to OPFS so big files don't eat RAM, then hand a blob URL to background.
 */
'use strict';

const core = self.KbjCore;
const blobs = new Map(); // jobId -> {url, opfsName}

function progress(id, p) {
  chrome.runtime.sendMessage({ type: 'kbj-progress', id, progress: p }).catch(() => {});
}

async function fetchBuf(url, referer, tries) {
  tries = tries || 3;
  let lastErr;
  for (let t = 0; t < tries; t++) {
    try {
      const r = await fetch(url, { headers: referer ? { Referer: referer } : {}, credentials: 'omit' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      lastErr = e;
      await new Promise(res => setTimeout(res, 800 * (t + 1)));
    }
  }
  throw lastErr;
}

const keyCache = new Map();
async function decrypt(buf, seg, referer) {
  if (!seg.key) return buf;
  if (!keyCache.has(seg.key.uri)) {
    const raw = await fetchBuf(seg.key.uri, referer);
    keyCache.set(seg.key.uri, await crypto.subtle.importKey('raw', raw, { name: 'AES-CBC' }, false, ['decrypt']));
  }
  let iv;
  if (seg.key.ivHex) {
    const hex = seg.key.ivHex.padStart(32, '0');
    iv = new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16)));
  } else {
    iv = new Uint8Array(16);
    new DataView(iv.buffer).setUint32(12, seg.seq >>> 0);
  }
  const plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, keyCache.get(seg.key.uri), buf);
  return new Uint8Array(plain);
}

async function openSink(name) {
  // Prefer OPFS (disk-backed); fall back to in-memory Blob parts.
  try {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    return {
      opfsName: name,
      write: (chunk) => writable.write(chunk),
      finish: async () => { await writable.close(); return await handle.getFile(); }
    };
  } catch (e) {
    const parts = [];
    return {
      opfsName: null,
      write: async (chunk) => { parts.push(chunk); },
      finish: async () => new Blob(parts, { type: 'video/mp4' })
    };
  }
}

async function runJob(job) {
  const id = job.id;
  progress(id, { phase: 'resolving', done: 0, total: 0, bytes: 0 });
  const { embedUrl, m3u8Url } = await core.resolveVideo(job.pageUrl);
  const referer = embedUrl || job.pageUrl;
  const { segments } = await core.resolveSegments(m3u8Url, referer);
  if (!segments.length) throw new Error('playlist has no segments');

  const base = core.sanitize(job.title || core.fileBaseFromUrl(job.pageUrl));
  const sink = await openSink('kbj-' + id + '.mp4');
  const transmuxer = new muxjs.mp4.Transmuxer();
  let writeChain = Promise.resolve();
  let wroteInit = false;
  transmuxer.on('data', (segment) => {
    writeChain = writeChain.then(async () => {
      if (!wroteInit && segment.initSegment) { await sink.write(segment.initSegment); wroteInit = true; }
      if (segment.data) await sink.write(segment.data);
    });
  });

  const total = segments.length;
  let next = 0, done = 0, bytes = 0, writeIndex = 0;
  const pending = new Map();
  async function worker() {
    while (next < total) {
      const i = next++;
      let buf = await fetchBuf(segments[i].url, referer);
      buf = await decrypt(buf, segments[i], referer);
      pending.set(i, buf);
      while (pending.has(writeIndex)) {
        transmuxer.push(pending.get(writeIndex));
        transmuxer.flush();
        pending.delete(writeIndex);
        writeIndex++;
      }
      done++;
      bytes += buf.length;
      if (done % 5 === 0 || done === total) {
        progress(id, { phase: 'downloading', done, total, bytes });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, total) }, worker));
  progress(id, { phase: 'merging', done: total, total, bytes });
  await writeChain;
  const file = await sink.finish();
  const blobUrl = URL.createObjectURL(file);
  blobs.set(id, { url: blobUrl, opfsName: sink.opfsName });
  chrome.runtime.sendMessage({
    type: 'kbj-done', id, blobUrl,
    filename: base + '.mp4',
    size: file.size
  }).catch(() => {});
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg) return;
  if (msg.type === 'kbj-job') {
    runJob(msg.job).catch((e) => {
      chrome.runtime.sendMessage({ type: 'kbj-failed', id: msg.job.id, error: String(e && e.message || e) }).catch(() => {});
    });
  }
  if (msg.type === 'kbj-cleanup') {
    const entry = blobs.get(msg.id);
    if (entry) {
      URL.revokeObjectURL(entry.url);
      blobs.delete(msg.id);
      if (entry.opfsName) {
        navigator.storage.getDirectory()
          .then(root => root.removeEntry(entry.opfsName))
          .catch(() => {});
      }
    }
  }
});
