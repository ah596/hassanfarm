export function groupRecords(records, field) {
  const groups = new Map();
  for (const record of records) {
    const key = record[field];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return groups;
}
