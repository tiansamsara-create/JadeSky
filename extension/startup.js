// Default startup uses the browser's native new-tab override. The Home button
// requires an HTTP(S) setting. Catch a restored legacy tab or a Home navigation
// already under way when the browser initializes the static redirect.
const entry = chrome.runtime.getManifest().chrome_settings_overrides.homepage;
const oldHome = 'https://baiyujing-start-tians.tiansamsara.chatgpt.site/';
const home = chrome.runtime.getURL('index.html');
// Host match patterns are port-independent. isHomeEntry checks the exact port.
const local = new URL(entry);
local.port = '';
const urls = [local.origin + '/*', oldHome + '*'];
const navigating = new Set();

function isHomeEntry(address) {
  return address === entry || address === oldHome || address === oldHome + '?source=home';
}

async function openPackagedHome(id) {
  if (navigating.has(id)) return;
  navigating.add(id);
  try {
    const tab = await chrome.tabs.get(id);
    if (isHomeEntry(tab.pendingUrl || tab.url)) {
      await chrome.tabs.update(id, { url: home });
    }
  } catch {
    // Chrome can close a restored tab before the navigation finishes.
  } finally {
    navigating.delete(id);
  }
}

function finishNavigation(request) {
  if (request.tabId >= 0 && request.method === 'GET' && isHomeEntry(request.url)) {
    void openPackagedHome(request.tabId);
  }
}

function recoverStartupTabs() {
  void chrome.tabs.query({ url: urls }).then(tabs => Promise.all(
    tabs.filter(tab => !tab.pendingUrl && tab.status === 'complete' && isHomeEntry(tab.url))
      .map(tab => openPackagedHome(tab.id))
  ));
}

// Only observe top-level requests for these two entry points.
const filter = { urls: [local.href, oldHome, oldHome + '?source=home'], types: ['main_frame'] };
chrome.webRequest.onCompleted.addListener(finishNavigation, filter);
chrome.webRequest.onErrorOccurred.addListener(finishNavigation, filter);
chrome.runtime.onStartup.addListener(recoverStartupTabs);
chrome.runtime.onInstalled.addListener(recoverStartupTabs);
