// Which layout people see while the previous one and the new one are both available.
//
// INVITE is the switch for everyone: while it is false, nobody is told about the new layout and everyone keeps
// the previous one. Set it to true to show the "Try the new layout" card in the previous layout.
//
// These addresses work whatever INVITE is set to, and each browser remembers its choice:
//   ?ui=new       open the new layout (send this one to people you want feedback from)
//   ?ui=previous  go back to the previous layout
//   ?ui=invite    see the invitation card yourself, as if INVITE were true
export const INVITE = false;

const CHOICE_KEY = "bcs_ui";                  // "new" or "previous"
const INVITED_KEY = "bcs_ui_invited";         // this browser always gets the invitation (it used one of the addresses)
const DISMISSED_KEY = "bcs_ui_dismissed";     // "Not now" was pressed: show the small button instead of the card
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return localStorage.getItem(k) === v; } catch { return false; } };

// Read the address once, remember what it asks for, and tidy it. If this browser can't store the choice, the
// address keeps it instead.
export function chooseLayout() {
  const params = new URLSearchParams(window.location.search);
  if (params.has("class")) return "previous";   // the class page keeps its own layout
  const ask = params.get("ui");
  if (ask === "new" || ask === "previous") {
    const stored = set(CHOICE_KEY, ask) && set(INVITED_KEY, "1");
    if (stored) tidy(params);
    return ask;
  }
  if (ask === "invite") {
    set(CHOICE_KEY, "previous"); set(INVITED_KEY, "1");
    try { localStorage.removeItem(DISMISSED_KEY); } catch { /* storage unavailable */ }
    tidy(params);
    return "previous";
  }
  return get(CHOICE_KEY) === "new" ? "new" : "previous";
}
function tidy(params) {
  params.delete("ui");
  const q = params.toString();
  history.replaceState(null, "", window.location.pathname + (q ? "?" + q : "") + window.location.hash);
}

export const isInvited = () => (INVITE || get(INVITED_KEY) === "1") && !new URLSearchParams(window.location.search).has("class");
export const isDismissed = () => get(DISMISSED_KEY) === "1";
export const dismiss = () => set(DISMISSED_KEY, "1");

// The open design travels between the layouts in the browser's own database, because artwork is often too big
// for localStorage. It is read once and removed.
const openDb = () => new Promise((resolve, reject) => {
  const r = indexedDB.open("bcs-switch", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("design");
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.onblocked = () => reject(new Error("blocked"));
});
async function withStore(run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("design", "readwrite");
      const result = run(tx.objectStore("design"));
      tx.oncomplete = () => resolve(result.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
export async function takeDesign() {
  try {
    const kept = await withStore(s => { const r = s.get("open"); s.delete("open"); return r; });
    // Older than a minute means the switch never finished; the app's own unsaved copy is the better guide then.
    return kept && Date.now() - kept.at < 60000 ? kept.design : null;
  } catch { return null; }
}

// Switch layouts with the open design. Throws, and stays where it is, if the design can't be carried over.
export async function switchLayout(to, design) {
  if (design) await withStore(s => s.put({ at: Date.now(), design }, "open"));
  set(INVITED_KEY, "1");
  const params = new URLSearchParams(window.location.search);
  params.delete("ui");
  if (!set(CHOICE_KEY, to)) params.set("ui", to);
  const q = params.toString();
  const url = window.location.pathname + (q ? "?" + q : "");
  history.replaceState(null, "", url);
  window.location.reload();
}
