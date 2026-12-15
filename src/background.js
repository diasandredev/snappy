'use strict';

const DEFAULT_SETTINGS = {
  rootFolder: 'Instagram',
  byUser: true,
  byDate: false,
  byType: false,
  template: '{shortcode}_{index}',
  showButtons: true
};

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const stored = await chrome.storage.local.get('igdl_settings');
    if (!stored.igdl_settings) {
      await chrome.storage.local.set({ igdl_settings: DEFAULT_SETTINGS });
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
