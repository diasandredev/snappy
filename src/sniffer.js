(() => {
  'use strict';

  if (window.__igdlSnifferInstalled) return;
  window.__igdlSnifferInstalled = true;

  const Parser = window.IGDLParser;
  if (!Parser) return;

  const sentPosts = new Set();
  const sentStories = new Set();
  let knownDocIds = [];

  function emit(type, payload) {
    try {
      window.postMessage(Object.assign({ __igdlSniffer: true, type: type }, payload), '*');
    } catch (_) { /* ignore */ }
  }

  function signatureOfSlides(slides) {
    return (slides || []).map(function (s) {
      return s.type + ':' + String(s.url || '').split('?')[0];
    }).join(',');
  }

  function processJson(root) {
    try {
      const posts = Parser.extractPosts(root);
      if (posts && posts.length) {
        const fresh = [];
        for (const p of posts) {
          if (!p || !p.code) continue;
          const sig = p.code + '|' + (p.incomplete ? '1' : '0') + '|' + p.slides.length + '|' + signatureOfSlides(p.slides);
          if (sentPosts.has(sig)) continue;
          sentPosts.add(sig);
          fresh.push(p);
        }
        if (sentPosts.size > 4000) sentPosts.clear();
        if (fresh.length) emit('posts', { posts: fresh });
      }

      const bundles = Parser.extractStoryBundles(root);
      if (bundles && bundles.length) {
        const freshBundles = [];
        for (const b of bundles) {
          const sig = (b.id || '') + '|' + (b.username || '') + '|' + b.slides.length + '|' + signatureOfSlides(b.slides);
          if (sentStories.has(sig)) continue;
          sentStories.add(sig);
          freshBundles.push(b);
        }
        if (sentStories.size > 1000) sentStories.clear();
        if (freshBundles.length) emit('stories', { bundles: freshBundles });
      }
    } catch (_) { /* ignore parser errors */ }
  }

  function processText(text) {
    if (!text || typeof text !== 'string' || text.length < 20) return;
    if (!Parser.hasMediaMarker(text)) return;
    let t = text.trim();
    if (t.startsWith('for(;;);')) t = t.slice(8).trim();
    else if (t.startsWith('while(1);')) t = t.slice(9).trim();
    if (!(t.startsWith('{') || t.startsWith('['))) return;
    let json;
    try { json = JSON.parse(t); } catch (_) { return; }
    processJson(json);
  }

  function inspectUrl(url) {
    try {
      const u = new URL(String(url), location.href);
      if (u.protocol !== 'https:') return false;
      if (!/(^|\.)instagram\.com$/i.test(u.hostname)) return false;
      return /\/graphql|\/api\//i.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  function rememberDocId(bodyStr) {
    if (!bodyStr || typeof bodyStr !== 'string') return;
    let docId = null;
    let varsRaw = null;
    try {
      const trimmed = bodyStr.trim();
      if (trimmed.startsWith('{')) {
        const b = JSON.parse(trimmed);
        docId = b.doc_id != null ? b.doc_id : b.docId;
        varsRaw = b.variables;
        if (varsRaw && typeof varsRaw === 'object') varsRaw = JSON.stringify(varsRaw);
      } else {
        const params = new URLSearchParams(bodyStr);
        docId = params.get('doc_id');
        varsRaw = params.get('variables');
      }
    } catch (_) {
      return;
    }
    if (!docId || !varsRaw) return;
    try {
      const vars = JSON.parse(varsRaw);
      if (vars && typeof vars === 'object' && typeof vars.shortcode === 'string' && vars.shortcode) {
        const id = String(docId);
        if (!knownDocIds.includes(id)) {
          knownDocIds.unshift(id);
          knownDocIds = knownDocIds.slice(0, 8);
          emit('doc_ids', { docIds: knownDocIds.slice() });
        }
      }
    } catch (_) { /* ignore */ }
  }

  function extractBodyString(input, init) {
    try {
      if (init && init.body != null) {
        const b = init.body;
        if (typeof b === 'string') return b;
        if (typeof URLSearchParams !== 'undefined' && b instanceof URLSearchParams) return b.toString();
        if (Object.prototype.toString.call(b) === '[object URLSearchParams]' && typeof b.toString === 'function') return b.toString();
        return null;
      }
      if (typeof Request !== 'undefined' && input instanceof Request && input.method && input.method !== 'GET' && input.method !== 'HEAD') {
        try { return input.clone().text(); } catch (_) { return null; }
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  // ---- patch window.fetch -------------------------------------------------
  try {
    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (input, init) {
        let url = '';
        let body = null;
        try {
          if (typeof input === 'string') url = input;
          else if (input && typeof input.url === 'string') url = input.url;
          else if (input && typeof input.toString === 'function') url = String(input);
          const sniffable = inspectUrl(url);
          if (sniffable) body = extractBodyString(input, init);
          else body = null;
          if (sniffable && body && typeof body.then === 'function') {
            body.then((b) => rememberDocId(b)).catch(() => {});
            body = null;
          } else if (sniffable && body) {
            rememberDocId(body);
          }
        } catch (_) { /* ignore */ }

        const promise = origFetch.apply(this, arguments);
        try {
          if (inspectUrl(url)) {
            promise.then((res) => {
              try {
                const ct = res.headers && res.headers.get ? (res.headers.get('content-type') || '') : '';
                if (!/json|graphql|text\/plain/i.test(ct)) return;
                res.clone().text().then((text) => processText(text)).catch(() => {});
              } catch (_) { /* ignore */ }
            }).catch(() => {});
          }
        } catch (_) { /* ignore */ }
        return promise;
      };
    }
  } catch (_) { /* ignore */ }

  // ---- patch XMLHttpRequest ----------------------------------------------
  try {
    const XHR = window.XMLHttpRequest;
    if (XHR && XHR.prototype) {
      const origOpen = XHR.prototype.open;
      const origSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        try {
          this.__igdlUrl = String(url);
        } catch (_) { /* ignore */ }
        return origOpen.apply(this, arguments);
      };
      XHR.prototype.send = function (body) {
        try {
          const url = this.__igdlUrl || '';
          if (inspectUrl(url)) {
            let b = null;
            if (typeof body === 'string') b = body;
            else if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) b = body.toString();
            if (b) rememberDocId(b);
            this.addEventListener('load', () => {
              try {
                if (this.responseType === 'json' && this.response) {
                  processJson(this.response);
                } else if ((this.responseType === '' || this.responseType === 'text') && typeof this.responseText === 'string') {
                  processText(this.responseText);
                }
              } catch (_) { /* ignore */ }
            });
          }
        } catch (_) { /* ignore */ }
        return origSend.apply(this, arguments);
      };
    }
  } catch (_) { /* ignore */ }
})();
