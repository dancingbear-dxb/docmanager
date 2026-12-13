// IndexedDB storage. Only encrypted records are ever written here.
// Database "docmanager": store "vault" holds the record under key "main";
// store "backups" holds automatic copies taken before a data migration or an import.

const DB_NAME = 'docmanager';
const DB_VERSION = 1;
let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('vault')) db.createObjectStore('vault');
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(storeName, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** The encrypted vault record, or null on first run. */
export async function loadVault() {
  return (await run('vault', 'readonly', (s) => s.get('main'))) ?? null;
}

export function saveVault(record) {
  return run('vault', 'readwrite', (s) => s.put(record, 'main'));
}

/** Keep an automatic copy of the current encrypted record (before migrations and imports). Keeps the last 5. */
export async function keepBackupCopy(record, reason) {
  if (!record) return;
  await run('backups', 'readwrite', (s) => s.add({ at: new Date().toISOString(), reason, record }));
  const keys = await run('backups', 'readonly', (s) => s.getAllKeys());
  const extra = (keys || []).slice(0, Math.max(0, keys.length - 5));
  for (const k of extra) await run('backups', 'readwrite', (s) => s.delete(k));
}

/** Ask Chrome not to clear this site's storage under storage pressure. */
export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* not available */ }
  return false;
}
