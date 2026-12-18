// Match set(..., { merge: true }) for the plain JSON maps accepted by our schemas.
// Arrays/null/scalars replace; an explicitly empty map clears that map.
export function mergeDocument(existing, patch) {
  const result = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    if (value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length) {
      Object.defineProperty(result, key, { value: mergeDocument(existing?.[key], value), enumerable: true, writable: true, configurable: true });
    } else {
      Object.defineProperty(result, key, { value, enumerable: true, writable: true, configurable: true });
    }
  }
  return result;
}
