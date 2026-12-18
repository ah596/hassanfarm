const moduleFor = url => {
  const path = new URL(url, 'http://local').pathname.replace(/^\/api(?=\/)/, '');
  if (/^\/crops(?:\/|$)/.test(path)) return 'crops';
  if (/^\/dairy(?:\/|$)/.test(path)) return 'dairy';
  if (/^\/(animals|expenses|feed|medicine|sales|dashboard|reports)(?:\/|$)/.test(path)) return 'farm';
  return null;
};
export function mutationAffects(url, key) {
  const target = moduleFor(url);
  if (!target) return true;
  try {
    const readUrl = JSON.parse(key)[1];
    return /\/bootstrap(?:[?]|$)/.test(readUrl) || moduleFor(readUrl) === target;
  } catch { return true; }
}
