// Memory-only, per-session reuse. Writes expire responses while keeping visible
// snapshots. Replacing entries also detaches requests started before the edit.
export function createReadCache({ now = Date.now, maxAgeMs = 30000, maxEntries = 20, maxEntryChars = 1000000 } = {}) {
  const entries = new Map();
  let scope;
  const mutations = new Set();
  const isMutating = key => [...mutations].some(match => match(key));

  const clear = () => entries.clear();
  const invalidate = matches => {
    for (const [key, entry] of entries) {
      if (!matches(key)) continue;
      if (!entry.response) entries.delete(key);
      else entries.set(key, { response: entry.response, pending: false, expires: 0, promise: Promise.resolve(entry.response) });
    }
  };
  const setScope = next => {
    if (scope !== next) { scope = next; clear(); }
  };
  const peek = key => entries.get(key)?.response;
  const prime = (key, response) => {
    if (isMutating(key)) return;
    entries.delete(key);
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
    entries.set(key, { response, pending: false, expires: now() + maxAgeMs, promise: Promise.resolve(response) });
  };
  const beginMutation = (matches = () => true) => {
    const match = key => matches(key);
    mutations.add(match);
    invalidate(match);
    let finished = false;
    return () => {
      if (finished) return;
      finished = true;
      mutations.delete(match);
      invalidate(match);
    };
  };
  const read = (key, load) => {
    if (isMutating(key)) return Promise.resolve().then(load);
    const existing = entries.get(key);
    if (existing && (existing.pending || existing.expires > now())) return existing.promise;
    entries.delete(key);
    while (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
    const entry = { pending: true, expires: 0, response: existing?.response };
    entry.promise = Promise.resolve().then(load).then(response => {
      if (entries.get(key) === entry) {
        const size = typeof response.data === 'string' ? response.data.length : JSON.stringify(response.data ?? null).length;
        if (size > maxEntryChars) entries.delete(key);
        else { entry.response = response; entry.pending = false; entry.expires = now() + maxAgeMs; }
      }
      return response;
    }).catch(error => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
    entries.set(key, entry);
    return entry.promise;
  };
  return { read, peek, prime, setScope, clear, beginMutation };
}
