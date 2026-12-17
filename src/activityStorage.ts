// Keep one original file so each reload uses the current parsers and analysis.
const storeName = 'activities'
const key = 'latest'

function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('raceanalyst', 1)
    open.onupgradeneeded = () => open.result.createObjectStore(storeName)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction(storeName, mode)
        const request = operation(tx.objectStore(storeName))
        // A successful put can still be rolled back if the browser runs out of space.
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export function savedActivity(): Promise<File | undefined> {
  return transaction('readonly', (store) => store.get(key))
}

export function saveActivity(file: File) {
  return transaction('readwrite', (store) => store.put(file, key))
}

export function clearActivity() {
  return transaction('readwrite', (store) => store.delete(key))
}
