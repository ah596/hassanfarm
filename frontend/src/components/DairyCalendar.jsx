import { buildDairyCalendar } from '../lib/dairyCalendar';

const statusClass = status => status === 'Received' ? 'received' : status === 'Naga' ? 'naga' : status === 'Pending' ? 'pending' : 'neutral';

export default function DairyCalendar({ month, rows, today, canCollectMilk, busy, onSelect }) {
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
    <div className="dairy-calendar-grid">
      {calendar.weekdays.map(day => <span className="dairy-calendar-weekday" key={day}>{day}</span>)}
      {calendar.cells.map((cell, index) => {
        if (!cell) return <span key={`blank-${index}`} className="dairy-calendar-blank" aria-hidden="true" />;
        const existing = Boolean(cell.row?.id);
        const selectable = !busy && !cell.isFuture && (existing || (canCollectMilk && Boolean(cell.status)));
        const label = cell.status || '';
        const received = label === 'Received';
        const amount = Number(cell.row?.amount || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 });
        return <button
          key={cell.date}
          type="button"
          className={`dairy-calendar-day ${statusClass(cell.status)} ${!label ? 'future' : ''}`}
          disabled={!selectable}
          onClick={() => onSelect(cell)}
          aria-label={`${cell.date}, ${received ? `Received, ${cell.row.quantityKg} kg, Rs. ${amount}` : label || (cell.isFuture ? 'upcoming' : 'no collection')}`}
        >
          <span className="dairy-calendar-day-top"><strong>{cell.day}</strong>{received && <i aria-hidden="true" />}</span>
          {received ? <span className="dairy-calendar-amounts">
            <span>kg <b>{cell.row.quantityKg}</b></span>
            <span>Rs. <b>{amount}</b></span>
          </span> : label && <small>{label}</small>}
        </button>;
      })}
    </div>
  </section>;
}
