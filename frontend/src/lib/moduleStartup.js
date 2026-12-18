// Background preparation shares the normal scoped request cache with page reads.
// A slow/unavailable module must not hold authenticated navigation hostage.
export function createModuleStartup(api, currentUid) {
  let session;
  const reset = () => { session = undefined; };
  const start = uid => {
    if (session?.uid === uid) return session.promise;
    const next = { uid };
    session = next;
    next.promise = Promise.allSettled(['/dashboard', '/crops', '/dairy/suppliers'].map(url =>
      api.get(url, { showLoader: false, timeout: 20000 })
    )).then(results => {
      if (session === next && (currentUid() !== uid || results.some(result => result.status === 'rejected'))) reset();
    });
    return next.promise;
  };
  return { start, reset };
}
