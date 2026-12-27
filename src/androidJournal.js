// Android WebView can acknowledge localStorage writes before flushing them.
// Keep one transactionally committed image of the notebook and its editor drafts.
// No tokens or user credentials are copied. Browser storage remains unchanged.
const enabled = () => globalThis.Capacitor?.getPlatform?.() === 'android' && typeof indexedDB !== 'undefined';
const versionKey = id => 'todo-personal:journal-version:' + id;
const cacheKey = id => 'todo-personal:local:' + id;
const ownsDraft = (id, name) => name === 'todo-personal:entry-draft:' + id ||
    name?.startsWith('todo-personal:entry-edit-draft:' + id + ':');
const draftKeys = id => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
    .filter(name => ownsDraft(id, name));
let connection;
function database() {
    if (!connection) connection = new Promise((resolve, reject) => {
        const request = indexedDB.open('todo-personal-android', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('notebooks');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            db.onclose = () => { connection = null; };
            db.onversionchange = () => { db.close(); connection = null; };
            resolve(db);
        };
    }).catch(error => { connection = null; throw error; });
    return connection;
}
async function transaction(write, action) {
    const db = await database();
    return new Promise((resolve, reject) => {
        const tx = write ? db.transaction('notebooks', 'readwrite', { durability: 'strict' })
            : db.transaction('notebooks', 'readonly');
        tx.onabort = () => reject(tx.error || new Error('Journal transaction aborted'));
        const request = action(tx.objectStore('notebooks'));
        tx.oncomplete = () => resolve(request.result);
    });
}

// One account can have only one writer. Coalesce synchronous mutations (including
// removing a consumed draft) and let IndexedDB serialize transactions in order.
const pending = new Map();
export function checkpoint(id) {
    if (!enabled() || !id) return null;
    if (pending.has(id)) return pending.get(id);
    const result = Promise.resolve().then(() => {
        pending.delete(id);
        const snapshot = localStorage.getItem(cacheKey(id));
        if (!snapshot) throw new Error('Missing local snapshot');
        const drafts = draftKeys(id).map(key => [key, localStorage.getItem(key)]);
        const version = Number(localStorage.getItem(versionKey(id))) + 1;
        if (!Number.isSafeInteger(version)) throw new Error('Invalid journal version');
        localStorage.setItem(versionKey(id), String(version));
        return transaction(true, store => store.put({ snapshot, drafts, version }, id));
    }).then(() => true, () => false);
    pending.set(id, result);
    return result;
}

// Called inside the account's exclusive writer lock and before reading local state.
// A later local write must win even if an earlier journal commit finished late.
export async function recoverCheckpoint(id, current, validate) {
    if (!enabled()) return;
    const saved = await transaction(false, store => store.get(id));
    if (!current() || !saved || saved.version <= Number(localStorage.getItem(versionKey(id)))) return;
    const raw = localStorage.getItem(cacheKey(id));
    const restored = validate(saved.snapshot);
    if (raw && validate(raw).revision > restored.revision) return;
    if (!Number.isSafeInteger(saved.version) || !Array.isArray(saved.drafts) ||
        saved.drafts.some(([key, value]) => !ownsDraft(id, key) || typeof value !== 'string')) {
        throw new Error('Invalid local journal');
    }
    const drafts = new Map(saved.drafts);
    for (const key of draftKeys(id)) if (!drafts.has(key)) localStorage.removeItem(key);
    for (const [key, value] of drafts) localStorage.setItem(key, value);
    localStorage.setItem(cacheKey(id), saved.snapshot);
    // Last, so an interrupted restoration is retried on the next launch.
    localStorage.setItem(versionKey(id), String(saved.version));
}

export async function removeCheckpoint(id) {
    if (!enabled()) return;
    await pending.get(id);
    await transaction(true, store => store.delete(id));
}
