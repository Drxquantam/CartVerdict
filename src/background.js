chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
  chrome.storage.session.set({ clicked: { tabId: tab.id, windowId: tab.windowId, at: Date.now() } });
});
