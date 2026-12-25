(() => {
  'use strict';

  if (window.__igdlContentLoaded) return;
  window.__igdlContentLoaded = true;

  const Parser = globalThis.IGDLParser;
  const Utils = globalThis.IGDLUtils;
  if (!Parser || !Utils) return;

  const DEFAULT_SETTINGS = Utils.DEFAULT_SETTINGS;
  const sleep = Utils.sleep;

  // -------------------------------------------------------------------------
  // Icons
  // -------------------------------------------------------------------------
  const ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3a1 1 0 0 1 1 1v9.59l3.3-3.3a1 1 0 1 1 1.4 1.42l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.42l3.3 3.3V4a1 1 0 0 1 1-1Zm-7 15a1 1 0 0 1 1 1v1h12v-1a1 1 0 1 1 2 0v1.5A1.5 1.5 0 0 1 18.5 22h-13A1.5 1.5 0 0 1 4 20.5V19a1 1 0 0 1 1-1Z"/></svg>';
  const ICON_SPINNER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9"/></svg>';
  const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.55 17.55 4.5 12.5l1.42-1.42 3.63 3.63 8.53-8.53L19.5 7.6l-9.95 9.95Z"/></svg>';
  const ICON_ALERT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2 1 21h22L12 2Zm1 14h-2v2h2v-2Zm0-7h-2v5h2V9Z"/></svg>';
  const ICON_COLLAPSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------
  let settings = Object.assign({}, DEFAULT_SETTINGS);
  let panelOpen = false;
  let panelHost = null;
  let shadowRoot = null;
  const ui = {};
  const postCache = new Map();
  const storyBundles = new Map();
  const storySlidesById = new Map();
  const usedStoryCodes = new Set();
  let knownPostDocIds = [];
  let scanScheduled = false;
  let overlayObserver = null;
  let toastTimer = null;
  let settingsSaveTimer = null;
  let storyBusy = false;
  let storyButtonAnchor = null;
  let storyButtonEl = null;
  let hoverAnchor = null;
  let hoverHideTimer = null;
  const feedOverlays = new Map();
  let scrollRaf = null;
  let initDone = false;

  const STATIC_POST_DOC_IDS = [
    '29298464936443274', // PolarisPostRootQuery (Dec 2026 bundle)
    '28210188581965596', // PolarisPostRootQuery (Sep 2026 bundle)
    '27128499623469141', // PolarisPostRootQuery (Jun 2026)
    '8845758582119845'   // legacy xdt_shortcode_media
  ];
  const RELAY_PROVIDERS = [
    'PolarisLegalReportEnabled',
    'PolarisAdDebugToolEnabled',
    'PolarisShortDramaEnabled',
    'PolarisProductTagIndicatorEnabled',
    'PolarisLinksInMediaEnabled',
    'PolarisThreadsStyleCommentsEnabled',
    'PolarisMultiCaptionCarouselEnabled',
    'PolarisAIGMMediaWebLabelEnabled',
    'PolarisCommunityNoteStoriesLabelEnabled'
  ];
  const RESERVED_PATHS = new Set([
    'explore', 'reels', 'reel', 'stories', 'direct', 'accounts', 'p', 'tv', 'about', 'legal',
    'developer', 'api', 'graphql', 'emails', 'session', 'challenges', 'web', 'ads', 'business',
    'help', 'press', 'privacy', 'terms', 'your_activity', 'notifications', 'create', 'settings',
    'music', 'locations', 'tags', 'invites', 'oauth', 'download', 'lite', 'ig', 'threads',
    'activity', 'popular', 'nametag', 'qr', 'linked_accounts', 'challenge', 'two_factor',
    'signup', 'login', 'directory', 'reels_audio', 'saved', 'audio', 'ar', 'fx'
  ]);

  // -------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------
  function folderOf(filename) {
    const parts = String(filename || '').split('/');
    parts.pop();
    return parts.join('/');
  }

  function usernameHintFromLocation() {
    const pathPost = getPathPostContext();
    if (pathPost && pathPost.username) return pathPost.username;
    const pathProfile = getPathProfileContext();
    if (pathProfile && pathProfile.username) return pathProfile.username;
    return null;
  }

  function getCookie(name) {
    try {
      const parts = document.cookie ? document.cookie.split(';') : [];
      for (const part of parts) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const key = part.slice(0, idx).trim();
        if (key === name) {
          try { return decodeURIComponent(part.slice(idx + 1).trim()); }
          catch (_) { return part.slice(idx + 1).trim(); }
        }
      }
    } catch (_) { /* ignore */ }
    return '';
  }

  function isElementVisible(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    } catch (_) { /* ignore */ }
    return true;
  }

  function userError(message) {
    const err = new Error(message);
    err.userFacing = true;
    return err;
  }

  function showToast(message, type) {
    if (!ui.toast) return;
    ui.toast.textContent = message;
    ui.toast.dataset.type = type || 'info';
    ui.toast.hidden = false;
    // restart animation
    ui.toast.style.animation = 'none';
    void ui.toast.offsetWidth;
    ui.toast.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (!ui.toast) return;
      ui.toast.hidden = true;
    }, type === 'error' ? 5200 : 3400);
  }

  // -------------------------------------------------------------------------
  // Sniffer ingestion
  // -------------------------------------------------------------------------
  function ingestPosts(posts) {
    if (!Array.isArray(posts)) return false;
    let changed = false;
    for (const post of posts) {
      if (!post || !post.code) continue;
      const existing = postCache.get(post.code);
      const merged = existing ? Parser.mergePost(existing, post) : post;
      if (!existing || merged !== existing) {
        const before = existing ? JSON.stringify(existing) : '';
        const after = JSON.stringify(merged);
        if (!existing || before !== after) {
          postCache.set(post.code, merged);
          changed = true;
        }
      }
    }
    return changed;
  }

  function storyBundleKeys(bundle) {
    const keys = new Set();
    if (bundle.username) keys.add(String(bundle.username).toLowerCase());
    if (bundle.id) {
      const id = String(bundle.id);
      keys.add(id);
      keys.add(id.toLowerCase());
      if (id.startsWith('highlight:')) keys.add(id.slice('highlight:'.length));
      else if (/^\d+$/.test(id)) keys.add('highlight:' + id);
    }
    return keys;
  }

  function indexStorySlide(slide) {
    if (!slide || slide.id == null) return;
    const id = String(slide.id);
    if (!id) return;
    storySlidesById.set(id, slide);
    const base = id.split('_')[0];
    if (base && base !== id) storySlidesById.set(base, slide);
  }

  function ingestStoryBundles(bundles) {
    if (!Array.isArray(bundles) || !bundles.length) return;
    for (const bundle of bundles) {
      if (!bundle || !Array.isArray(bundle.slides) || !bundle.slides.length) continue;
      for (const slide of bundle.slides) indexStorySlide(slide);
      for (const key of storyBundleKeys(bundle)) {
        const prev = storyBundles.get(key);
        if (!prev || bundle.slides.length >= prev.slides.length) {
          storyBundles.set(key, bundle);
        }
      }
    }
  }

  function ingestDocIds(ids) {
    if (!Array.isArray(ids)) return;
    let changed = false;
    for (const id of ids) {
      const s = String(id || '');
      if (!s || knownPostDocIds.includes(s)) continue;
      knownPostDocIds.unshift(s);
      changed = true;
    }
    if (changed) {
      knownPostDocIds = knownPostDocIds.slice(0, 8);
      try { chrome.storage.local.set({ igdl_doc_ids: knownPostDocIds }); } catch (_) { /* ignore */ }
    }
  }

  function parseInitialScripts() {
    try {
      const scripts = document.querySelectorAll('script[type="application/json"]');
      const posts = [];
      const bundles = [];
      for (const script of scripts) {
        const text = script.textContent || '';
        if (text.length < 30 || !Parser.hasMediaMarker(text)) continue;
        let parsed = null;
        try { parsed = JSON.parse(text); } catch (_) { parsed = Parser.parseJsonLoose(text); }
        if (!parsed) continue;
        try {
          const ps = Parser.extractPosts(parsed);
          if (ps.length) posts.push.apply(posts, ps);
          const bs = Parser.extractStoryBundles(parsed);
          if (bs.length) bundles.push.apply(bundles, bs);
        } catch (_) { /* ignore */ }
      }
      if (posts.length) ingestPosts(posts);
      if (bundles.length) ingestStoryBundles(bundles);
    } catch (_) { /* ignore */ }
  }

  function onWindowMessage(event) {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.__igdlSniffer !== true) return;
    if (data.type === 'posts') ingestPosts(data.posts);
    else if (data.type === 'stories') ingestStoryBundles(data.bundles);
    else if (data.type === 'doc_ids') ingestDocIds(data.docIds);
  }
  window.addEventListener('message', onWindowMessage);

  // -------------------------------------------------------------------------
  // Context detection
  // -------------------------------------------------------------------------
  function findVisibleDialog() {
    try {
      const dialogs = document.querySelectorAll('div[role="dialog"], [aria-modal="true"]');
      for (let i = dialogs.length - 1; i >= 0; i--) {
        if (isElementVisible(dialogs[i])) return dialogs[i];
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  function getPathProfileContext(path) {
    path = path || location.pathname || '/';
    let m;
    if ((m = path.match(/^\/([A-Za-z0-9._]+)\/saved(?:\/.*)?$/)) && !RESERVED_PATHS.has(m[1].toLowerCase())) {
      return { type: 'profile', username: m[1], tab: 'saved' };
    }
    if ((m = path.match(/^\/([A-Za-z0-9._]+)\/(reels|tagged)\/?$/)) && !RESERVED_PATHS.has(m[1].toLowerCase())) {
      return { type: 'profile', username: m[1], tab: m[2] };
    }
    if ((m = path.match(/^\/([A-Za-z0-9._]+)\/?$/)) && !RESERVED_PATHS.has(m[1].toLowerCase())) {
      return { type: 'profile', username: m[1], tab: 'posts' };
    }
    return null;
  }

  function getPathPostContext(path) {
    path = path || location.pathname || '/';
    const m = path.match(/^\/(?:([A-Za-z0-9._]+)\/)?(p|reels?|tv)\/([A-Za-z0-9_-]{5,})(?:\/|$)/);
    if (!m) return null;
    const prefixUser = m[1] && !RESERVED_PATHS.has(m[1].toLowerCase()) ? m[1] : null;
    return { type: 'post', shortcode: m[3], kind: Utils.normalizeKind(m[2]), source: 'url', username: prefixUser };
  }

  function filenameBase(url) {
    try {
      const p = new URL(String(url), location.href).pathname;
      const seg = p.split('/').filter(Boolean).pop() || '';
      return seg.replace(/\.[a-z0-9]{2,5}$/i, '');
    } catch (_) {
      return '';
    }
  }

  function urlIdentity(url) {
    try {
      const p = new URL(String(url), location.href).pathname;
      const matches = p.match(/\d{8,}/g);
      if (matches && matches.length) return matches[matches.length - 1];
    } catch (_) { /* ignore */ }
    return canonicalUrl(url);
  }

  function findPostInfoForModal(dialog) {
    const pathPost = getPathPostContext();
    if (pathPost) return { shortcode: pathPost.shortcode, kind: pathPost.kind, dialog: dialog || null };
    if (!dialog) return null;
    try {
      const links = dialog.querySelectorAll('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]');
      for (const link of links) {
        const parsed = Utils.parsePostHref(link.getAttribute('href'));
        if (parsed) return { shortcode: parsed.shortcode, kind: parsed.kind, dialog: dialog };
      }
    } catch (_) { /* ignore */ }

    // Fallback: identify the open post by matching the visible media against the sniffer cache.
    const visible = extractCurrentVisibleMedia(dialog);
    if (visible && visible.slide && visible.slide.url) {
      const canon = canonicalUrl(visible.slide.url);
      const ident = urlIdentity(visible.slide.url);
      const base = filenameBase(visible.slide.url);
      let baseMatch = null;
      let baseCount = 0;
      for (const entry of postCache) {
        const code = entry[0];
        const post = entry[1];
        if (!post || !Array.isArray(post.slides)) continue;
        for (const s of post.slides) {
          if (!s || !s.url) continue;
          if (canonicalUrl(s.url) === canon || urlIdentity(s.url) === ident) {
            return { shortcode: code, kind: 'p', dialog: dialog };
          }
          if (base && filenameBase(s.url) === base) {
            baseMatch = code;
            baseCount++;
          }
        }
      }
      if (baseMatch && baseCount === 1) return { shortcode: baseMatch, kind: 'p', dialog: dialog };
    }
    return null;
  }

  function getContext() {
    const path = location.pathname || '/';
    let m;

    // stories & highlights
    if ((m = path.match(/^\/stories\/highlights\/([^/]+)/))) {
      const parts = path.split('/').filter(Boolean);
      return { type: 'story', highlightId: decodeURIComponent(parts[2] || m[1]), username: null, storyId: null };
    }
    if ((m = path.match(/^\/stories\/([^/]+)/))) {
      const seg = decodeURIComponent(m[1]);
      if (seg === 'highlights') {
        const parts = path.split('/').filter(Boolean);
        return { type: 'story', highlightId: parts[2] ? decodeURIComponent(parts[2]) : null, username: null, storyId: null };
      }
      const parts = path.split('/').filter(Boolean);
      const storyId = parts[2] && /^\d+$/.test(parts[2]) ? parts[2] : null;
      return { type: 'story', username: seg, highlightId: null, storyId: storyId };
    }

    // A post/page opened in a modal (from profile grid, feed, explore, etc.)
    const dialog = findVisibleDialog();
    if (dialog) {
      const info = findPostInfoForModal(dialog);
      if (info) {
        return { type: 'post', shortcode: info.shortcode, kind: info.kind || 'p', source: 'modal' };
      }
    }

    const pathPost = getPathPostContext(path);
    if (pathPost) return { type: 'post', shortcode: pathPost.shortcode, kind: pathPost.kind, source: 'url' };

    const pathProfile = getPathProfileContext(path);
    if (pathProfile) return pathProfile;

    return { type: 'other' };
  }

  function findStoryBundle(ctx) {
    if (!ctx || ctx.type !== 'story') return null;
    const keys = [];
    if (ctx.highlightId) {
      keys.push('highlight:' + ctx.highlightId, ctx.highlightId);
    }
    if (ctx.username) {
      keys.push(ctx.username.toLowerCase(), ctx.username);
    }
    for (const key of keys) {
      const b = storyBundles.get(key);
      if (b && b.slides && b.slides.length) return b;
    }
    const unique = new Set();
    for (const b of storyBundles.values()) unique.add(b);
    if (unique.size === 1) {
      const only = Array.from(unique)[0];
      if (only && only.slides && only.slides.length) return only;
    }
    return null;
  }

  function findStorySlideInCache(ctx) {
    if (!ctx || ctx.type !== 'story' || !ctx.storyId) return null;
    const id = String(ctx.storyId);
    const direct = storySlidesById.get(id);
    if (direct) return direct;
    for (const bundle of storyBundles.values()) {
      if (!bundle || !Array.isArray(bundle.slides)) continue;
      for (const slide of bundle.slides) {
        if (!slide || slide.id == null) continue;
        const sid = String(slide.id);
        if (sid === id || sid.split('_')[0] === id) return slide;
      }
    }
    return null;
  }

  async function resolveStorySlideById(storyId) {
    if (!storyId || !/^\d+$/.test(String(storyId))) return null;
    try {
      const res = await fetch('https://www.instagram.com/api/v1/media/' + encodeURIComponent(storyId) + '/info/', {
        credentials: 'include',
        headers: {
          'X-IG-App-ID': '936619743392459',
          'Accept': 'application/json,text/plain,*/*'
        }
      });
      if (!res.ok) return null;
      const text = await res.text();
      if (!text || text.trim().charAt(0) !== '{') return null;
      const json = JSON.parse(text);
      const items = json && Array.isArray(json.items) ? json.items : [];
      let fallback = null;
      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const parsed = Parser.extractSlide(item);
        if (!parsed || !parsed.slide) continue;
        const pid = item.pk != null ? String(item.pk) : (item.id != null ? String(item.id).split('_')[0] : '');
        if (pid === String(storyId)) return parsed.slide;
        if (!fallback) fallback = parsed.slide;
      }
      return fallback;
    } catch (_) {
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Resolver (cache -> GraphQL -> HTML/embed -> DOM fallback)
  // -------------------------------------------------------------------------
  function buildPostVariables(code) {
    const vars = { shortcode: code, include_longform_landscape_cover: false };
    for (const provider of RELAY_PROVIDERS) {
      vars['__relay_internal__pv__' + provider + 'relayprovider'] = false;
    }
    return vars;
  }

  async function resolveViaGraphql(code) {
    const csrf = getCookie('csrftoken') || '';
    const ids = [];
    for (const id of knownPostDocIds) if (!ids.includes(id)) ids.push(id);
    for (const id of STATIC_POST_DOC_IDS) if (!ids.includes(id)) ids.push(id);
    const variables = JSON.stringify(buildPostVariables(code));
    const body = new URLSearchParams({
      av: '0', __d: 'www', __user: '0', __a: '1', __req: '1', dpr: '1', __ccg: 'UNKNOWN',
      doc_id: '', variables: variables, server_timestamps: 'true'
    });
    let loginErr = null;
    let networkErr = null;
    for (const docId of ids.slice(0, 6)) {
      body.set('doc_id', docId);
      let res;
      try {
        res = await fetch('https://www.instagram.com/graphql/query', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'X-IG-App-ID': '936619743392459',
            'X-CSRFToken': csrf,
            'X-ASBD-ID': '129477',
            'X-IG-WWW-Claim': '0',
            'X-Requested-With': 'XMLHttpRequest',
            'Accept': '*/*'
          },
          body: body.toString()
        });
      } catch (err) {
        networkErr = err;
        continue;
      }
      if (res.status === 429) {
        throw userError('Limite de requisições do Instagram (429). Aguarde alguns minutos e tente novamente.');
      }
      let text = '';
      try { text = await res.text(); } catch (_) { continue; }
      const lower = text.slice(0, 500).toLowerCase();
      if (lower.includes('require_login')) {
        loginErr = userError('O Instagram pediu login ou pediu para aguardar alguns minutos. Verifique se a sessão está ativa e tente de novo.');
        break;
      }
      if (!res.ok) continue;
      if (!Parser.hasMediaMarker(text)) continue;
      let json = null;
      try { json = JSON.parse(text); } catch (_) { continue; }
      const posts = Parser.extractPosts(json, { targetCode: code });
      const post = posts.find(function (p) { return p.code === code && p.slides && p.slides.length; });
      if (post) {
        if (!knownPostDocIds.includes(docId)) {
          knownPostDocIds.unshift(docId);
          knownPostDocIds = knownPostDocIds.slice(0, 8);
          try { chrome.storage.local.set({ igdl_doc_ids: knownPostDocIds }); } catch (_) { /* ignore */ }
        }
        return Object.assign({}, post, { incomplete: false });
      }
    }
    if (loginErr) throw loginErr;
    if (networkErr && !ids.length) throw userError('Falha de rede ao consultar o Instagram.');
    return null;
  }

  function parseFetchedHtml(html, code) {
    const parsed = Parser.extractFromHtml(html, { shortcode: code });
    let post = parsed.posts.find(function (p) { return p.code === code && p.slides && p.slides.length; });
    if (!post) post = parsed.posts.find(function (p) { return p.slides && p.slides.length; });
    if (!post) return null;
    return Object.assign({}, post, { code: post.code || code, incomplete: false });
  }

  async function resolveViaHtml(code, kind) {
    const kinds = kind === 'reel' ? ['reel', 'p'] : ['p', 'reel'];
    let networkFailures = 0;
    for (const k of kinds) {
      let res;
      try {
        res = await fetch('https://www.instagram.com/' + k + '/' + encodeURIComponent(code) + '/', {
          credentials: 'include',
          headers: {
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'X-IG-App-ID': '936619743392459'
          }
        });
      } catch (_) {
        networkFailures++;
        continue;
      }
      if (res.status === 429) {
        throw userError('Limite de requisições do Instagram (429). Aguarde alguns minutos e tente novamente.');
      }
      if ((res.redirected && /\/accounts\/login/.test(res.url)) || /\/accounts\/login/.test(res.url || '')) {
        throw userError('Sessão do Instagram expirada. Faça login novamente e recarregue a página.');
      }
      if (!res.ok) continue;
      let html = '';
      try { html = await res.text(); } catch (_) { continue; }
      const post = parseFetchedHtml(html, code);
      if (post) return post;
    }
    // Embed page fallback (sometimes contains the data even when the main page is a shell).
    try {
      const res = await fetch('https://www.instagram.com/p/' + encodeURIComponent(code) + '/embed/captioned/', {
        credentials: 'include',
        headers: { 'Accept': 'text/html,application/xhtml+xml' }
      });
      if (res.status === 429) {
        throw userError('Limite de requisições do Instagram (429). Aguarde alguns minutos e tente novamente.');
      }
      if (res.ok) {
        const html = await res.text();
        const post = parseFetchedHtml(html, code);
        if (post) return post;
      }
    } catch (err) {
      if (err && err.userFacing) throw err;
    }
    if (networkFailures >= kinds.length) throw userError('Falha de rede ao carregar o post.');
    return null;
  }

  function pickBestImgUrl(img) {
    try {
      const srcset = img.getAttribute('srcset') || img.srcset || '';
      if (srcset) {
        let best = null;
        let bestW = -1;
        for (const part of srcset.split(',')) {
          const bits = part.trim().split(/\s+/);
          const url = bits[0];
          if (!url || !/^https?:\/\//i.test(url)) continue;
          let w = 0;
          const wm = bits[1] && bits[1].match(/^(\d+)w$/i);
          if (wm) w = Number(wm[1]);
          else {
            const dm = bits[1] && bits[1].match(/^(\d+(?:\.\d+)?)x$/i);
            if (dm) w = Number(dm[1]) * 1000;
          }
          if (w > bestW) { bestW = w; best = url; }
        }
        if (best) return best;
      }
    } catch (_) { /* ignore */ }
    return img.currentSrc || img.src || '';
  }

  function extractDomPost(code, kind) {
    let root = null;
    try {
      const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp('/(?:p|reel|reels|tv)/' + escaped + '(?:/|$)').test(location.pathname)) {
        root = document;
      }
    } catch (_) { /* ignore */ }

    if (!root) {
      const dialogs = document.querySelectorAll('div[role="dialog"]');
      for (const dialog of dialogs) {
        if (!isElementVisible(dialog)) continue;
        const links = dialog.querySelectorAll('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]');
        for (const link of links) {
          const parsed = Utils.parsePostHref(link.getAttribute('href'));
          if (parsed && parsed.shortcode === code) { root = dialog; break; }
        }
        if (root) break;
      }
    }
    if (!root) {
      const articles = document.querySelectorAll('article');
      for (const article of articles) {
        const link = article.querySelector('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]');
        if (!link) continue;
        const parsed = Utils.parsePostHref(link.getAttribute('href'));
        if (parsed && parsed.shortcode === code) { root = article; break; }
      }
    }
    if (!root) return null;

    const slides = [];
    const seen = new Set();
    for (const el of root.querySelectorAll('video, img')) {
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : { width: 0, height: 0 };
      if (r.width < 150 && r.height < 150) continue;
      let url = '';
      let type = '';
      if (el.tagName === 'VIDEO') {
        url = el.currentSrc || el.src || (el.querySelector('source') ? el.querySelector('source').src : '');
        type = 'video';
      } else {
        if ((el.naturalWidth && el.naturalWidth < 250) || (r.width < 180 && r.height < 180)) continue;
        url = pickBestImgUrl(el);
        type = 'image';
        if (!/(cdninstagram\.com|fbcdn\.net)/i.test(url)) continue;
      }
      if (!/^https?:\/\//i.test(url)) continue;
      if (type === 'video' && !/(cdninstagram\.com|fbcdn\.net)/i.test(url) && !/\.mp4(\?|$)/i.test(url)) continue;
      const canon = url.split('?')[0];
      if (seen.has(canon)) continue;
      seen.add(canon);
      slides.push({ type: type, url: url, width: Math.round(r.width) || 0, height: Math.round(r.height) || 0, id: null });
    }
    if (!slides.length) return null;
    const ctx = getContext();
    let username = null;
    if (ctx.type === 'profile') username = ctx.username;
    else if (ctx.type === 'post' && ctx.kind === 'reel') {
      const usernameMatch = location.pathname.match(/^\/([A-Za-z0-9._]+)\/(?:p|reel|tv)\//);
      if (usernameMatch) username = usernameMatch[1];
    }
    return {
      code: code,
      username: username,
      takenAt: null,
      caption: null,
      incomplete: false,
      slides: slides
    };
  }

  async function resolvePost(code, kind) {
    const cached = postCache.get(code);
    if (cached && !cached.incomplete && cached.slides && cached.slides.length) return cached;

    const errors = [];
    try {
      const post = await resolveViaGraphql(code);
      if (post && post.slides && post.slides.length) {
        ingestPosts([post]);
        return postCache.get(code) || post;
      }
    } catch (err) { errors.push(err); }

    try {
      const post = await resolveViaHtml(code, kind);
      if (post && post.slides && post.slides.length) {
        ingestPosts([post]);
        return postCache.get(code) || post;
      }
    } catch (err) { errors.push(err); }

    try {
      const post = extractDomPost(code, kind);
      if (post && post.slides && post.slides.length) {
        ingestPosts([post]);
        return postCache.get(code) || post;
      }
    } catch (_) { /* ignore */ }

    if (cached && cached.slides && cached.slides.length) return cached;

    const rate = errors.find(function (e) { return /429|limite de requisições/i.test((e && e.message) || ''); });
    if (rate) throw rate;
    const login = errors.find(function (e) { return /login|sessão/i.test((e && e.message) || ''); });
    if (login) throw login;
    throw userError('Não foi possível obter a mídia deste post. Ele pode ser privado, ter sido removido ou o Instagram limitou as consultas.');
  }

  // -------------------------------------------------------------------------
  // Jobs (collect + download)
  // -------------------------------------------------------------------------
  async function sendDownload(url, filename) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'DOWNLOAD', url: url, filename: filename });
      if (res && res.ok) return res;
      return { ok: false, error: (res && res.error) || 'Falha ao iniciar download.' };
    } catch (_) {
      return { ok: false, error: 'Não foi possível falar com a extensão. Recarregue a página do Instagram (F5).' };
    }
  }

  // -------------------------------------------------------------------------
  // Quick download (overlay buttons) + stories
  // -------------------------------------------------------------------------
  function setBtnState(btn, state) {
    if (!btn) return;
    btn.classList.remove('igdl-busy', 'igdl-done', 'igdl-err');
    if (state === 'busy') {
      btn.classList.add('igdl-busy');
      btn.innerHTML = ICON_SPINNER;
    } else if (state === 'done') {
      btn.classList.add('igdl-done');
      btn.innerHTML = ICON_CHECK;
    } else if (state === 'err') {
      btn.classList.add('igdl-err');
      btn.innerHTML = ICON_ALERT;
    } else {
      btn.innerHTML = ICON_DOWNLOAD;
    }
  }

  async function quickDownloadPost(code, kind, btn) {
    if (!code) return;
    if (btn && btn.dataset.igdlBusy === '1') return;
    if (btn) {
      btn.dataset.igdlBusy = '1';
      setBtnState(btn, 'busy');
    }
    try {
      await refreshSettingsFromStorage();
      let post = postCache.get(code);
      if (!post || post.incomplete || !post.slides || !post.slides.length) {
        post = await resolvePost(code, kind);
        if (post) {
          ingestPosts([post]);
          post = postCache.get(code) || post;
        }
      }
      if (!post || !post.slides || !post.slides.length) throw new Error('Mídia não encontrada.');
      if (!post.username || !post.takenAt) {
        post = Object.assign({}, post, {
          username: post.username || usernameHintFromLocation(),
          takenAt: post.takenAt || Math.floor(Date.now() / 1000)
        });
      }
      let folder = '';
      let firstName = '';
      let count = 0;
      for (let i = 0; i < post.slides.length; i++) {
        const slide = post.slides[i];
        const filename = Utils.buildDownloadPath({
          settings: settings, post: post, slide: slide, index: i, total: post.slides.length, url: slide.url
        });
        if (!folder) folder = folderOf(filename);
        if (!firstName) firstName = filename;
        const res = await sendDownload(slide.url, filename);
        if (!res.ok) throw new Error(res.error || 'Falha ao iniciar download.');
        count++;
        if (i < post.slides.length - 1) await sleep(80);
      }
      if (btn) setBtnState(btn, 'done');
      showToast(count === 1
        ? 'Salvo em Downloads/' + firstName + '.'
        : count + ' arquivos salvos em Downloads/' + folder + '.', 'success');
    } catch (err) {
      if (btn) setBtnState(btn, 'err');
      showToast((err && err.message) || 'Erro ao baixar.', 'error');
    } finally {
      if (btn) {
        delete btn.dataset.igdlBusy;
        setTimeout(function () {
          if (btn && btn.isConnected && !btn.classList.contains('igdl-busy')) setBtnState(btn, 'idle');
        }, 2400);
      }
    }
  }

  function canonicalUrl(url) {
    try {
      const u = new URL(String(url), location.href);
      return u.origin + u.pathname;
    } catch (_) {
      return String(url || '').split('?')[0];
    }
  }

  function getActivePostRoot() {
    const dialog = findVisibleDialog();
    if (dialog) return dialog;
    const article = document.querySelector('main article') || document.querySelector('article');
    if (article) return article;
    return document.querySelector('main') || document;
  }

  function getClipBounds(el) {
    const bounds = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    let node = el.parentElement;
    let guard = 0;
    while (node && node !== document.documentElement && guard < 40) {
      guard++;
      let cs;
      try { cs = getComputedStyle(node); } catch (_) { break; }
      const ox = cs.overflowX;
      const oy = cs.overflowY;
      const clipX = ox === 'hidden' || ox === 'clip' || ox === 'scroll' || ox === 'auto';
      const clipY = oy === 'hidden' || oy === 'clip' || oy === 'scroll' || oy === 'auto';
      if (clipX || clipY) {
        const nr = node.getBoundingClientRect();
        if (clipX) {
          bounds.left = Math.max(bounds.left, nr.left);
          bounds.right = Math.min(bounds.right, nr.right);
        }
        if (clipY) {
          bounds.top = Math.max(bounds.top, nr.top);
          bounds.bottom = Math.min(bounds.bottom, nr.bottom);
        }
        if (bounds.right <= bounds.left || bounds.bottom <= bounds.top) return null;
      }
      node = node.parentElement;
    }
    return bounds;
  }

  function extractCurrentVisibleMedia(root) {
    root = root || getActivePostRoot();
    if (!root) return null;
    let best = null;
    let bestScore = -1;
    for (const el of root.querySelectorAll('video, img')) {
      try {
        if (el.closest && el.closest('[aria-hidden="true"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 150 || r.height < 150) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
        // Respect overflow clipping of carousel containers: off-screen slides that are
        // clipped by the carousel wrapper must not be considered visible.
        const clip = getClipBounds(el);
        if (!clip) continue;
        const visLeft = Math.max(r.left, clip.left);
        const visTop = Math.max(r.top, clip.top);
        const visRight = Math.min(r.right, clip.right);
        const visBottom = Math.min(r.bottom, clip.bottom);
        const interW = Math.max(0, visRight - visLeft);
        const interH = Math.max(0, visBottom - visTop);
        if (interW <= 0 || interH <= 0) continue;
        const ratio = (interW * interH) / (r.width * r.height);
        if (ratio < 0.35) continue;
        let score = r.width * r.height * ratio;
        if (el.tagName === 'VIDEO') score *= 1.6;
        let type = '';
        let url = '';
        if (el.tagName === 'VIDEO') {
          url = el.currentSrc || el.src || (el.querySelector('source') ? el.querySelector('source').src : '');
          type = 'video';
          if (!/^https?:\/\//i.test(url || '')) continue;
        } else {
          if ((el.naturalWidth && el.naturalWidth < 250) || (r.width < 180 && r.height < 180)) continue;
          url = pickBestImgUrl(el);
          type = 'image';
          if (!/^https?:\/\//i.test(url || '')) continue;
        }
        if (score > bestScore) {
          bestScore = score;
          best = {
            slide: { type: type, url: url, width: Math.round(r.width), height: Math.round(r.height), id: null },
            element: el,
            visibleRect: {
              left: visLeft, top: visTop, right: visRight, bottom: visBottom,
              width: visRight - visLeft, height: visBottom - visTop
            }
          };
        }
      } catch (_) { /* ignore */ }
    }
    return best;
  }

  async function downloadCurrentSlideOfPost(code, kind, btn, rootOverride) {
    if (!code) return;
    if (btn && btn.dataset.igdlBusy === '1') return;
    if (btn) {
      btn.dataset.igdlBusy = '1';
      setBtnState(btn, 'busy');
    }
    try {
      await refreshSettingsFromStorage();
      const domMedia = extractCurrentVisibleMedia(rootOverride || getActivePostRoot());
      let post = postCache.get(code) || null;
      if (!post || post.incomplete || !post.slides || !post.slides.length) {
        try {
          const fresh = await resolvePost(code, kind || 'p');
          if (fresh) {
            ingestPosts([fresh]);
            post = postCache.get(code) || fresh;
          }
        } catch (_) { /* can still use the visible media element */ }
      }
      let slide = domMedia ? domMedia.slide : null;
      let index = 0;
      if (post && post.slides && post.slides.length) {
        if (domMedia) {
          const domCanon = canonicalUrl(domMedia.slide.url);
          const domIdent = urlIdentity(domMedia.slide.url);
          const matchIdx = post.slides.findIndex(function (s) {
            return canonicalUrl(s.url) === domCanon || urlIdentity(s.url) === domIdent;
          });
          if (matchIdx !== -1) {
            slide = post.slides[matchIdx];
            index = matchIdx;
          } else if (post.slides.length === 1) {
            slide = post.slides[0];
            index = 0;
          }
          // If the cached post has several slides and the DOM URL did not match any of them,
          // keep the DOM media itself (it is the slide currently visible in the carousel).
        } else {
          slide = post.slides[0];
          index = 0;
        }
      }
      if (!slide) throw new Error('Não encontrei a mídia atual deste post.');
      const username = (post && post.username) || usernameHintFromLocation() || null;
      const postMeta = {
        code: (post && post.code) || code,
        username: username,
        takenAt: (post && post.takenAt) || slide.takenAt || Math.floor(Date.now() / 1000),
        caption: null,
        incomplete: false,
        slides: [slide]
      };
      const totalSlides = post && Array.isArray(post.slides) && post.slides.length ? post.slides.length : 1;
      const filename = Utils.buildDownloadPath({
        settings: settings, post: postMeta, slide: slide, index: index, total: totalSlides, url: slide.url
      });
      const res = await sendDownload(slide.url, filename);
      if (!res.ok) throw new Error(res.error || 'Falha ao iniciar download.');
      if (btn) setBtnState(btn, 'done');
      showToast('Salvo em Downloads/' + filename + '.', 'success');
    } catch (err) {
      if (btn) setBtnState(btn, 'err');
      showToast((err && err.message) || 'Erro ao baixar a mídia atual.', 'error');
    } finally {
      if (btn) {
        delete btn.dataset.igdlBusy;
        setTimeout(function () {
          if (btn && btn.isConnected && !btn.classList.contains('igdl-busy')) setBtnState(btn, 'idle');
        }, 2400);
      }
    }
  }

  function storySlideFromElement(el) {
    if (!el || !el.tagName) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 180 || rect.height < 180) return null;
    if (el.tagName === 'VIDEO') {
      const url = el.currentSrc || el.src || (el.querySelector('source') ? el.querySelector('source').src : '');
      if (!/^https?:\/\//i.test(url || '')) return null;
      return { type: 'video', url: url, width: Math.round(rect.width), height: Math.round(rect.height), id: null };
    }
    if (el.tagName === 'IMG') {
      if (el.naturalWidth && el.naturalWidth < 250) return null;
      const url = pickBestImgUrl(el);
      if (!/^https?:\/\//i.test(url || '')) return null;
      if (!/(cdninstagram\.com|fbcdn\.net)/i.test(url)) return null;
      return { type: 'image', url: url, width: Math.round(rect.width), height: Math.round(rect.height), id: null };
    }
    return null;
  }

  function extractCurrentStorySlide() {
    let best = null;
    let bestScore = 0;
    const consider = function (el, bonus) {
      try {
        if (!el || (el.closest && el.closest('#igdl-host'))) return;
        const slide = storySlideFromElement(el);
        if (!slide) return;
        const r = el.getBoundingClientRect();
        const area = r.width * r.height;
        const score = area * (slide.type === 'video' ? 1.5 : 1) * (bonus || 1);
        if (score > bestScore) {
          bestScore = score;
          best = slide;
        }
      } catch (_) { /* ignore */ }
    };
    try {
      const stack = document.elementsFromPoint(Math.floor(window.innerWidth / 2), Math.floor(window.innerHeight / 2));
      for (const el of stack) {
        if (el && (el.tagName === 'VIDEO' || el.tagName === 'IMG')) consider(el, 1.15);
      }
    } catch (_) { /* ignore */ }
    try {
      for (const el of document.querySelectorAll('video, img')) {
        if (isElementVisible(el)) consider(el, 1);
      }
    } catch (_) { /* ignore */ }
    return best;
  }

  async function downloadCurrentStory(btn) {
    if (storyBusy) return;
    const ctx = getContext();
    if (ctx.type !== 'story') {
      showToast('Abra um story ou destaque primeiro.', 'error');
      return;
    }
    storyBusy = true;
    if (btn) {
      btn.dataset.igdlBusy = '1';
      setBtnState(btn, 'busy');
    }
    try {
      await refreshSettingsFromStorage();
      let slide = findStorySlideInCache(ctx);
      if (!slide) slide = extractCurrentStorySlide();
      if (!slide && ctx.storyId) slide = await resolveStorySlideById(ctx.storyId);
      if (!slide) throw userError('Não encontrei a mídia do story aberto. Avance o story e tente de novo.');
      const bundle = findStoryBundle(ctx);
      const username = ctx.username || (bundle && bundle.username) || null;
      let takenAt = Number(slide.takenAt);
      if (takenAt > 1e12) takenAt = Math.floor(takenAt / 1000);
      if (!isFinite(takenAt) || takenAt <= 0) takenAt = Math.floor(Date.now() / 1000);
      takenAt = Math.floor(takenAt);
      const baseCode = 'story_' + Utils.sanitizeSegment(username || ctx.highlightId || 'item', 'item', 40) + '_' + takenAt;
      let code = baseCode;
      let codeSuffix = 2;
      while (usedStoryCodes.has(code)) code = baseCode + '_' + (codeSuffix++);
      const post = {
        code: code,
        username: username,
        takenAt: takenAt,
        caption: null,
        incomplete: false,
        slides: [slide]
      };
      const storySettings = Object.assign({}, settings);
      if (!storySettings.template || storySettings.template === Utils.DEFAULT_SETTINGS.template) {
        storySettings.template = '{shortcode}';
      }
      const filename = Utils.buildDownloadPath({
        settings: storySettings, post: post, slide: slide, index: 0, total: 1, url: slide.url
      });
      const res = await sendDownload(slide.url, filename);
      if (!res.ok) throw new Error(res.error || 'Falha ao baixar.');
      usedStoryCodes.add(code);
      if (btn) setBtnState(btn, 'done');
      showToast('Story salvo em Downloads/' + filename + '.', 'success');
    } catch (err) {
      if (btn) setBtnState(btn, 'err');
      showToast((err && err.message) || 'Erro ao baixar story.', 'error');
    } finally {
      storyBusy = false;
      if (btn) {
        delete btn.dataset.igdlBusy;
        setTimeout(function () {
          if (btn && btn.isConnected && !btn.classList.contains('igdl-busy')) setBtnState(btn, 'idle');
        }, 2400);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Overlay buttons in the page (feed / grid / modal / story controls)
  // -------------------------------------------------------------------------
  function findPausePlayControl() {
    const candidates = document.querySelectorAll('button, [role="button"]');
    let fallback = null;
    for (const el of candidates) {
      try {
        if (!isElementVisible(el)) continue;
        if (el.closest && el.closest('#igdl-host')) continue;
        const labels = [];
        if (el.getAttribute('aria-label')) labels.push(el.getAttribute('aria-label'));
        if (el.getAttribute('title')) labels.push(el.getAttribute('title'));
        for (const s of el.querySelectorAll('svg[aria-label], [aria-label]')) {
          const l = s.getAttribute('aria-label');
          if (l) labels.push(l);
        }
        const text = labels.join(' ').trim();
        if (!text) continue;
        if (/\b(pausar|reproduzir|pause|play|reproducir|reanudar|resume)\b/i.test(text)) {
          if (/^(pausar|reproduzir|pause|play)$/i.test(text)) return el;
          if (!fallback) fallback = el;
        }
      } catch (_) { /* ignore */ }
    }
    return fallback;
  }

  function injectStoryControlButton() {
    const isStoryPath = /^\/stories\//.test(location.pathname || '');
    if (!isStoryPath) {
      if (storyButtonEl) {
        try { storyButtonEl.remove(); } catch (_) { /* ignore */ }
        storyButtonEl = null;
        storyButtonAnchor = null;
      }
      document.querySelectorAll('.igdl-story-btn').forEach(function (el) { el.remove(); });
      return;
    }
    const pauseBtn = findPausePlayControl();
    if (!pauseBtn || !pauseBtn.parentElement) return;
    if (storyButtonEl && storyButtonEl.isConnected && storyButtonAnchor === pauseBtn) return;

    if (storyButtonEl && storyButtonEl.isConnected) {
      try { storyButtonEl.remove(); } catch (_) { /* ignore */ }
    }
    document.querySelectorAll('.igdl-story-btn').forEach(function (el) { el.remove(); });

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'igdl-story-btn';
    btn.title = 'Baixar story';
    btn.setAttribute('aria-label', 'Baixar story');
    btn.innerHTML = ICON_DOWNLOAD;
    btn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('mousedown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (btn.dataset.igdlBusy === '1') return;
      downloadCurrentStory(btn);
    }, true);
    pauseBtn.insertAdjacentElement('afterend', btn);
    storyButtonAnchor = pauseBtn;
    storyButtonEl = btn;
  }

  function findGridAnchorFromEvent(target) {
    if (!target || !target.closest) return null;
    const anchor = target.closest('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]');
    if (!anchor) return null;
    if (!anchor.closest('main')) return null;
    if (anchor.closest('[role="dialog"]') || anchor.closest('article')) return null;
    if (!anchor.querySelector('img, video')) return null;
    const parsed = Utils.parsePostHref(anchor.getAttribute('href'));
    if (!parsed) return null;
    return { anchor: anchor, parsed: parsed };
  }

  function showHoverDownloadButton(anchor, parsed) {
    if (!ui.hoverBtn || !settings.showButtons) return;
    clearTimeout(hoverHideTimer);
    const r = anchor.getBoundingClientRect();
    if (r.width < 40 || r.height < 40 || r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) {
      hideHoverDownloadButton(true);
      return;
    }
    hoverAnchor = anchor;
    if (ui.hoverBtn.dataset.shortcode !== parsed.shortcode && !ui.hoverBtn.classList.contains('igdl-busy')) {
      setBtnState(ui.hoverBtn, 'idle');
      ui.hoverBtn.dataset.igdlBusy = '';
    }
    ui.hoverBtn.dataset.shortcode = parsed.shortcode;
    ui.hoverBtn.dataset.kind = parsed.kind;
    ui.hoverBtn.hidden = false;
    const size = 32;
    const left = Math.min(Math.max(8, r.right - size - 8), window.innerWidth - size - 8);
    const top = Math.min(Math.max(8, r.top + 8), window.innerHeight - size - 8);
    ui.hoverBtn.style.left = Math.round(left) + 'px';
    ui.hoverBtn.style.top = Math.round(top) + 'px';
  }

  function hideHoverDownloadButton(immediate) {
    clearTimeout(hoverHideTimer);
    if (!ui.hoverBtn) return;
    const doHide = function () {
      if (!ui.hoverBtn) return;
      ui.hoverBtn.hidden = true;
      hoverAnchor = null;
      if (!ui.hoverBtn.classList.contains('igdl-busy')) setBtnState(ui.hoverBtn, 'idle');
    };
    if (immediate) {
      doHide();
    } else {
      hoverHideTimer = setTimeout(doHide, 200);
    }
  }

  function setupHoverDownloadButton() {
    if (!ui.hoverBtn) return;
    const btn = ui.hoverBtn;
    document.addEventListener('pointerover', function (e) {
      if (!settings.showButtons) {
        if (!btn.hidden) hideHoverDownloadButton(true);
        return;
      }
      const path = e.composedPath ? e.composedPath() : [];
      if (path.indexOf(btn) !== -1) {
        clearTimeout(hoverHideTimer);
        return;
      }
      if (path.indexOf(panelHost) !== -1) {
        hideHoverDownloadButton();
        return;
      }
      const hit = findGridAnchorFromEvent(e.target);
      if (hit) showHoverDownloadButton(hit.anchor, hit.parsed);
      else if (!btn.hidden && hoverAnchor) hideHoverDownloadButton();
    }, true);
    btn.addEventListener('pointerenter', function () { clearTimeout(hoverHideTimer); });
    btn.addEventListener('pointerleave', function () { hideHoverDownloadButton(); });
    btn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('mousedown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const code = btn.dataset.shortcode;
      const kind = btn.dataset.kind || 'p';
      if (!code) return;
      quickDownloadPost(code, kind, btn);
    }, true);
    window.addEventListener('scroll', function () {
      if (!btn.hidden && !btn.classList.contains('igdl-busy')) hideHoverDownloadButton(true);
    }, true);
    window.addEventListener('resize', function () { hideHoverDownloadButton(true); });
  }

  function setupMediaButton() {
    if (!ui.mediaBtn) return;
    const btn = ui.mediaBtn;
    btn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('mousedown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const code = btn.dataset.shortcode;
      if (!code || btn.dataset.igdlBusy === '1') return;
      downloadCurrentSlideOfPost(code, btn.dataset.kind || 'p', btn);
    }, true);
  }

  function setupSaveOverlayButton() {
    if (!ui.saveBtn) return;
    const btn = ui.saveBtn;
    btn.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('mousedown', function (ev) { ev.stopPropagation(); }, true);
    btn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const code = btn.dataset.shortcode;
      if (!code || btn.dataset.igdlBusy === '1') return;
      quickDownloadPost(code, btn.dataset.kind || 'p', btn);
    }, true);
  }

  function findSaveButton(root) {
    if (!root) return null;
    const candidates = root.querySelectorAll('button, [role="button"]');
    for (const el of candidates) {
      try {
        if (el.closest && el.closest('#igdl-host')) continue;
        if (el.classList && el.classList.contains('igdl-save-btn')) continue;
        if (!isElementVisible(el)) continue;
        const labels = [];
        if (el.getAttribute('aria-label')) labels.push(el.getAttribute('aria-label'));
        if (el.getAttribute('title')) labels.push(el.getAttribute('title'));
        for (const s of el.querySelectorAll('[aria-label], title')) {
          const l = s.getAttribute('aria-label') || s.textContent;
          if (l) labels.push(l);
        }
        const text = labels.join(' ').trim();
        if (/\b(salvar|save|guardar)\b/i.test(text)) return el;
      } catch (_) { /* ignore */ }
    }
    try {
      const svgs = root.querySelectorAll('svg[aria-label]');
      for (const s of svgs) {
        const l = s.getAttribute('aria-label') || '';
        if (/\b(salvar|save|guardar)\b/i.test(l)) {
          const btn = s.closest('button, [role="button"]') || s.parentElement;
          if (btn) return btn;
        }
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  function hideFeedOverlays() {
    for (const entry of feedOverlays.values()) {
      try { entry.mediaBtn.remove(); } catch (_) { /* ignore */ }
      try { entry.saveBtn.remove(); } catch (_) { /* ignore */ }
    }
    feedOverlays.clear();
  }

  function createFeedOverlayButtons(article, shortcode, kind) {
    const mediaBtn = document.createElement('button');
    mediaBtn.type = 'button';
    mediaBtn.className = 'igdl-overlay-btn igdl-feed-media-btn';
    mediaBtn.hidden = true;
    mediaBtn.title = 'Baixar esta foto';
    mediaBtn.setAttribute('aria-label', 'Baixar esta foto');
    mediaBtn.innerHTML = ICON_DOWNLOAD;

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'igdl-save-overlay-btn igdl-feed-save-btn';
    saveBtn.hidden = true;
    saveBtn.title = 'Baixar todas as mídias';
    saveBtn.setAttribute('aria-label', 'Baixar todas as mídias');
    saveBtn.innerHTML = ICON_DOWNLOAD;

    const stopProps = function (ev) { ev.stopPropagation(); };
    mediaBtn.addEventListener('pointerdown', stopProps, true);
    mediaBtn.addEventListener('mousedown', stopProps, true);
    mediaBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const code = mediaBtn.dataset.shortcode || shortcode;
      if (!code || mediaBtn.dataset.igdlBusy === '1') return;
      downloadCurrentSlideOfPost(code, mediaBtn.dataset.kind || kind, mediaBtn, article);
    }, true);

    saveBtn.addEventListener('pointerdown', stopProps, true);
    saveBtn.addEventListener('mousedown', stopProps, true);
    saveBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      const code = saveBtn.dataset.shortcode || shortcode;
      if (!code || saveBtn.dataset.igdlBusy === '1') return;
      quickDownloadPost(code, saveBtn.dataset.kind || kind, saveBtn);
    }, true);

    shadowRoot.appendChild(mediaBtn);
    shadowRoot.appendChild(saveBtn);
    return { mediaBtn: mediaBtn, saveBtn: saveBtn };
  }

  function updateFeedOverlays(ctx) {
    if (!shadowRoot) return;
    if (!settings.showButtons || ctx.type === 'post' || findVisibleDialog()) {
      if (feedOverlays.size) hideFeedOverlays();
      return;
    }
    const articles = document.querySelectorAll('article');
    const seen = new Set();

    for (const article of articles) {
      if (article.closest('[role="dialog"]')) continue;
      let parsed = null;
      const link = article.querySelector('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]');
      if (link) parsed = Utils.parsePostHref(link.getAttribute('href'));
      if (!parsed) {
        const probe = extractCurrentVisibleMedia(article);
        if (probe && probe.slide && probe.slide.url) {
          const canon = canonicalUrl(probe.slide.url);
          const ident = urlIdentity(probe.slide.url);
          for (const entry of postCache) {
            const post = entry[1];
            if (!post || !Array.isArray(post.slides)) continue;
            if (post.slides.some(function (s) { return canonicalUrl(s.url) === canon || urlIdentity(s.url) === ident; })) {
              parsed = { shortcode: entry[0], kind: 'p' };
              break;
            }
          }
        }
      }
      if (!parsed) continue;
      seen.add(article);

      let entry = feedOverlays.get(article);
      if (!entry || !entry.mediaBtn.isConnected) {
        if (entry) {
          try { entry.mediaBtn.remove(); } catch (_) { /* ignore */ }
          try { entry.saveBtn.remove(); } catch (_) { /* ignore */ }
        }
        entry = createFeedOverlayButtons(article, parsed.shortcode, parsed.kind);
        feedOverlays.set(article, entry);
      }
      entry.mediaBtn.dataset.shortcode = parsed.shortcode;
      entry.mediaBtn.dataset.kind = parsed.kind;
      entry.saveBtn.dataset.shortcode = parsed.shortcode;
      entry.saveBtn.dataset.kind = parsed.kind;

      const ar = article.getBoundingClientRect();
      if (ar.bottom <= 0 || ar.top >= window.innerHeight) {
        entry.mediaBtn.hidden = true;
        entry.saveBtn.hidden = true;
        continue;
      }

      // corner button on the media (downloads only the current carousel item/media)
      const media = extractCurrentVisibleMedia(article);
      let mediaShown = false;
      if (media && media.element) {
        const mr = media.visibleRect || media.element.getBoundingClientRect();
        if (mr.width >= 60 && mr.height >= 60 &&
          mr.bottom > 0 && mr.right > 0 && mr.top < window.innerHeight && mr.left < window.innerWidth) {
          const size = 30;
          const left = Math.max(8, Math.min(mr.right - size - 10, window.innerWidth - size - 8));
          const top = Math.max(8, Math.min(mr.top + 10, window.innerHeight - size - 8));
          entry.mediaBtn.style.width = size + 'px';
          entry.mediaBtn.style.height = size + 'px';
          entry.mediaBtn.style.left = Math.round(left) + 'px';
          entry.mediaBtn.style.top = Math.round(top) + 'px';
          const label = media.slide && media.slide.type === 'video' ? 'Baixar este vídeo' : 'Baixar esta foto';
          entry.mediaBtn.title = label;
          entry.mediaBtn.setAttribute('aria-label', label);
          entry.mediaBtn.hidden = false;
          mediaShown = true;
        }
      }
      if (!mediaShown) entry.mediaBtn.hidden = true;

      // button beside the post's own "Salvar/Save" icon (downloads all media of the post)
      const igSave = findSaveButton(article);
      let saveShown = false;
      if (igSave) {
        const sr = igSave.getBoundingClientRect();
        if (sr.width >= 8 && sr.height >= 8 &&
          sr.bottom > 0 && sr.right > 0 && sr.top < window.innerHeight && sr.left < window.innerWidth) {
          const svg = igSave.querySelector('svg');
          const svgRect = svg ? svg.getBoundingClientRect() : null;
          const iconSize = svgRect && svgRect.width >= 10 && svgRect.width <= 40 ? Math.round(svgRect.width) : 24;
          let color = '';
          try {
            color = getComputedStyle(igSave).color;
            if (svg) {
              const fill = getComputedStyle(svg).fill;
              if (fill && fill !== 'none' && fill !== 'rgba(0, 0, 0, 0)') color = fill;
            }
          } catch (_) { /* ignore */ }
          const size = Math.min(48, Math.max(20, Math.round(Math.max(sr.width, iconSize))));
          entry.saveBtn.style.width = size + 'px';
          entry.saveBtn.style.height = size + 'px';
          entry.saveBtn.style.setProperty('--igdl-icon-size', iconSize + 'px');
          if (color) entry.saveBtn.style.color = color;
          entry.saveBtn.hidden = false;
          const br = entry.saveBtn.getBoundingClientRect();
          const gap = 6;
          let left = sr.left - br.width - gap;
          if (left < 4) left = sr.right + gap;
          if (left + br.width > window.innerWidth - 4) {
            left = Math.max(4, sr.left - br.width - gap);
          }
          const top = Math.max(4, Math.min(sr.top + (sr.height - br.height) / 2, window.innerHeight - br.height - 4));
          entry.saveBtn.style.left = Math.round(left) + 'px';
          entry.saveBtn.style.top = Math.round(top) + 'px';
          entry.saveBtn.title = 'Baixar todas as mídias';
          entry.saveBtn.setAttribute('aria-label', 'Baixar todas as mídias');
          saveShown = true;
        }
      }
      if (!saveShown) entry.saveBtn.hidden = true;
    }

    for (const pair of Array.from(feedOverlays.entries())) {
      const article = pair[0];
      const entry = pair[1];
      if (!seen.has(article) || !article.isConnected) {
        try { entry.mediaBtn.remove(); } catch (_) { /* ignore */ }
        try { entry.saveBtn.remove(); } catch (_) { /* ignore */ }
        feedOverlays.delete(article);
      }
    }
  }

  function updateOverlayButtons(ctx) {
    if (!ui.mediaBtn || !ui.saveBtn) return;
    ctx = ctx || getContext();
    const isPost = ctx.type === 'post';
    const show = Boolean(settings.showButtons);

    // 1) Small download button in the top corner of the opened photo/video (downloads only the current media)
    if (!isPost || !show) {
      ui.mediaBtn.hidden = true;
    } else {
      const root = getActivePostRoot();
      const media = extractCurrentVisibleMedia(root);
      const rect = media && (media.visibleRect || media.element.getBoundingClientRect());
      if (!rect || rect.width < 60 || rect.height < 60 ||
        rect.bottom <= 0 || rect.right <= 0 || rect.top >= window.innerHeight || rect.left >= window.innerWidth) {
        ui.mediaBtn.hidden = true;
      } else {
        const size = 32;
        const left = Math.max(8, Math.min(rect.right - size - 10, window.innerWidth - size - 8));
        const top = Math.max(8, Math.min(rect.top + 10, window.innerHeight - size - 8));
        ui.mediaBtn.hidden = false;
        ui.mediaBtn.style.left = Math.round(left) + 'px';
        ui.mediaBtn.style.top = Math.round(top) + 'px';
        ui.mediaBtn.dataset.shortcode = ctx.shortcode;
        ui.mediaBtn.dataset.kind = ctx.kind || 'p';
        const label = media && media.slide && media.slide.type === 'video' ? 'Baixar este vídeo' : 'Baixar esta foto';
        ui.mediaBtn.title = label;
        ui.mediaBtn.setAttribute('aria-label', label);
      }
    }

    // 2) Overlay button placed right beside the Instagram "Salvar/Save" icon (downloads the whole post/carousel)
    if (!isPost || !show) {
      ui.saveBtn.hidden = true;
    } else {
      const dialog = findVisibleDialog();
      const root = dialog || document.querySelector('main') || document;
      const igSave = findSaveButton(root);
      if (!igSave) {
        ui.saveBtn.hidden = true;
      } else {
        const r = igSave.getBoundingClientRect();
        if (r.width < 8 || r.height < 8 ||
          r.bottom <= 0 || r.right <= 0 || r.top >= window.innerHeight || r.left >= window.innerWidth) {
          ui.saveBtn.hidden = true;
        } else {
          const svg = igSave.querySelector('svg');
          const svgRect = svg ? svg.getBoundingClientRect() : null;
          const iconSize = svgRect && svgRect.width >= 10 && svgRect.width <= 40 ? Math.round(svgRect.width) : 24;
          let color = '';
          try {
            color = getComputedStyle(igSave).color;
            if (svg) {
              const fill = getComputedStyle(svg).fill;
              if (fill && fill !== 'none' && fill !== 'rgba(0, 0, 0, 0)') color = fill;
            }
          } catch (_) { /* ignore */ }
          const size = Math.min(48, Math.max(20, Math.round(Math.max(r.width, iconSize))));
          ui.saveBtn.style.width = size + 'px';
          ui.saveBtn.style.height = size + 'px';
          ui.saveBtn.style.setProperty('--igdl-icon-size', iconSize + 'px');
          if (color) ui.saveBtn.style.color = color;
          ui.saveBtn.dataset.shortcode = ctx.shortcode;
          ui.saveBtn.dataset.kind = ctx.kind || 'p';
          ui.saveBtn.hidden = false;
          const btnRect = ui.saveBtn.getBoundingClientRect();
          const gap = 6;
          let left = r.left - btnRect.width - gap;
          if (left < 4) left = r.right + gap;
          if (left + btnRect.width > window.innerWidth - 4) {
            left = Math.max(4, r.left - btnRect.width - gap);
          }
          const top = Math.max(4, Math.min(r.top + (r.height - btnRect.height) / 2, window.innerHeight - btnRect.height - 4));
          ui.saveBtn.style.left = Math.round(left) + 'px';
          ui.saveBtn.style.top = Math.round(top) + 'px';
          ui.saveBtn.title = 'Baixar todas as mídias';
          ui.saveBtn.setAttribute('aria-label', 'Baixar todas as mídias');
        }
      }
    }

    // 3) Feed posts: corner button (current media) + button beside each post's Salvar/Save icon (all media)
    updateFeedOverlays(ctx);
  }

  function scanOverlayTargets() {
    if (!document.body) return;

    // Download button beside the pause/play control inside stories
    try { injectStoryControlButton(); } catch (_) { /* ignore */ }

    // Remove legacy injected elements from older versions (never used anymore)
    document.querySelectorAll('.igdl-grid-btn, .igdl-inline-btn, .igdl-save-btn').forEach(function (el) { el.remove(); });
    if (!settings.showButtons) {
      document.querySelectorAll('[data-igdl-bound]').forEach(function (el) { delete el.dataset.igdlBound; });
      document.querySelectorAll('[data-igdl-mode]').forEach(function (el) { delete el.dataset.igdlMode; });
      if (ui.hoverBtn) hideHoverDownloadButton(true);
    }

    try { updateOverlayButtons(); } catch (_) { /* ignore */ }
  }

  function scheduleOverlayScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    setTimeout(function () {
      scanScheduled = false;
      scanOverlayTargets();
    }, 320);
  }

  function startOverlayScanner() {
    if (overlayObserver) return;
    try {
      overlayObserver = new MutationObserver(scheduleOverlayScan);
      overlayObserver.observe(document.body, { childList: true, subtree: true });
    } catch (_) { /* ignore */ }
    setInterval(scheduleOverlayScan, 1700);
    window.addEventListener('resize', scheduleOverlayScan, { passive: true });
    window.addEventListener('scroll', function () {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(function () {
        scrollRaf = null;
        if (!document.body) return;
        try { updateOverlayButtons(); } catch (_) { /* ignore */ }
      });
    }, { passive: true, capture: true });
    scanOverlayTargets();
  }

  // -------------------------------------------------------------------------
  // Panel UI (shadow DOM)
  // -------------------------------------------------------------------------
  const PANEL_CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.igdl-root {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px; line-height: 1.4; color: #f4f4f6; -webkit-font-smoothing: antialiased;
  display: flex; flex-direction: column; align-items: flex-end; gap: 10px;
}
.igdl-root[data-open="true"] .igdl-pill { display: none; }
.igdl-root[data-open="false"] .igdl-panel { display: none; }
.igdl-pill {
  display: inline-flex; align-items: center; justify-content: center; padding: 0;
  width: 34px; height: 34px; border-radius: 50%; border: 1px solid rgba(255,255,255,.16);
  background: #2e2f37; color: #fff; cursor: pointer; box-shadow: 0 6px 18px rgba(0,0,0,.35); font: inherit;
  transition: transform .15s ease, border-color .15s ease, background .15s ease;
}
.igdl-pill:hover { background: #3a3b45; border-color: rgba(255,255,255,.28); transform: translateY(-1px); }
.igdl-logo {
  width: 26px; height: 26px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
  background: #2e2f37; color: #fff; flex: 0 0 auto;
}
.igdl-logo svg { width: 16px; height: 16px; display: block; }
.igdl-logo-lg { width: 34px; height: 34px; border-radius: 11px; }
.igdl-logo-lg svg { width: 20px; height: 20px; }
.igdl-pill .igdl-logo { width: 100%; height: 100%; border-radius: 50%; background: transparent; }
.igdl-pill .igdl-logo svg { width: 17px; height: 17px; }
.igdl-panel {
  width: min(310px, calc(100vw - 32px)); max-height: min(82vh, 760px); display: flex; flex-direction: column;
  background: rgba(16,17,24,.975); border: 1px solid rgba(255,255,255,.11); border-radius: 18px;
  box-shadow: 0 24px 64px rgba(0,0,0,.58), 0 0 0 1px rgba(0,0,0,.4); overflow: hidden;
  backdrop-filter: blur(18px); animation: igdl-pop .16s ease-out;
}
@keyframes igdl-pop { from { opacity: 0; transform: translateY(6px) scale(.985); } to { opacity: 1; transform: none; } }
.igdl-header {
  display: flex; align-items: center; justify-content: space-between; padding: 13px 12px 12px 15px;
  border-bottom: 1px solid rgba(255,255,255,.07); background: linear-gradient(180deg, rgba(255,255,255,.045), transparent);
}
.igdl-brand { display: flex; align-items: center; gap: 10px; }
.igdl-title { font-weight: 700; font-size: 14.5px; letter-spacing: -.01em; color: #fff; }
.igdl-subtitle { font-size: 11px; color: #9c9eae; margin-top: 1px; }
.igdl-body {
  overflow-y: auto; padding: 11px; display: flex; flex-direction: column; gap: 9px;
  scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.22) transparent;
}
.igdl-body::-webkit-scrollbar { width: 8px; }
.igdl-body::-webkit-scrollbar-thumb { background: rgba(255,255,255,.18); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box; }
.igdl-section { background: rgba(255,255,255,.045); border: 1px solid rgba(255,255,255,.075); border-radius: 13px; padding: 11px; }
.igdl-field { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: #b9bac8; margin-bottom: 9px; }
.igdl-field small { color: #7f8192; font-size: 10.5px; line-height: 1.35; }
input[type="text"] {
  width: 100%; margin: 0; padding: 8px 9px; background: rgba(4,5,10,.55); border: 1px solid rgba(255,255,255,.13);
  border-radius: 9px; color: #f4f4f6; font: inherit; font-size: 12.5px; line-height: 1.35; outline: none;
  transition: border-color .15s ease, box-shadow .15s ease;
}
input[type="text"]::placeholder { color: #6f7182; }
input[type="text"]:focus { border-color: rgba(238,42,123,.72); box-shadow: 0 0 0 3px rgba(238,42,123,.16); }
.igdl-checks { display: flex; flex-direction: column; gap: 6px; margin-bottom: 9px; }
.igdl-check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #d7d8e2; cursor: pointer; user-select: none; }
.igdl-check input[type="checkbox"] { width: 15px; height: 15px; margin: 0; accent-color: #ee2a7b; cursor: pointer; flex: 0 0 auto; }
.igdl-saved { font-size: 10.5px; color: #7d7f90; transition: color .2s ease; margin-top: 10px; }
.igdl-saved.igdl-saved-flash { color: #7ce0ad; }
.igdl-icon-btn {
  width: 30px; height: 30px; padding: 0; border-radius: 9px; border: 1px solid transparent; background: transparent;
  color: #9d9eac; cursor: pointer; display: inline-flex; align-items: center; justify-content: center;
  transition: background .15s ease, color .15s ease;
}
.igdl-icon-btn:hover { background: rgba(255,255,255,.08); color: #fff; }
.igdl-icon-btn svg { width: 16px; height: 16px; display: block; }
.igdl-toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); max-width: min(430px, calc(100vw - 32px));
  padding: 10px 14px; border-radius: 12px; background: rgba(18,19,27,.97); color: #f2f2f6;
  border: 1px solid rgba(255,255,255,.14); box-shadow: 0 16px 44px rgba(0,0,0,.5);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 12.5px; line-height: 1.4; text-align: center; z-index: 2147483001;
  animation: igdl-toast-in .18s ease-out;
}
.igdl-toast[hidden] { display: none; }
.igdl-toast[data-type="success"] { border-color: rgba(60,200,140,.45); }
.igdl-toast[data-type="error"] { border-color: rgba(230,90,110,.55); color: #ffd7dd; background: rgba(38,18,23,.97); }
@keyframes igdl-toast-in { from { opacity: 0; transform: translate(-50%, 8px); } to { opacity: 1; transform: translate(-50%, 0); } }
@keyframes igdl-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
.igdl-overlay-btn {
  position: fixed; z-index: 2147483003; width: 30px; height: 30px; padding: 0; margin: 0; border: 0; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.5); color: #fff; cursor: pointer;
  box-shadow: 0 1px 6px rgba(0,0,0,.25); transition: background .15s ease, transform .15s ease;
}
.igdl-overlay-btn[hidden] { display: none; }
.igdl-overlay-btn:hover { background: rgba(0,0,0,.68); }
.igdl-overlay-btn:active { transform: scale(.95); }
.igdl-overlay-btn.igdl-busy svg { animation: igdl-spin .9s linear infinite; }
.igdl-overlay-btn.igdl-done, .igdl-overlay-btn.igdl-err { background: rgba(0,0,0,.62); }
.igdl-overlay-btn svg { width: 16px; height: 16px; display: block; pointer-events: none; }
#igdl-hover-btn { width: 28px; height: 28px; }
#igdl-hover-btn svg { width: 15px; height: 15px; }
#igdl-media-btn { width: 32px; height: 32px; }
#igdl-media-btn svg { width: 17px; height: 17px; }
.igdl-save-overlay-btn {
  position: fixed; z-index: 2147483003; display: flex; align-items: center; justify-content: center;
  padding: 0; margin: 0; border: 0; border-radius: 50%; background: transparent; color: inherit;
  cursor: pointer; line-height: 0; box-sizing: border-box; opacity: .95;
  transition: opacity .15s ease, transform .12s ease;
}
.igdl-save-overlay-btn[hidden] { display: none; }
.igdl-save-overlay-btn:hover { opacity: .6; }
.igdl-save-overlay-btn:active { transform: scale(.94); }
.igdl-save-overlay-btn.igdl-busy { opacity: 1; }
.igdl-save-overlay-btn.igdl-busy svg { animation: igdl-spin .9s linear infinite; }
.igdl-save-overlay-btn.igdl-done, .igdl-save-overlay-btn.igdl-err { opacity: 1; }
.igdl-save-overlay-btn svg { width: var(--igdl-icon-size, 24px); height: var(--igdl-icon-size, 24px); display: block; pointer-events: none; }
`;
  function buildUI() {
    if (panelHost) return;
    panelHost = document.createElement('div');
    panelHost.id = 'igdl-host';
    panelHost.style.cssText = 'all: initial; position: fixed; inset: auto 20px 20px auto; z-index: 2147483000;';
    shadowRoot = panelHost.attachShadow({ mode: 'open' });
    shadowRoot.innerHTML =
      '<style>' + PANEL_CSS + '</style>' +
      '<div class="igdl-root" data-open="false">' +
        '<button class="igdl-pill" type="button" data-action="open-panel" title="Snappy — configurações" aria-label="Snappy — configurações">' +
          '<span class="igdl-logo">' + ICON_DOWNLOAD + '</span>' +
        '</button>' +
        '<section class="igdl-panel" role="dialog" aria-label="Snappy — Configurações">' +
          '<header class="igdl-header">' +
            '<div class="igdl-brand">' +
              '<span class="igdl-logo igdl-logo-lg">' + ICON_DOWNLOAD + '</span>' +
              '<div><div class="igdl-title">Snappy</div><div class="igdl-subtitle">Configurações</div></div>' +
            '</div>' +
            '<button type="button" class="igdl-icon-btn" data-action="close-panel" title="Fechar" aria-label="Fechar">' + ICON_COLLAPSE + '</button>' +
          '</header>' +
          '<div class="igdl-body">' +
            '<div class="igdl-section igdl-settings" id="igdl-settings-panel">' +
              '<label class="igdl-field"><span>Pasta raiz (dentro de Downloads)</span>' +
                '<input type="text" id="igdl-set-root" placeholder="Instagram" autocomplete="off" spellcheck="false"></label>' +
              '<div class="igdl-checks">' +
                '<label class="igdl-check"><input type="checkbox" id="igdl-set-byuser"><span>Separar por usuário</span></label>' +
                '<label class="igdl-check"><input type="checkbox" id="igdl-set-bydate"><span>Separar por data (AAAA-MM)</span></label>' +
                '<label class="igdl-check"><input type="checkbox" id="igdl-set-bytype"><span>Separar por tipo (fotos/vídeos)</span></label>' +
              '</div>' +
              '<label class="igdl-field"><span>Nome do arquivo</span>' +
                '<input type="text" id="igdl-set-template" placeholder="{username}_{date}_{time}" autocomplete="off" spellcheck="false">' +
                '<small>Variáveis: {shortcode} {username} {index} {type} {date} {time} {ext}</small></label>' +
              '<label class="igdl-check"><input type="checkbox" id="igdl-set-buttons"><span>Mostrar botões de download</span></label>' +
              '<div class="igdl-saved" id="igdl-saved-note">Salvo automaticamente</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div class="igdl-toast" id="igdl-toast" hidden></div>' +
      '</div>' +
      '<button type="button" class="igdl-overlay-btn" id="igdl-hover-btn" hidden title="Baixar mídia" aria-label="Baixar mídia">' + ICON_DOWNLOAD + '</button>' +
      '<button type="button" class="igdl-overlay-btn" id="igdl-media-btn" hidden title="Baixar esta foto" aria-label="Baixar esta foto">' + ICON_DOWNLOAD + '</button>' +
      '<button type="button" class="igdl-save-overlay-btn" id="igdl-save-btn" hidden title="Baixar todas as mídias" aria-label="Baixar todas as mídias">' + ICON_DOWNLOAD + '</button>';

    (document.body || document.documentElement).appendChild(panelHost);
    ui.root = shadowRoot.querySelector('.igdl-root');
    ui.toast = shadowRoot.getElementById('igdl-toast');
    ui.hoverBtn = shadowRoot.getElementById('igdl-hover-btn');
    ui.mediaBtn = shadowRoot.getElementById('igdl-media-btn');
    ui.saveBtn = shadowRoot.getElementById('igdl-save-btn');
    setupHoverDownloadButton();
    setupMediaButton();
    setupSaveOverlayButton();

    shadowRoot.addEventListener('click', function (e) {
      const target = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!target) return;
      if (target.dataset.action === 'open-panel') setPanelOpen(true);
      else if (target.dataset.action === 'close-panel') setPanelOpen(false);
    });

    shadowRoot.addEventListener('input', function (e) {
      const t = e.target;
      if (!t) return;
      if (t.closest && t.closest('#igdl-settings-panel')) readSettingsForm();
    });

    shadowRoot.addEventListener('change', function (e) {
      const t = e.target;
      if (!t) return;
      if (t.closest && t.closest('#igdl-settings-panel')) readSettingsForm();
    });
  }

  function populateSettingsForm() {
    if (!shadowRoot) return;
    const setVal = function (id, value) { const el = shadowRoot.getElementById(id); if (el) el.value = value; };
    const setChk = function (id, value) { const el = shadowRoot.getElementById(id); if (el) el.checked = Boolean(value); };
    setVal('igdl-set-root', settings.rootFolder);
    setVal('igdl-set-template', settings.template);
    setChk('igdl-set-byuser', settings.byUser);
    setChk('igdl-set-bydate', settings.byDate);
    setChk('igdl-set-bytype', settings.byType);
    setChk('igdl-set-buttons', settings.showButtons);
  }

  async function refreshSettingsFromStorage() {
    try {
      const stored = await chrome.storage.local.get('igdl_settings');
      if (stored && stored.igdl_settings) {
        const next = Utils.normalizeSettings(stored.igdl_settings);
        if (JSON.stringify(next) !== JSON.stringify(settings)) {
          settings = next;
          if (shadowRoot) populateSettingsForm();
        }
      }
    } catch (_) { /* ignore */ }
  }

  function readSettingsForm() {
    if (!shadowRoot) return;
    const val = function (id) { const el = shadowRoot.getElementById(id); return el ? el.value : ''; };
    const chk = function (id) { const el = shadowRoot.getElementById(id); return el ? el.checked : false; };
    const prevShowButtons = settings.showButtons;
    settings = Utils.normalizeSettings({
      rootFolder: val('igdl-set-root'),
      template: val('igdl-set-template'),
      byUser: chk('igdl-set-byuser'),
      byDate: chk('igdl-set-bydate'),
      byType: chk('igdl-set-bytype'),
      showButtons: chk('igdl-set-buttons')
    });
    // Save immediately (no debounce) so closing the panel/popup right after editing never loses the config.
    try { chrome.storage.local.set({ igdl_settings: settings }); } catch (_) { /* ignore */ }
    const note = shadowRoot.getElementById('igdl-saved-note');
    if (note) {
      note.textContent = 'Salvo automaticamente';
      note.classList.add('igdl-saved-flash');
      clearTimeout(settingsSaveTimer);
      settingsSaveTimer = setTimeout(function () {
        note.classList.remove('igdl-saved-flash');
      }, 700);
    }
    if (prevShowButtons !== settings.showButtons) updateOverlayButtons();
  }

  function setPanelOpen(open) {
    panelOpen = Boolean(open);
    if (ui.root) ui.root.dataset.open = panelOpen ? 'true' : 'false';
    try { sessionStorage.setItem('igdl_panel_open', panelOpen ? '1' : '0'); } catch (_) { /* ignore */ }
    if (panelOpen) {
      populateSettingsForm();
    }
  }

  // -------------------------------------------------------------------------
  // Chrome storage listener
  // -------------------------------------------------------------------------

  try {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local') return;
      if (changes.igdl_settings) {
        const next = Utils.normalizeSettings(changes.igdl_settings.newValue);
        if (JSON.stringify(next) !== JSON.stringify(settings)) {
          settings = next;
          populateSettingsForm();
          scanOverlayTargets();
        }
      }
    });
  } catch (_) { /* ignore */ }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------
  function onDomReady() {
    if (initDone) return;
    initDone = true;
    buildUI();
    parseInitialScripts();
    startOverlayScanner();
    updateOverlayButtons();
    populateSettingsForm();
    setPanelOpen(panelOpen);
    setTimeout(parseInitialScripts, 1800);
    setInterval(function () {
      if (!document.hidden) updateOverlayButtons();
    }, 800);
  }

  async function init() {
    try {
      panelOpen = sessionStorage.getItem('igdl_panel_open') === '1';
    } catch (_) { /* ignore */ }
    try {
      const stored = await chrome.storage.local.get(['igdl_settings', 'igdl_doc_ids']);
      settings = Utils.normalizeSettings(stored.igdl_settings);
      if (Array.isArray(stored.igdl_doc_ids)) {
        knownPostDocIds = stored.igdl_doc_ids.map(String).filter(Boolean).slice(0, 8);
      }
    } catch (_) {
      settings = Utils.normalizeSettings(null);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
    } else {
      onDomReady();
    }
  }

  init();
})();
