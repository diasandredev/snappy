(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IGDLUtils = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_TEMPLATE = '{username}_{date}_{time}';
  const LEGACY_DEFAULT_TEMPLATE = '{shortcode}_{index}';

  const DEFAULT_SETTINGS = Object.freeze({
    rootFolder: 'Instagram',
    byUser: true,
    byDate: false,
    byType: false,
    template: DEFAULT_TEMPLATE,
    showButtons: true
  });

  const RESERVED_WIN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
  const KNOWN_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'mov', 'webm', 'm4v', 'heic']);

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function sanitizeSegment(input, fallback, maxLen) {
    fallback = fallback || 'sem_nome';
    maxLen = maxLen || 80;
    let s = String(input == null ? '' : input).normalize('NFC');
    // invalid on Windows/Chrome + path separators
    s = s.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '_');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^\.+/, '').replace(/[. ]+$/g, '');
    if (!s) s = fallback;
    if (RESERVED_WIN.test(s)) s = '_' + s;
    if (s.length > maxLen) s = s.slice(0, maxLen).replace(/[. ]+$/g, '');
    return s || fallback;
  }

  function sanitizeRootFolder(input) {
    const raw = String(input == null ? '' : input).trim();
    if (!raw) return 'Instagram';
    const parts = raw.split(/[\\/]+/).map(function (p) { return p.trim(); }).filter(Boolean);
    const cleaned = parts.slice(0, 4).map(function (p) { return sanitizeSegment(p, 'Instagram', 60); });
    return cleaned.length ? cleaned.join('/') : 'Instagram';
  }

  function getExtension(url, type) {
    try {
      const u = new URL(String(url), 'https://instagram.com');
      const m = u.pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
      if (m) {
        let ext = m[1].toLowerCase();
        if (ext === 'jpeg') ext = 'jpg';
        if (KNOWN_EXTENSIONS.has(ext)) return ext === 'm4v' ? 'mp4' : ext;
      }
    } catch (_) { /* ignore */ }
    return type === 'video' ? 'mp4' : 'jpg';
  }

  function toTimestamp(value) {
    let n = typeof value === 'number' ? value : Number(value);
    if (!isFinite(n) || n <= 0) return null;
    if (n > 1e12) n = n / 1000; // milliseconds -> seconds
    return n;
  }

  function formatDateParts(takenAt) {
    const ts = toTimestamp(takenAt);
    if (!ts) return null;
    const d = new Date(ts * 1000);
    if (isNaN(d.getTime())) return null;
    const pad = function (n) { return String(n).padStart(2, '0'); };
    const y = d.getFullYear();
    const m = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    return {
      date: y + '-' + m + '-' + day,
      month: y + '-' + m,
      year: String(y),
      time: pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds())
    };
  }

  function expandTemplate(template, vars) {
    const tpl = String(template == null ? '' : template).trim() || DEFAULT_TEMPLATE;
    return tpl.replace(/\{(\w+)\}/g, function (match, key) {
      if (Object.prototype.hasOwnProperty.call(vars, key)) return String(vars[key] == null ? '' : vars[key]);
      return '';
    });
  }

  function buildDownloadPath(opts) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, opts.settings || {});
    const post = opts.post || {};
    const slide = opts.slide || {};
    const index = opts.index || 0;
    const url = opts.url || slide.url || '';
    const ext = getExtension(url, slide.type);
    const usernameRaw = post.username ? String(post.username).replace(/^@/, '') : '';
    const usernameSeg = sanitizeSegment(usernameRaw || 'sem_usuario', 'sem_usuario', 50);
    const total = Number(opts.total) || 1;
    const dateParts = formatDateParts(post.takenAt) || formatDateParts(Math.floor(Date.now() / 1000));
    const typeFolder = slide.type === 'video' ? 'videos' : 'fotos';

    const folderParts = sanitizeRootFolder(settings.rootFolder).split('/');
    if (settings.byUser) folderParts.push(usernameSeg);
    if (settings.byDate && dateParts) folderParts.push(dateParts.month);
    if (settings.byType) folderParts.push(typeFolder);

    const vars = {
      shortcode: sanitizeSegment(post.code || 'post', 'post', 60),
      username: usernameSeg,
      index: String(index + 1),
      type: slide.type === 'video' ? 'video' : 'foto',
      date: dateParts ? dateParts.date : '',
      time: dateParts ? dateParts.time : '',
      ext: ext
    };

    const tpl = String(settings.template == null ? '' : settings.template).trim() || DEFAULT_TEMPLATE;
    let baseName = expandTemplate(tpl, vars);
    if (total > 1 && !/\{index\}/i.test(tpl)) baseName += '_' + (index + 1);
    baseName = sanitizeSegment(baseName, 'media_' + (index + 1), 120);
    const hasExtPlaceholder = /\{ext\}/i.test(tpl);
    if (!hasExtPlaceholder) {
      const lower = baseName.toLowerCase();
      const alreadyHasExt = KNOWN_EXTENSIONS.has(lower.split('.').pop()) && /\.[a-z0-9]{2,5}$/i.test(baseName);
      if (!alreadyHasExt) baseName += '.' + ext;
    }

    return folderParts.join('/') + '/' + baseName;
  }

  function normalizeKind(kind) {
    const k = String(kind || '').toLowerCase();
    if (k === 'reel' || k === 'reels') return 'reel';
    if (k === 'tv') return 'tv';
    return 'p';
  }

  function parsePostHref(href) {
    if (!href) return null;
    const s = String(href);
    if (s.startsWith('blob:') || s.startsWith('javascript:') || s.startsWith('data:')) return null;
    const m = s.match(/(?:^|\/)(p|reels?|tv)\/([A-Za-z0-9_-]{5,})/i);
    if (!m) return null;
    return { shortcode: m[2], kind: normalizeKind(m[1]) };
  }

  function normalizeSettings(input) {
    const out = Object.assign({}, DEFAULT_SETTINGS);
    if (!input || typeof input !== 'object') return out;
    if (typeof input.rootFolder === 'string') out.rootFolder = input.rootFolder.trim() || 'Instagram';
    out.byUser = Boolean(input.byUser);
    out.byDate = Boolean(input.byDate);
    out.byType = Boolean(input.byType);
    if (typeof input.template === 'string') {
      const tpl = input.template.trim();
      if (tpl) out.template = tpl === LEGACY_DEFAULT_TEMPLATE ? DEFAULT_TEMPLATE : tpl;
    }
    out.showButtons = input.showButtons !== false;
    return out;
  }

  return {
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    DEFAULT_TEMPLATE: DEFAULT_TEMPLATE,
    sleep: sleep,
    sanitizeSegment: sanitizeSegment,
    sanitizeRootFolder: sanitizeRootFolder,
    getExtension: getExtension,
    formatDateParts: formatDateParts,
    expandTemplate: expandTemplate,
    buildDownloadPath: buildDownloadPath,
    normalizeKind: normalizeKind,
    parsePostHref: parsePostHref,
    normalizeSettings: normalizeSettings
  };
});
