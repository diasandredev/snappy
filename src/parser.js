(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IGDLParser = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MEDIA_MARKERS = [
    '"image_versions2"', '"video_versions"', '"carousel_media"', '"shortcode_media"',
    '"xdt_shortcode_media"', '"display_url"', '"video_url"', '"display_resources"', '"reels_media"'
  ];

  function hasMediaMarker(text) {
    if (typeof text !== 'string' || text.length < 20) return false;
    for (let i = 0; i < MEDIA_MARKERS.length; i++) {
      if (text.indexOf(MEDIA_MARKERS[i]) !== -1) return true;
    }
    return false;
  }

  function isHttpUrl(u) {
    return typeof u === 'string' && /^https?:\/\//i.test(u);
  }

  function pickNumber() {
    for (let i = 0; i < arguments.length; i++) {
      const v = arguments[i];
      if (typeof v === 'number' && isFinite(v) && v > 0) return v;
    }
    return null;
  }

  function bestImageFromCandidates(cands) {
    if (!Array.isArray(cands)) return null;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (!c || !isHttpUrl(c.url)) continue;
      const w = Number(c.width) || 0;
      const h = Number(c.height) || 0;
      const score = w * h || w + h || 1;
      if (score > bestScore) {
        best = { url: c.url, width: w, height: h };
        bestScore = score;
      }
    }
    return best;
  }

  function bestVideoFromVersions(vers) {
    if (!Array.isArray(vers)) return null;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < vers.length; i++) {
      const v = vers[i];
      if (!v || !isHttpUrl(v.url)) continue;
      const w = Number(v.width) || 0;
      const h = Number(v.height) || 0;
      const bandwidth = Number(v.bandwidth) || 0;
      const score = (w * h) * 1e6 + bandwidth;
      if (score > bestScore) {
        best = { url: v.url, width: w, height: h };
        bestScore = score;
      }
    }
    return best;
  }

  function bestFromResources(resources) {
    if (!Array.isArray(resources)) return null;
    let best = null;
    let bestScore = -1;
    for (let i = 0; i < resources.length; i++) {
      const r = resources[i];
      if (!r || !isHttpUrl(r.src)) continue;
      const w = Number(r.config_width != null ? r.config_width : r.width) || 0;
      const h = Number(r.config_height != null ? r.config_height : r.height) || 0;
      const score = w * h || w + h || 1;
      if (score > bestScore) {
        best = { url: r.src, width: w, height: h };
        bestScore = score;
      }
    }
    return best;
  }

  function extractCaption(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const c = obj.caption;
    if (typeof c === 'string' && c) return c;
    if (c && typeof c === 'object' && typeof c.text === 'string' && c.text) return c.text;
    const edges = obj.edge_media_to_caption && obj.edge_media_to_caption.edges;
    if (Array.isArray(edges) && edges[0] && edges[0].node && typeof edges[0].node.text === 'string') {
      return edges[0].node.text || null;
    }
    return null;
  }

  function getMediaCode(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (typeof obj.code === 'string' && obj.code) return obj.code;
    if (typeof obj.shortcode === 'string' && obj.shortcode) return obj.shortcode;
    return null;
  }

  function isMediaCandidate(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    if (obj.image_versions2 && Array.isArray(obj.image_versions2.candidates)) return true;
    if (Array.isArray(obj.video_versions) && obj.video_versions.length > 0) return true;
    if (Array.isArray(obj.carousel_media)) return true;
    if (obj.edge_sidecar_to_children && typeof obj.edge_sidecar_to_children === 'object') return true;
    if (typeof obj.display_url === 'string' && obj.display_url) return true;
    if (typeof obj.video_url === 'string' && obj.video_url) return true;
    if (Array.isArray(obj.display_resources) && obj.display_resources.length > 0) return true;
    const mt = obj.media_type;
    if ((mt === 1 || mt === 2 || mt === 8) && (obj.code || obj.shortcode || obj.pk != null || obj.id != null)) {
      // thin profile-grid item (no media payload yet, resolver fills it in later)
      return Boolean(obj.code || obj.shortcode);
    }
    return false;
  }

  function extractSlide(obj) {
    if (!obj || typeof obj !== 'object') return { slide: null, incomplete: false };
    const mediaType = obj.media_type != null ? obj.media_type : obj.mediaType;
    const hasVideoVersions = Array.isArray(obj.video_versions) && obj.video_versions.length > 0;
    const hasVideoUrl = typeof obj.video_url === 'string' && isHttpUrl(obj.video_url);
    const isVideo = mediaType === 2 || obj.is_video === true || hasVideoVersions || hasVideoUrl;
    const takenAt = pickNumber(obj.taken_at, obj.taken_at_timestamp);

    if (isVideo) {
      let v = bestVideoFromVersions(obj.video_versions);
      if (!v && hasVideoUrl) {
        const dims = obj.dimensions || {};
        v = { url: obj.video_url, width: Number(dims.width) || 0, height: Number(dims.height) || 0 };
      }
      if (v) {
        return {
          slide: {
            type: 'video',
            url: v.url,
            width: v.width || 0,
            height: v.height || 0,
            id: obj.pk != null ? String(obj.pk) : (obj.id != null ? String(obj.id) : null),
            takenAt: takenAt || null
          },
          incomplete: false
        };
      }
      // Video declared but no playable URL -> do not mistake cover thumbnail for the media.
      return { slide: null, incomplete: true };
    }

    if (mediaType === 8) {
      return { slide: null, incomplete: true };
    }

    let img = bestImageFromCandidates(obj.image_versions2 && obj.image_versions2.candidates);
    if (!img) img = bestFromResources(obj.display_resources);
    if (!img && typeof obj.display_url === 'string' && isHttpUrl(obj.display_url)) {
      img = { url: obj.display_url, width: 0, height: 0 };
    }
    if (img) {
      return {
        slide: {
          type: 'image',
          url: img.url,
          width: img.width || 0,
          height: img.height || 0,
          id: obj.pk != null ? String(obj.pk) : (obj.id != null ? String(obj.id) : null),
          takenAt: takenAt || null
        },
        incomplete: false
      };
    }

    if (mediaType === 1 || mediaType === 2 || mediaType === 8) {
      return { slide: null, incomplete: true };
    }
    return { slide: null, incomplete: false };
  }

  function extractMedia(obj, ctx) {
    if (!obj || typeof obj !== 'object') return null;
    const code = getMediaCode(obj) || ctx.code || null;
    if (!code) return null;

    const username = (obj.user && obj.user.username) ||
      (obj.owner && obj.owner.username) ||
      (obj.user && obj.user.username) ||
      ctx.username || null;
    const takenAt = pickNumber(obj.taken_at, obj.taken_at_timestamp, ctx.takenAt);
    const caption = extractCaption(obj) || ctx.caption || null;
    const base = {
      code: code,
      username: username || null,
      takenAt: takenAt || null,
      caption: caption || null,
      incomplete: false
    };

    const mediaType = obj.media_type != null ? obj.media_type : obj.mediaType;
    const hasCarouselField = Array.isArray(obj.carousel_media) ||
      (obj.edge_sidecar_to_children && typeof obj.edge_sidecar_to_children === 'object');

    if (hasCarouselField) {
      let children = null;
      if (Array.isArray(obj.carousel_media) && obj.carousel_media.length > 0) {
        children = obj.carousel_media;
      } else {
        const edges = obj.edge_sidecar_to_children && obj.edge_sidecar_to_children.edges;
        if (Array.isArray(edges) && edges.length > 0) {
          children = edges.map(function (e) { return e && e.node ? e.node : e; });
        }
      }

      if (!children || !children.length) {
        const isSidecar = mediaType === 8 || obj.__typename === 'GraphSidecar' || pickNumber(obj.carousel_media_count);
        if (isSidecar) {
          return Object.assign(base, { slides: [], incomplete: true });
        }
      } else {
        const slides = [];
        let incomplete = false;
        for (let i = 0; i < children.length; i++) {
          const res = extractSlide(children[i]);
          if (res.slide) slides.push(res.slide);
          if (res.incomplete) incomplete = true;
        }
        const expected = pickNumber(
          obj.carousel_media_count,
          obj.edge_sidecar_to_children && obj.edge_sidecar_to_children.count
        );
        if (expected && slides.length < expected) incomplete = true;
        if (!slides.length) return Object.assign(base, { slides: [], incomplete: true });
        return Object.assign(base, { slides: slides, incomplete: incomplete });
      }
    }

    const res = extractSlide(obj);
    if (!res.slide && !res.incomplete) return null;
    return Object.assign(base, {
      slides: res.slide ? [res.slide] : [],
      incomplete: res.incomplete
    });
  }

  function slideArea(slide) {
    return (Number(slide && slide.width) || 0) * (Number(slide && slide.height) || 0);
  }

  function mergePost(existing, incoming) {
    if (!existing) return incoming;
    if (!incoming) return existing;
    const exSlides = Array.isArray(existing.slides) ? existing.slides : [];
    const inSlides = Array.isArray(incoming.slides) ? incoming.slides : [];

    let best;
    if (existing.incomplete !== incoming.incomplete) {
      best = existing.incomplete ? incoming : existing;
    } else if (inSlides.length !== exSlides.length) {
      best = inSlides.length > exSlides.length ? incoming : existing;
    } else {
      // prefer whichever has more pixels overall for the same slide count
      const areaEx = exSlides.reduce(function (a, s) { return a + slideArea(s); }, 0);
      const areaIn = inSlides.reduce(function (a, s) { return a + slideArea(s); }, 0);
      best = areaIn > areaEx ? incoming : existing;
    }

    let slides = best.slides || [];
    if (exSlides.length > 0 && inSlides.length === exSlides.length && !best.incomplete) {
      slides = exSlides.map(function (s, i) {
        const o = inSlides[i];
        if (!o) return s;
        if (s.type !== o.type) return s;
        return slideArea(o) > slideArea(s) ? o : s;
      });
    }

    const pickStr = function () {
      for (let i = 0; i < arguments.length; i++) {
        if (typeof arguments[i] === 'string' && arguments[i]) return arguments[i];
      }
      return null;
    };
    const pickNum = function () {
      for (let i = 0; i < arguments.length; i++) {
        if (typeof arguments[i] === 'number' && isFinite(arguments[i]) && arguments[i] > 0) return arguments[i];
      }
      return null;
    };

    return {
      code: pickStr(best.code, existing.code, incoming.code),
      username: pickStr(best.username, existing.username, incoming.username),
      takenAt: pickNum(best.takenAt, existing.takenAt, incoming.takenAt),
      caption: pickStr(best.caption, existing.caption, incoming.caption),
      incomplete: Boolean(best.incomplete),
      slides: slides
    };
  }

  function extractPosts(root, opts) {
    opts = opts || {};
    let data = root;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) { return []; }
    }
    if (!data || typeof data !== 'object') return [];

    const targetCode = typeof opts.targetCode === 'string' && opts.targetCode ? opts.targetCode : null;
    const state = { targetCode: targetCode };
    const resultMap = new Map();

    function addPost(post) {
      if (!post || !post.code) return;
      if (targetCode && post.code !== targetCode) return;
      const prev = resultMap.get(post.code);
      resultMap.set(post.code, prev ? mergePost(prev, post) : post);
    }

    function walk(node, ctx, depth, seen) {
      if (!node || typeof node !== 'object' || depth > 32) return;
      if (seen.has(node)) return;
      seen.add(node);

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i], ctx, depth + 1, seen);
        return;
      }

      if (isMediaCandidate(node)) {
        const nodeCode = getMediaCode(node);
        if (targetCode) {
          if (nodeCode && nodeCode !== targetCode) return;
          if (!nodeCode) return;
        }
        let localCtx = ctx;
        if (nodeCode && nodeCode !== ctx.code) localCtx = Object.assign({}, ctx, { code: nodeCode });
        const post = extractMedia(node, localCtx);
        if (post && post.code) addPost(post);
        return;
      }

      // Non-media wrapper: propagate light metadata context for nested media (never treat random `code` as post code).
      let localCtx = ctx;
      const maybeUser = (node.user && typeof node.user.username === 'string' && node.user.username) ||
        (node.owner && typeof node.owner.username === 'string' && node.owner.username) || null;
      const maybeTaken = pickNumber(node.taken_at, node.taken_at_timestamp);
      const maybeCaption = extractCaption(node);
      if ((maybeUser && maybeUser !== ctx.username) || (maybeTaken && maybeTaken !== ctx.takenAt) || (maybeCaption && maybeCaption !== ctx.caption)) {
        localCtx = Object.assign({}, ctx);
        if (maybeUser) localCtx.username = maybeUser;
        if (maybeTaken) localCtx.takenAt = maybeTaken;
        if (maybeCaption && !localCtx.caption) localCtx.caption = maybeCaption;
      }

      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        walk(node[keys[i]], localCtx, depth + 1, seen);
      }
    }

    walk(data, { code: null, username: null, takenAt: null, caption: null }, 0, new Set());
    return Array.from(resultMap.values());
  }

  function extractStoryBundles(root) {
    let data = root;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) { return []; }
    }
    if (!data || typeof data !== 'object') return [];

    const bundles = [];
    const seen = new Set();
    const visited = new Set();

    function addBundle(parent, itemsArr) {
      const slides = [];
      for (let i = 0; i < itemsArr.length; i++) {
        const item = itemsArr[i];
        const res = extractSlide(item);
        if (res.slide) {
          res.slide.takenAt = pickNumber(item && item.taken_at, item && item.taken_at_timestamp) || null;
          slides.push(res.slide);
        }
      }
      if (!slides.length) return;
      let username = (parent && parent.user && parent.user.username) ||
        (parent && parent.owner && parent.owner.username) || null;
      if (!username) {
        for (let i = 0; i < itemsArr.length; i++) {
          const it = itemsArr[i];
          if (it && it.user && it.user.username) { username = it.user.username; break; }
          if (it && it.owner && it.owner.username) { username = it.owner.username; break; }
        }
      }
      const id = parent && parent.id != null ? String(parent.id) :
        (parent && parent.pk != null ? String(parent.pk) :
          (parent && parent.reel_id != null ? String(parent.reel_id) : null));
      const key = (id || username || 'unknown') + '|' + slides.length + '|' + slides[0].url.split('?')[0];
      if (seen.has(key)) return;
      seen.add(key);
      bundles.push({ id: id, username: username || null, slides: slides });
    }

    function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 32) return;
      if (visited.has(node)) return;
      visited.add(node);
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i], depth + 1);
        return;
      }
      if (Array.isArray(node.items) && node.items.length > 0) {
        const looksLikeMediaItems = node.items.every(function (it) {
          return it && typeof it === 'object' && (it.image_versions2 || it.video_versions);
        });
        if (looksLikeMediaItems) {
          const looksLikePostList = node.items.every(function (it) {
            return it.code || it.shortcode || it.carousel_media;
          }) && !node.user && !node.id;
          if (!looksLikePostList) {
            addBundle(node, node.items);
            return;
          }
        }
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) walk(node[keys[i]], depth + 1);
    }

    walk(data, 0);
    return bundles;
  }

  function decodeHtmlEntities(s) {
    return String(s)
      .replace(/&quot;/g, '"')
      .replace(/&#0*34;/g, '"')
      .replace(/&#x0*22;/gi, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&#0*39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#x2F;|&#47;/gi, '/')
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&amp;/g, '&');
  }

  function decodeEscapes(s) {
    return String(s)
      .replace(/\\u([0-9a-fA-F]{4})/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/\\\//g, '/')
      .replace(/\\"/g, '"')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t');
  }

  function tryParseBalanced(text, startIdx) {
    if (startIdx < 0 || startIdx >= text.length) return null;
    const open = text[startIdx];
    if (open !== '{' && open !== '[') return null;
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = startIdx; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) { escaped = false; continue; }
        if (ch === '\\') { escaped = true; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') {
        depth--;
        if (depth === 0) {
          if (ch !== close) return null;
          const candidate = text.slice(startIdx, i + 1);
          try { return JSON.parse(candidate); } catch (_) { return null; }
        }
      }
    }
    return null;
  }

  function parseJsonLoose(text) {
    if (typeof text !== 'string') return null;
    let t = text.replace(/^\uFEFF/, '').trim();
    if (!t || t.length < 2) return null;
    if (/^for\s*\(\s*;;\s*\)\s*;/.test(t)) t = t.replace(/^for\s*\(\s*;;\s*\)\s*;/, '').trim();
    if (!t) return null;
    try { return JSON.parse(t); } catch (_) { /* continue */ }
    if (!hasMediaMarker(t)) return null;
    const first = t.search(/[\{\[]/);
    if (first !== -1) {
      const parsed = tryParseBalanced(t, first);
      if (parsed) return parsed;
    }
    // Inline JS assignment: locate media markers and try surrounding JSON object starts.
    const markers = ['"shortcode_media"', '"image_versions2"', '"reels_media"', '"carousel_media"', '"video_versions"'];
    for (let m = 0; m < markers.length; m++) {
      let idx = t.indexOf(markers[m]);
      let attempts = 0;
      while (idx !== -1 && attempts < 2) {
        let searched = 0;
        for (let i = idx; i >= 0 && searched < 60; i--) {
          if (t[i] === '{') {
            searched++;
            const parsed = tryParseBalanced(t, i);
            if (parsed) return parsed;
          }
        }
        idx = t.indexOf(markers[m], idx + 1);
        attempts++;
      }
      if (attempts > 0) continue;
    }
    return null;
  }

  function mergeIntoMap(map, post) {
    if (!post || !post.code) return;
    const prev = map.get(post.code);
    map.set(post.code, prev ? mergePost(prev, post) : post);
  }

  function extractFromHtml(html, opts) {
    opts = opts || {};
    const targetCode = opts.shortcode || null;
    const postsMap = new Map();
    const bundlesMap = new Map();

    if (typeof html !== 'string' || !html) return { posts: [], bundles: [] };

    const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = scriptRe.exec(html)) !== null) {
      const body = m[2];
      if (!hasMediaMarker(body)) continue;
      const parsed = parseJsonLoose(body);
      if (!parsed) continue;
      const posts = extractPosts(parsed, targetCode ? { targetCode: targetCode } : undefined);
      for (let i = 0; i < posts.length; i++) mergeIntoMap(postsMap, posts[i]);
      const bundles = extractStoryBundles(parsed);
      for (let i = 0; i < bundles.length; i++) {
        const b = bundles[i];
        const key = (b.id || '') + '|' + (b.username || '') + '|' + b.slides.length;
        if (!bundlesMap.has(key)) bundlesMap.set(key, b);
      }
    }

    const meta = {};
    const metaRe = /<meta\b[^>]*>/gi;
    while ((m = metaRe.exec(html)) !== null) {
      const tag = m[0];
      const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
      let a;
      const attrs = {};
      while ((a = attrRe.exec(tag)) !== null) {
        attrs[a[1].toLowerCase()] = a[2] != null ? a[2] : (a[3] != null ? a[3] : a[4]);
      }
      const key = (attrs.property || attrs.name || '').toLowerCase();
      if (key && attrs.content != null) meta[key] = decodeHtmlEntities(attrs.content);
    }

    if (targetCode) {
      // Keep only the requested post (if parse produced codes), while still allowing fallbacks.
      for (const key of Array.from(postsMap.keys())) {
        if (key !== targetCode) postsMap.delete(key);
      }
    }

    let posts = Array.from(postsMap.values());
    const hasUsefulPost = posts.some(function (p) {
      return Array.isArray(p.slides) && p.slides.length > 0 && (!targetCode || p.code === targetCode);
    });

    if (!hasUsefulPost) {
      const videoUrl = meta['og:video:secure_url'] || meta['og:video'] || meta['og:video:url'] || meta['twitter:player:stream'];
      const imageUrl = meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] || meta['twitter:image'];
      const slides = [];
      if (isHttpUrl(videoUrl)) {
        slides.push({
          type: 'video',
          url: videoUrl,
          width: Number(meta['og:video:width']) || 0,
          height: Number(meta['og:video:height']) || 0,
          id: null
        });
      } else if (isHttpUrl(imageUrl)) {
        slides.push({
          type: 'image',
          url: imageUrl,
          width: Number(meta['og:image:width']) || 0,
          height: Number(meta['og:image:height']) || 0,
          id: null
        });
      }
      if (slides.length) {
        mergeIntoMap(postsMap, {
          code: targetCode || null,
          username: opts.username || null,
          takenAt: null,
          caption: meta['og:description'] || meta['description'] || null,
          incomplete: false,
          slides: slides
        });
      }
    }

    posts = Array.from(postsMap.values());
    const stillNoSlides = !posts.some(function (p) { return p.slides && p.slides.length; });
    if (stillNoSlides) {
      // Last resort: unescape JSON slashes and pull URLs by regex.
      const unescaped = html.replace(/\\\//g, '/');
      const urls = [];
      const urlSeen = new Set();
      const patterns = [
        [/"video_url"\s*:\s*"([^"]+)"/g, 'video'],
        [/"display_url"\s*:\s*"([^"]+)"/g, 'image']
      ];
      for (let p = 0; p < patterns.length; p++) {
        const re = patterns[p][0];
        const type = patterns[p][1];
        let mm;
        while ((mm = re.exec(unescaped)) !== null) {
          const raw = decodeEscapes(mm[1]);
          if (!isHttpUrl(raw)) continue;
          const canon = raw.split('?')[0];
          if (urlSeen.has(canon)) continue;
          urlSeen.add(canon);
          urls.push({ type: type, url: raw });
        }
      }
      if (urls.length) {
        mergeIntoMap(postsMap, {
          code: targetCode || null,
          username: opts.username || null,
          takenAt: null,
          caption: null,
          incomplete: false,
          slides: urls.map(function (u) { return { type: u.type, url: u.url, width: 0, height: 0, id: null }; })
        });
      }
    }

    return { posts: Array.from(postsMap.values()), bundles: Array.from(bundlesMap.values()) };
  }

  return {
    hasMediaMarker: hasMediaMarker,
    extractSlide: extractSlide,
    extractPosts: extractPosts,
    extractStoryBundles: extractStoryBundles,
    extractFromHtml: extractFromHtml,
    mergePost: mergePost,
    parseJsonLoose: parseJsonLoose,
    decodeHtmlEntities: decodeHtmlEntities
  };
});
