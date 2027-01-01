/*
 * kbj-dl content script: injects 一键下载 on video pages and
 * checkbox batch selection on model/list pages (sexkbj.com, sexbjcam.com).
 */
(function () {
  'use strict';
  if (window.__kbjDlInjected) return;
  window.__kbjDlInjected = true;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  // ---------- queue panel ----------
  const panel = el('div', 'kbj-panel');
  panel.innerHTML = '<div class="kbj-panel-head">kbj-dl 下载队列 <span class="kbj-panel-close">×</span></div><div class="kbj-panel-body"></div>';
  panel.style.display = 'none';
  document.body.appendChild(panel);
  panel.querySelector('.kbj-panel-close').onclick = () => { panel.style.display = 'none'; };

  function renderQueue(queue) {
    if (!queue || !queue.length) return;
    panel.style.display = 'block';
    const body = panel.querySelector('.kbj-panel-body');
    body.innerHTML = '';
    const total = queue.length;
    queue.forEach((job, idx) => {
      const row = el('div', 'kbj-job');
      const name = el('div', 'kbj-job-name', `${idx + 1}/${total} ${job.title}`);
      row.appendChild(name);
      const status = el('div', 'kbj-job-status');
      if (job.status === 'queued') status.textContent = '排队中…';
      else if (job.status === 'done') status.textContent = '✅ 已保存到 下载/kbj-dl/';
      else if (job.status === 'failed') {
        status.textContent = '❌ 失败：' + (job.error || '');
        const retry = el('button', 'kbj-retry', '重试');
        retry.onclick = () => chrome.runtime.sendMessage({ type: 'kbj-retry', id: job.id });
        status.appendChild(retry);
      } else if (job.progress) {
        const p = job.progress;
        if (p.phase === 'resolving') status.textContent = '解析视频地址…';
        else if (p.phase === 'merging') status.textContent = '合并 MP4…';
        else {
          const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
          status.textContent = `下载中 ${p.done}/${p.total} 分片 · ${(p.bytes / 1048576).toFixed(1)} MB · ${pct}%`;
          const bar = el('div', 'kbj-bar');
          const fill = el('div', 'kbj-bar-fill');
          fill.style.width = pct + '%';
          bar.appendChild(fill);
          row.appendChild(bar);
        }
      }
      row.appendChild(status);
      body.appendChild(row);
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'kbj-state') renderQueue(msg.queue);
  });
  chrome.runtime.sendMessage({ type: 'kbj-state-request' }, (res) => {
    if (res && res.queue && res.queue.length) renderQueue(res.queue);
  });

  function enqueue(items, btn) {
    chrome.runtime.sendMessage({ type: 'kbj-enqueue', items }, (res) => {
      if (btn) {
        const old = btn.textContent;
        btn.textContent = res && res.added ? `已加入队列 (${res.added})` : '已在队列中';
        setTimeout(() => { btn.textContent = old; }, 2000);
      }
      panel.style.display = 'block';
    });
  }

  // ---------- video page: one-click button ----------
  const player = document.querySelector('.responsive-player');
  if (player) {
    const title = (document.querySelector('h1') || {}).textContent || document.title;
    const btn = el('button', 'kbj-download-btn', '⬇ 一键下载这个视频');
    btn.onclick = () => enqueue([{ pageUrl: location.href, title: title.trim() }], btn);
    player.insertAdjacentElement('afterend', btn);
  }

  // ---------- list / model page: checkbox batch ----------
  const cards = [...document.querySelectorAll('article.loop-video')];
  if (cards.length && !player) {
    const items = cards.map(card => {
      const a = card.querySelector('a[href]');
      if (!a) return null;
      const titleEl = card.querySelector('.entry-header span') || a;
      const durEl = card.querySelector('.duration');
      const label = el('label', 'kbj-check');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'kbj-check-box';
      label.appendChild(box);
      label.appendChild(el('span', '', '选'));
      label.addEventListener('click', (e) => e.stopPropagation());
      card.style.position = 'relative';
      card.appendChild(label);
      return { box, pageUrl: a.href, title: (titleEl.textContent || a.title || '').trim(), duration: durEl ? durEl.textContent.trim() : '' };
    }).filter(Boolean);

    const bar = el('div', 'kbj-batch-bar');
    const isActor = /\/actor\//.test(location.pathname);
    const heading = el('span', 'kbj-batch-title', isActor ? '批量下载这个模特的视频' : '批量下载本页视频');
    const selectAll = el('button', 'kbj-batch-btn', '全选本页');
    const selectNone = el('button', 'kbj-batch-btn', '取消全选');
    const downloadSel = el('button', 'kbj-batch-btn kbj-batch-main', '⬇ 下载选中 (0)');
    const downloadAllPages = el('button', 'kbj-batch-btn', '下载全部页');
    const hint = el('span', 'kbj-batch-hint', '勾选后点下载，逐个排队保存到 下载/kbj-dl/');

    function refreshCount() {
      const n = items.filter(i => i.box.checked).length;
      downloadSel.textContent = `⬇ 下载选中 (${n})`;
    }
    items.forEach(i => i.box.addEventListener('change', refreshCount));
    selectAll.onclick = () => { items.forEach(i => { i.box.checked = true; }); refreshCount(); };
    selectNone.onclick = () => { items.forEach(i => { i.box.checked = false; }); refreshCount(); };
    downloadSel.onclick = () => {
      const sel = items.filter(i => i.box.checked).map(i => ({ pageUrl: i.pageUrl, title: i.title }));
      if (!sel.length) { hint.textContent = '先勾选几个视频再点下载'; return; }
      enqueue(sel, downloadSel);
    };
    downloadAllPages.onclick = async () => {
      // Walk pagination of the current list (actor/category/search), collect every video.
      downloadAllPages.textContent = '收集全部页中…';
      downloadAllPages.disabled = true;
      try {
        const all = new Map(items.map(i => [i.pageUrl, { pageUrl: i.pageUrl, title: i.title }]));
        const pageUrls = new Set();
        document.querySelectorAll('a[href*="/page/"]').forEach(a => pageUrls.add(a.href.split('#')[0]));
        // Also probe sequential pages until 404/empty (pagination links may be windowed).
        const base = location.href.replace(/\/page\/\d+\/?/, '/').split('?')[0];
        const query = location.search || '';
        let maxKnown = 1;
        pageUrls.forEach(u => { const m = u.match(/\/page\/(\d+)\//); if (m) maxKnown = Math.max(maxKnown, +m[1]); });
        for (let p = 2; p <= Math.max(maxKnown, 2) + 20; p++) {
          const u = base.replace(/\/?$/, '/') + 'page/' + p + '/' + query;
          const r = await fetch(u, { credentials: 'include' });
          if (!r.ok) break;
          const html = await r.text();
          const doc = new DOMParser().parseFromString(html, 'text/html');
          const found = [...doc.querySelectorAll('article.loop-video a[href]')];
          if (!found.length) break;
          let addedNew = 0;
          found.forEach(a => {
            const titleEl = a.querySelector('.entry-header span');
            if (!all.has(a.href)) { all.set(a.href, { pageUrl: a.href, title: (titleEl ? titleEl.textContent : a.title || '').trim() }); addedNew++; }
          });
          downloadAllPages.textContent = `收集全部页中… 已找到 ${all.size} 个`;
          if (!addedNew && p > maxKnown) break;
        }
        enqueue([...all.values()], downloadAllPages);
      } catch (e) {
        hint.textContent = '收集失败：' + e.message;
      } finally {
        downloadAllPages.disabled = false;
        downloadAllPages.textContent = '下载全部页';
      }
    };

    bar.append(heading, selectAll, selectNone, downloadSel, downloadAllPages, hint);
    const anchor = document.querySelector('main, #primary, .site-content, body');
    anchor.insertBefore(bar, anchor.firstChild);
    refreshCount();
  }
})();
