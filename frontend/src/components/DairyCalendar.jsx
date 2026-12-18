import { buildDairyCalendar } from '../lib/dairyCalendar';

const statusClass = status => status === 'Received' ? 'received' : status === 'Naga' ? 'naga' : status === 'Pending' ? 'pending' : 'neutral';

export default function DairyCalendar({ month, rows, today, startDate, canCollectMilk, selectedDate, onSelect }) {
  const calendar = buildDairyCalendar(month, rows, today);

  return <section className="dairy-calendar-card">
    <div className="dairy-calendar-heading">
      <h3>Daily milk record</h3>
      <div className="dairy-calendar-legend" aria-label="Milk record status legend">
        <span><i className="received" />Received</span>
        <span><i className="naga" />Naga</span>
        <span><i className="pending" />Pending</span>
      </div>
    </div>
    <div className="dairy-calendar-scroll">
      <div className="dairy-calendar-shell">
        <div className="dairy-calendar-weekdays">
          {calendar.weekdays.map(day => <span key={day}>{day}</span>)}
        </div>
        <div className="dairy-calendar-grid">
          {calendar.cells.map((cell, index) => {
            if (!cell) return <span key={`blank-${index}`} className="dairy-calendar-blank" aria-hidden="true" />;
            const existing = Boolean(cell.row?.id);
            const beforeStart = Boolean(startDate && cell.date < startDate);
            const selectable = !cell.isFuture && !beforeStart && (existing || canCollectMilk);
            const label = cell.status || '';
            return <button
              key={cell.date}
              type="button"
              className={`dairy-calendar-day ${statusClass(cell.status)} ${cell.isFuture || beforeStart ? 'future' : ''} ${selectedDate === cell.date ? 'selected' : ''}`}
              disabled={!selectable}
              onClick={() => onSelect(cell)}
              aria-label={`${cell.date}${label ? `, ${label}` : ''}`}
            >
              <strong>{cell.day}</strong>
              {label ? <small>{label}</small> : null}
            </button>;
          })}
        </div>
      </div>
    </div>
  </section>;
}
