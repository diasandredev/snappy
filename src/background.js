'use strict';

const DEFAULT_SETTINGS = {
  rootFolder: 'Instagram',
  byUser: true,
  byDate: false,
  byType: false,
  template: '{username}_{date}_{time}',
  showButtons: true
};

const LEGACY_DEFAULT_TEMPLATE = '{shortcode}_{index}';

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const stored = await chrome.storage.local.get('igdl_settings');
    if (!stored.igdl_settings) {
      await chrome.storage.local.set({ igdl_settings: DEFAULT_SETTINGS });
    } else if (stored.igdl_settings.template === LEGACY_DEFAULT_TEMPLATE) {
      await chrome.storage.local.set({
        igdl_settings: Object.assign({}, stored.igdl_settings, { template: DEFAULT_SETTINGS.template })
      });
    }
  } catch (_) { /* ignore */ }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'DOWNLOAD') return;

  (async () => {
    try {
      const url = String(msg.url || '');
      if (!/^https?:\/\//i.test(url)) throw new Error('URL de download inválida.');
      const options = {
        url: url,
        conflictAction: 'uniquify',
        saveAs: false
      };
      if (typeof msg.filename === 'string' && msg.filename) {
        options.filename = msg.filename;
      }
      const downloadId = await chrome.downloads.download(options);
      sendResponse({ ok: true, downloadId: downloadId });
    } catch (e) {
      sendResponse({ ok: false, error: (e && e.message) ? e.message : String(e) });
    }
  })();
  return true;
});
