export const dairyWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function buildDairyCalendar(month, rows = [], today) {
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const leadingBlanks = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const rowsByDate = new Map(rows.map(row => [row.date, row]));
  const cells = Array.from({ length: leadingBlanks }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const row = rowsByDate.get(date) || null;
    cells.push({ day, date, row, status: row?.status || null, isFuture: date > today });
  }

  return { weekdays: dairyWeekdays, cells };
}
