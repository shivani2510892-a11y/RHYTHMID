// Uploaded songs are too big for localStorage, so they are kept in IndexedDB.
import { currentUser } from './auth.js';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rhythmid', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function use(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('songs', mode);
      const request = action(tx.objectStore('songs'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const saveSong = (song) => use('readwrite', (s) => s.put({ ...song, owner: currentUser()?.id }));
export const deleteSong = (id) => use('readwrite', (s) => s.delete(id));
export const listSongs = async () => (await use('readonly', (s) => s.getAll())).filter((s) => s.owner === currentUser()?.id);
