/*
 * kbj-dl core: shared parsing logic for the CLI and the browser extension.
 * Works in Node (>=18) and in extension pages. No dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KbjCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  /** Find the embed iframe URL inside a video page's HTML. */
  function extractEmbedUrl(html, pageUrl) {
    if (!html) return null;
    // Preferred: the .responsive-player iframe (both sites use this theme).
    var m = html.match(/responsive-player[\s\S]{0,600}?<iframe[^>]+src=["']([^"']+)["']/i);
    if (!m) m = html.match(/<iframe[^>]+src=["']([^"']*\/embed\/[^"']+)["']/i);
    if (!m) return null;
    var src = m[1].replace(/&amp;/g, '&');
    try { return new URL(src, pageUrl).href; } catch (e) { return src; }
  }

  /** Undo Dean Edwards packer (eval(function(p,a,c,k,e,d){...})) used by the embed host. */
  function unpackPacked(html) {
    var m = html.match(/eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)/);
    if (!m) return null;
    var p = m[1], a = +m[2], c = +m[3], k = m[4].split('|');
    while (c--) {
      if (k[c]) p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c]);
    }
    return p;
  }

  /** Extract the HLS master playlist URL from an embed page's HTML. */
  function extractM3u8(html) {
    if (!html) return null;
    var text = unpackPacked(html) || html;
    // links = {"hls2":"https://.../master.m3u8?..."} ; player picks hls4||hls3||hls2
    var byKey = {};
    var re = /"(hls\d+)"\s*:\s*"(https?:[^"]+\.m3u8[^"]*)"/g, m;
    while ((m = re.exec(text))) byKey[m[1]] = m[2].replace(/\\\//g, '/');
    var order = ['hls4', 'hls3', 'hls2', 'hls1', 'hls'];
    for (var i = 0; i < order.length; i++) if (byKey[order[i]]) return byKey[order[i]];
    var any = text.match(/https?:\/\/[^\s"'\\]+\.m3u8[^\s"'\\]*/);
    return any ? any[0] : null;
  }

  /** Parse a master playlist, return variant URLs sorted by bandwidth desc. */
  function parseMaster(text, baseUrl) {
    var lines = text.split(/\r?\n/), variants = [];
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].indexOf('#EXT-X-STREAM-INF') === 0) {
        var bw = /BANDWIDTH=(\d+)/.exec(lines[i]);
        var res = /RESOLUTION=([\dx]+)/.exec(lines[i]);
        var uri = (lines[i + 1] || '').trim();
        if (uri && uri[0] !== '#') {
          variants.push({
            url: new URL(uri, baseUrl).href,
            bandwidth: bw ? +bw[1] : 0,
            resolution: res ? res[1] : ''
          });
        }
      }
    }
    variants.sort(function (x, y) { return y.bandwidth - x.bandwidth; });
    return variants;
  }

  /** Parse a media playlist into segments (+ optional AES-128 key info). */
  function parseMedia(text, baseUrl) {
    var lines = text.split(/\r?\n/), segments = [], key = null, seq = 0, dur = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf('#EXT-X-MEDIA-SEQUENCE:') === 0) seq = +line.split(':')[1] || 0;
      else if (line.indexOf('#EXT-X-KEY:') === 0) {
        var method = /METHOD=([^,]+)/.exec(line);
        var uri = /URI="([^"]+)"/.exec(line);
        var iv = /IV=0x([0-9a-fA-F]+)/.exec(line);
        if (method && method[1] !== 'NONE' && uri) {
          key = { method: method[1], uri: new URL(uri[1], baseUrl).href, ivHex: iv ? iv[1] : null };
        } else key = null;
      } else if (line.indexOf('#EXTINF:') === 0) {
        dur = parseFloat(line.slice(8)) || 0;
      } else if (line && line[0] !== '#') {
        segments.push({ url: new URL(line, baseUrl).href, duration: dur, seq: seq + segments.length, key: key });
        dur = 0;
      }
    }
    return segments;
  }

  /** Derive a clean file base name from a video page URL or title. */
  function fileBaseFromUrl(url) {
    try {
      var parts = new URL(url).pathname.split('/').filter(Boolean);
      var slug = decodeURIComponent(parts[parts.length - 1] || 'video').replace(/\.m3u8$/i, '');
      return sanitize(slug);
    } catch (e) { return 'video'; }
  }
  function sanitize(name) {
    return String(name).replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'video';
  }

  /** Fetch text with browser-like headers; referer matters for the embed host. */
  function fetchText(url, referer, fetchImpl) {
    var f = fetchImpl || (typeof fetch !== 'undefined' ? fetch : null);
    if (!f) return Promise.reject(new Error('fetch not available'));
    var headers = { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9,ko;q=0.8' };
    if (referer) headers['Referer'] = referer;
    return f(url, { headers: headers, redirect: 'follow' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
      return r.text();
    });
  }

  /**
   * Resolve a video page URL to { embedUrl, m3u8Url }.
   * If the input already is an embed URL or an m3u8 URL, shortcut.
   */
  function resolveVideo(pageUrl, fetchImpl) {
    if (/\.m3u8(\?|$)/.test(pageUrl)) return Promise.resolve({ embedUrl: null, m3u8Url: pageUrl });
    var isEmbed = /\/embed\//.test(pageUrl);
    var embedPromise = isEmbed
      ? Promise.resolve(pageUrl)
      : fetchText(pageUrl, null, fetchImpl).then(function (html) {
          var embed = extractEmbedUrl(html, pageUrl);
          if (!embed) throw new Error('embed iframe not found on page (site layout changed or Cloudflare challenge)');
          return embed;
        });
    return embedPromise.then(function (embedUrl) {
      return fetchText(embedUrl, pageUrl, fetchImpl).then(function (html) {
        var m3u8 = extractM3u8(html);
        if (!m3u8) throw new Error('m3u8 not found in embed page');
        return { embedUrl: embedUrl, m3u8Url: m3u8 };
      });
    });
  }

  /** Resolve master -> best variant -> segment list. */
  function resolveSegments(m3u8Url, referer, fetchImpl) {
    return fetchText(m3u8Url, referer, fetchImpl).then(function (text) {
      if (text.indexOf('#EXT-X-STREAM-INF') !== -1) {
        var variants = parseMaster(text, m3u8Url);
        if (!variants.length) throw new Error('no variants in master playlist');
        var best = variants[0];
        return fetchText(best.url, referer, fetchImpl).then(function (media) {
          return { segments: parseMedia(media, best.url), variant: best, playlistUrl: best.url };
        });
      }
      return { segments: parseMedia(text, m3u8Url), variant: null, playlistUrl: m3u8Url };
    });
  }

  return {
    UA: UA,
    extractEmbedUrl: extractEmbedUrl,
    unpackPacked: unpackPacked,
    extractM3u8: extractM3u8,
    parseMaster: parseMaster,
    parseMedia: parseMedia,
    fileBaseFromUrl: fileBaseFromUrl,
    sanitize: sanitize,
    fetchText: fetchText,
    resolveVideo: resolveVideo,
    resolveSegments: resolveSegments
  };
});
