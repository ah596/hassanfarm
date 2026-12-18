export function filterAnimals(animals, { q = '', type, gender, status } = {}) {
  const search = q.toLowerCase();
  return animals.filter(animal => (!type || animal.type === type)
    && (!gender || animal.gender === gender) && (!status || animal.status === status)
    && (!search || [animal.animalId, animal.name, animal.breed, animal.color, animal.status]
      .some(value => value && String(value).toLowerCase().includes(search))));
}
export function insertByDate(rows, record, field = 'date') {
  return [...rows.filter(row => row.id !== record.id), record]
    .sort((a, b) => (new Date(b[field]).getTime() || 0) - (new Date(a[field]).getTime() || 0));
}
