/*
 * kbj-dl background service worker: download queue manager.
 * Actual fetching/merging happens in the offscreen document (persistent,
 * can use OPFS); this worker owns the queue, badge and chrome.downloads.
 */
'use strict';

let queue = [];        // [{id, pageUrl, title, status, progress, error}]
let activeId = null;
let seq = 0;

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['BLOBS'],
    justification: 'Download HLS segments and merge them into an MP4 file.'
  });
}

function broadcast() {
  chrome.runtime.sendMessage({ type: 'kbj-state', queue }).catch(() => {});
  // runtime.sendMessage does not reach content scripts; use tabs.
  chrome.tabs.query({ url: ['https://sexkbj.com/*', 'https://www.sexkbj.com/*', 'https://sexbjcam.com/*', 'https://www.sexbjcam.com/*'] })
    .then(tabs => tabs.forEach(t => chrome.tabs.sendMessage(t.id, { type: 'kbj-state', queue }).catch(() => {})))
    .catch(() => {});
  const active = queue.find(j => j.id === activeId);
  const waiting = queue.filter(j => j.status === 'queued').length;
  chrome.action.setBadgeText({ text: active ? String(waiting + 1) : '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ color: '#e91e63' }).catch(() => {});
}

async function pump() {
  if (activeId) return;
  const job = queue.find(j => j.status === 'queued');
  if (!job) { broadcast(); return; }
  activeId = job.id;
  job.status = 'downloading';
  job.progress = { phase: 'resolving', done: 0, total: 0, bytes: 0 };
  broadcast();
  try {
    await ensureOffscreen();
    await chrome.runtime.sendMessage({ type: 'kbj-job', job: { id: job.id, pageUrl: job.pageUrl, title: job.title } });
  } catch (e) {
    job.status = 'failed';
    job.error = String(e && e.message || e);
    activeId = null;
    broadcast();
    pump();
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;
  if (msg.type === 'kbj-enqueue') {
    const added = [];
    for (const item of msg.items || []) {
      if (queue.some(j => j.pageUrl === item.pageUrl && (j.status === 'queued' || j.status === 'downloading'))) continue;
      const job = { id: ++seq, pageUrl: item.pageUrl, title: item.title || item.pageUrl, status: 'queued', progress: null, error: null };
      queue.push(job);
      added.push(job.id);
    }
    broadcast();
    pump();
    sendResponse({ ok: true, added: added.length });
    return true;
  }
  if (msg.type === 'kbj-progress') {
    const job = queue.find(j => j.id === msg.id);
    if (job) { job.progress = msg.progress; broadcast(); }
    return;
  }
  if (msg.type === 'kbj-done') {
    const job = queue.find(j => j.id === msg.id);
    if (job) {
      chrome.downloads.download({
        url: msg.blobUrl,
        filename: 'kbj-dl/' + msg.filename,
        conflictAction: 'uniquify',
        saveAs: false
      }, (downloadId) => {
        job.status = chrome.runtime.lastError ? 'failed' : 'done';
        if (chrome.runtime.lastError) job.error = chrome.runtime.lastError.message;
        job.downloadId = downloadId;
        activeId = null;
        broadcast();
        // Give the download a moment to grab the blob before offscreen cleans up.
        setTimeout(() => chrome.runtime.sendMessage({ type: 'kbj-cleanup', id: msg.id }).catch(() => {}), 4000);
        pump();
      });
    } else {
      activeId = null;
      pump();
    }
    return;
  }
  if (msg.type === 'kbj-failed') {
    const job = queue.find(j => j.id === msg.id);
    if (job) { job.status = 'failed'; job.error = msg.error; }
    activeId = null;
    broadcast();
    pump();
    return;
  }
  if (msg.type === 'kbj-state-request') {
    sendResponse({ queue });
    return true;
  }
  if (msg.type === 'kbj-retry') {
    const job = queue.find(j => j.id === msg.id);
    if (job && job.status === 'failed') { job.status = 'queued'; job.error = null; broadcast(); pump(); }
    return;
  }
  if (msg.type === 'kbj-clear-finished') {
    queue = queue.filter(j => j.status === 'queued' || j.status === 'downloading');
    broadcast();
    return;
  }
});
