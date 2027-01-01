'use strict';
const list = document.getElementById('list');
function render(queue) {
  if (!queue || !queue.length) return;
  list.innerHTML = '';
  queue.forEach((job, idx) => {
    const row = document.createElement('div'); row.className = 'job';
    const name = document.createElement('div'); name.className = 'name';
    name.textContent = `${idx + 1}/${queue.length} ${job.title}`;
    const status = document.createElement('div'); status.className = 'status';
    if (job.status === 'queued') status.textContent = '排队中…';
    else if (job.status === 'done') status.textContent = '✅ 已保存到 下载/kbj-dl/';
    else if (job.status === 'failed') {
      status.textContent = '❌ 失败：' + (job.error || '');
      const retry = document.createElement('button'); retry.className = 'retry'; retry.textContent = '重试';
      retry.onclick = () => chrome.runtime.sendMessage({ type: 'kbj-retry', id: job.id });
      status.appendChild(retry);
    } else if (job.progress) {
      const p = job.progress;
      if (p.phase === 'resolving') status.textContent = '解析视频地址…';
      else if (p.phase === 'merging') status.textContent = '合并 MP4…';
      else {
        const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
        status.textContent = `下载中 ${p.done}/${p.total} 分片 · ${(p.bytes / 1048576).toFixed(1)} MB · ${pct}%`;
        const bar = document.createElement('div'); bar.className = 'bar';
        const fill = document.createElement('div'); fill.className = 'fill'; fill.style.width = pct + '%';
        bar.appendChild(fill); row.appendChild(bar);
      }
    }
    row.prepend(name);
    row.appendChild(status);
    list.appendChild(row);
  });
}
chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === 'kbj-state') render(msg.queue); });
chrome.runtime.sendMessage({ type: 'kbj-state-request' }, (res) => { if (res) render(res.queue); });
document.getElementById('clear').onclick = () => chrome.runtime.sendMessage({ type: 'kbj-clear-finished' });
