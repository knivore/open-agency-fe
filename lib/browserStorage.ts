// Drafts, history and navigation hints are optional. Browser privacy settings can
// deny access to localStorage itself or reject an individual read or write.
export function readBrowserHint(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeBrowserHint(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Keep the live React session usable even when it cannot be restored on reload.
  }
}
