(function () {
  'use strict';

  const Utils = globalThis.IGDLUtils;
  if (!Utils) return;

  let settings = Utils.normalizeSettings(null);
  let saveTimer = null;

  const els = {};
  function $(id) { return document.getElementById(id); }

  function cacheEls() {
    ['setRoot', 'setByUser', 'setByDate', 'setByType', 'setButtons', 'setTemplate', 'savedNote'].forEach(function (id) {
      els[id] = $(id);
    });
  }

  function populateSettings() {
    els.setRoot.value = settings.rootFolder;
    els.setTemplate.value = settings.template;
    els.setByUser.checked = Boolean(settings.byUser);
    els.setByDate.checked = Boolean(settings.byDate);
    els.setByType.checked = Boolean(settings.byType);
    els.setButtons.checked = Boolean(settings.showButtons);
  }

  function readSettings() {
    settings = Utils.normalizeSettings({
      rootFolder: els.setRoot.value,
      template: els.setTemplate.value,
      byUser: els.setByUser.checked,
      byDate: els.setByDate.checked,
      byType: els.setByType.checked,
      showButtons: els.setButtons.checked
    });
    // Save immediately (no debounce) so closing the popup right after editing never loses the config.
    chrome.storage.local.set({ igdl_settings: settings }).catch(function () {});
    els.savedNote.textContent = 'Salvo automaticamente';
    els.savedNote.classList.add('flash');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      els.savedNote.classList.remove('flash');
    }, 700);
  }

  function bindSettings() {
    ['setRoot', 'setTemplate'].forEach(function (id) {
      els[id].addEventListener('input', readSettings);
    });
    ['setByUser', 'setByDate', 'setByType', 'setButtons'].forEach(function (id) {
      els[id].addEventListener('change', readSettings);
    });
  }

  async function boot() {
    cacheEls();
    try {
      const stored = await chrome.storage.local.get(['igdl_settings']);
      settings = Utils.normalizeSettings(stored.igdl_settings);
    } catch (_) {
      settings = Utils.normalizeSettings(null);
    }
    populateSettings();
    bindSettings();
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes.igdl_settings) return;
      const next = Utils.normalizeSettings(changes.igdl_settings.newValue);
      if (JSON.stringify(next) !== JSON.stringify(settings)) {
        settings = next;
        populateSettings();
      }
    });
  }

  boot();
})();
