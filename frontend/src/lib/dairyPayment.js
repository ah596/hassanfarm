// Retain the same request ID after an uncertain network failure, including reloads.
const paymentId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

export function createPaymentAttempt(storage, storageKey, newId = paymentId) {
  let pending;
  try { pending = JSON.parse(storage.getItem(storageKey) || 'null'); } catch { /* Storage may be unavailable. */ }
  return {
    body(payload) {
      const details = [payload.month, Number(payload.amountPaid), payload.paymentDate, payload.notes || ''];
      // Keep the original fingerprint for untyped and advance attempts across upgrades.
      if (payload.paymentType === 'payable') details.push(payload.paymentType);
      const fingerprint = JSON.stringify(details);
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
