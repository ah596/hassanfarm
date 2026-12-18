// Retain the same request ID after an uncertain network failure, including reloads.
const paymentId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

export function createPaymentAttempt(storage, storageKey, newId = paymentId) {
  let pending;
  try { pending = JSON.parse(storage.getItem(storageKey) || 'null'); } catch { /* Storage may be unavailable. */ }
  return {
    body(payload) {
      const fingerprint = JSON.stringify([payload.month, Number(payload.amountPaid), payload.paymentDate, payload.notes || '']);
      if (pending?.fingerprint !== fingerprint) {
        pending = { fingerprint, requestId: newId() };
        try { storage.setItem(storageKey, JSON.stringify(pending)); } catch { /* Keep it in memory. */ }
      }
      return { ...payload, requestId: pending.requestId };
    },
    complete() {
      pending = undefined;
      try { storage.removeItem(storageKey); } catch { /* Keep it in memory. */ }
    }
  };
}
