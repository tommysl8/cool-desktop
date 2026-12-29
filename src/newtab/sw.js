/* PixelClock Desktop: the background worker. It does one thing: when the settings say so, and Chrome has your OK for
 * that site, it registers the pixel look for your Canvas address (js/ntp-canvas.js), and takes it away again when you
 * turn it off. Canvas tabs that are open get the look at once. It wakes for a moment when a setting or a permission
 * changes, then sleeps. No network, no timers. */
'use strict';
importScripts('js/pcd-config.js', 'js/ntp-settings.js', 'js/ntp-canvas.js');

const canvas = PCD.canvas.worker(chrome, {
  resolve: (stored) => PCD.settings.read(stored, { config: PCD.CONFIG, scope: 'newtab' }).settings,
});
const sync = () => { canvas.sync().catch((e) => console.warn('canvas look:', e && e.message ? e.message : e)); };

sync(); // at once: after a reload Chrome's own word (onInstalled) can take seconds
chrome.runtime.onInstalled.addListener(sync);
chrome.runtime.onStartup.addListener(sync);
chrome.permissions.onAdded.addListener(sync);
chrome.permissions.onRemoved.addListener(sync);
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'sync' && changes[PCD.canvas.STORE_KEY]) sync(); });
