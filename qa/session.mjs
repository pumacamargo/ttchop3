// Keep disposable QA credentials in memory, including after Firebase migrates persistence.
export async function qaSession(page) {
  return page.evaluate(async () => {
    const local = Object.keys(localStorage)
      .filter((key) => key.startsWith('firebase:authUser:'))
      .map((key) => JSON.parse(localStorage.getItem(key)))
      .find((value) => value?.stsTokenManager)
    if (local) return local
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('firebaseLocalStorageDb')
      request.onsuccess = () => resolve(request.result)
      request.onerror = reject
    })
    const records = await new Promise((resolve, reject) => {
      const request = db
        .transaction('firebaseLocalStorage', 'readonly')
        .objectStore('firebaseLocalStorage')
        .getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = reject
    })
    db.close()
    const user = records.find((record) => record.value?.stsTokenManager)?.value
    if (!user) throw new Error('Disposable QA session not found')
    return user
  })
}
