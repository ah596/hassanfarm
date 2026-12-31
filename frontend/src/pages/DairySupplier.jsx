import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { applyDairyChange, cacheDairyChange } from '../lib/dairyChanges';
import { dairySnapshot } from '../lib/dairySnapshot';
import { createPaymentAttempt } from '../lib/dairyPayment';
import { useAuth } from '../context/AuthContext';
import { dairyToday, milkRate } from '../../../shared/dairy.mjs';
import { Button, Card, Input, LoadingState } from '../components/ui';
import DairyCalendar from '../components/DairyCalendar';
import DairyPrimaryLayout from '../components/DairyPrimaryLayout';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';

const money = value => `Rs. ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const formatMilk = value => `${Number(value).toLocaleString('en-PK', { minimumFractionDigits: 1, maximumFractionDigits: 3 })} kg`;
const paymentLabels = { advance: 'Advance', payable: 'This month payable' };

function StatementRow({ label, value, tone, closing = false }) {
  return <div className={`dairy-statement-row${closing ? ' dairy-closing-row' : ''}`}>
    <dt className={closing && tone === 'due' ? 'dairy-balance-due' : undefined}>{label}</dt>
    <dd className={tone ? `dairy-balance-${tone}` : undefined}>{value}</dd>
  </div>;
}
const currentMonth = () => dairyToday().slice(0, 7);
const dateToday = () => dairyToday();
const shiftMonth = (month, delta) => {
  const [year, monthIndex] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthIndex - 1 + delta, 1)).toISOString().slice(0, 7);
};

export default function DairySupplier() {
  const { supplierId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const mutationLock = useRef(false);
  const paymentAttempt = useMemo(() => {
    let storage;
    try { storage = window.sessionStorage; } catch { storage = {}; }
    return createPaymentAttempt(storage, `dairy-payment:${user.uid}:${supplierId}`);
  }, [user.uid, supplierId]);
  const [month, setMonth] = useState(currentMonth());
  const url = `/dairy/suppliers/${supplierId}?month=${month}`;
  const [record, setRecord] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const requestId = useRef(0);
  const data = record?.url === url ? record.data : dairySnapshot(api, supplierId, month);
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(dateToday());
  const [notes, setNotes] = useState('');
  const [payment, setPayment] = useState('');
  const [paymentType, setPaymentType] = useState('advance');
  const [paymentError, setPaymentError] = useState('');
  const [editingPayment, setEditingPayment] = useState(null);
  const [paymentDate, setPaymentDate] = useState(dateToday());
  const [savingPayment, setSavingPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editEntry, setEditEntry] = useState(null);
  const [entryError, setEntryError] = useState('');
  const [confirmEntryDelete, setConfirmEntryDelete] = useState(false);
  const dayDialog = useRef(null);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoadError(null);
    try {
      const response = await api.get(url, { showLoader: false });
      if (id === requestId.current) setRecord({ url, data: response.data });
    } catch (err) {
      if (id === requestId.current) setLoadError({ url, message: err.response?.data?.message || err.message });
    }
  }, [url]);
  useEffect(() => {
    setEditEntry(null); setQuantity(''); setNotes(''); setPayment(''); setEditingPayment(null); setPaymentDate(dateToday());
    setPaymentType('advance'); setPaymentError(''); setEntryError(''); setConfirmEntryDelete(false);
    setDate(month === currentMonth() ? dateToday() : `${month}-01`);
    load();
    return () => { requestId.current += 1; };
  }, [load, month]);

  useEffect(() => {
    const dialog = dayDialog.current;
    if (editEntry && dialog && !dialog.open) dialog.showModal();
  }, [editEntry]);

  const commit = change => {
    requestId.current += 1;
    const next = applyDairyChange(data, change);
    setRecord({ url, data: next }); setLoadError(null);
    api.prime(url, next, user.uid);
    cacheDairyChange(api, user.uid, supplierId, change);
  };
  const resetForm = () => {
    if (dayDialog.current?.open) dayDialog.current.close();
    setEditEntry(null);
    setQuantity('');
    setNotes('');
    setEntryError('');
    setConfirmEntryDelete(false);
  };
  const saveEntry = async (markNaga = false) => {
    if (mutationLock.current) return;
    const existing = monthly.calendar.find(row => row.id === editEntry);
    const kg = markNaga ? 0 : Number(quantity);
    if (!canCollectMilk && !existing) return setEntryError('Activate this supplier before recording new milk.');
    if (!markNaga && (!Number.isFinite(kg) || kg <= 0 || kg > 1000000)) return setEntryError('Enter a valid milk quantity greater than zero.');
    if (!date.startsWith(month)) return setEntryError('Choose a date from the selected month.');
    if (!existing && monthly.calendar.some(row => row.id && row.date === date)) return setEntryError('A milk record already exists for this date.');
    mutationLock.current = true;
    setSaving(true);
    setEntryError('');
    try {
      const response = await api.post(`/dairy/suppliers/${supplierId}/entries`, { date, quantityKg: kg, notes, entryId: existing?.id, createOnly: !existing?.id }, { timeout: 15000, showLoader: false });
      commit(response.data);
      toast.success(markNaga ? 'Marked naga' : 'Milk entry saved');
      resetForm();
    } catch (err) {
      setEntryError(err.response?.data?.message || err.message);
    } finally { mutationLock.current = false; setSaving(false); }
  };
  const selectCalendarDay = ({ date: day, row }) => {
    setDate(day);
    setQuantity(Number(row?.quantityKg) > 0 ? String(row.quantityKg) : '');
    setNotes(row?.notes || '');
    setEditEntry(row?.id || `new-${day}`);
  };
  const remove = async id => {
    if (mutationLock.current) return;
    mutationLock.current = true; setSaving(true);
    setEntryError('');
    try { const response = await api.delete(`/dairy/suppliers/${supplierId}/entries/${id}`, { showLoader: false }); commit(response.data); toast.success('Milk entry deleted'); if (editEntry === id) resetForm(); }
    catch (err) { setEntryError(err.response?.data?.message || err.message); }
    finally { mutationLock.current = false; setSaving(false); }
  };
  const resetPaymentForm = () => {
    setEditingPayment(null);
    setPayment('');
    setPaymentDate(dateToday());
    setPaymentType('advance');
    setPaymentError('');
  };
  const savePayment = async event => {
    event.preventDefault();
    if (mutationLock.current) return;
    if (!Number.isFinite(Number(payment)) || Number(payment) <= 0) return setPaymentError('Enter an amount greater than 0.');
    if (!paymentDate) return setPaymentError('Choose a payment date.');
    if (month > currentMonth() || paymentDate > dateToday()) return setPaymentError('Choose a payment date and month that have already started.');
    setPaymentError('');
    mutationLock.current = true; setSavingPayment(true);
    const payload = { month, amountPaid: payment, paymentDate, paymentType };
    try {
      const response = editingPayment
        ? await api.put(`/dairy/suppliers/${supplierId}/payments/${editingPayment.id}`, payload, { timeout: 15000, showLoader: false })
        : await api.post(`/dairy/suppliers/${supplierId}/payments`, paymentAttempt.body(payload), { timeout: 15000, showLoader: false });
      commit(response.data);
      if (!editingPayment) paymentAttempt.complete();
      toast.success(editingPayment ? 'Payment updated' : 'Payment saved');
      if (editingPayment) resetPaymentForm();
      else setPayment('');
    }
    catch (err) { setPaymentError(err.response?.data?.message || 'Payment could not be confirmed. Retry with the same details.'); }
    finally { mutationLock.current = false; setSavingPayment(false); }
  };
  const startPaymentEdit = row => {
    setEditingPayment(row); setPayment(String(row.amountPaid)); setPaymentDate(row.paymentDate || dateToday());
    setPaymentType(row.paymentType || 'advance');
    setPaymentError('');
    requestAnimationFrame(() => document.getElementById('dairy-payment-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const removePayment = async row => {
    if (mutationLock.current) return;
    const answer = await Swal.fire({ title: 'Delete payment?', text: 'This payment will be removed from paid totals and the balance will be recalculated.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete payment', confirmButtonColor: '#b91c1c' });
    if (!answer.isConfirmed || mutationLock.current) return;
    mutationLock.current = true; setSavingPayment(true);
    try {
      const response = await api.delete(`/dairy/suppliers/${supplierId}/payments/${row.id}`, { showLoader: false });
      commit(response.data);
      if (editingPayment?.id === row.id) resetPaymentForm();
      toast.success('Payment deleted');
    } catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { mutationLock.current = false; setSavingPayment(false); }
  };


  if (!data && loadError?.url === url) return <Card><p role="alert">{loadError.message}</p><Button onClick={load}>Retry</Button><Button variant="secondary" onClick={() => navigate('/dairy')}>Back to suppliers</Button></Card>;
  if (!data) return <LoadingState label="Loading supplier..." />;
  const { supplier, monthly, entries = [], payments = [] } = data;
  const canCollectMilk = supplier.status !== 'Inactive';
  const existingEntry = monthly.calendar.find(row => row.id === editEntry);
  const entryRate = milkRate(supplier, date, existingEntry);
  const { openingBalance, amountPaid, balance } = monthly.payment;
  const due = balance > 0;
  const totals = monthly.totalsThroughMonth;
  const titleMonth = new Date(`${month}-01T00:00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const firstMonth = [supplier.startDate, supplier.createdAt, ...entries.map(row => row.date), ...payments.map(row => row.month)]
    .filter(Boolean).reduce((first, value) => value.slice(0, 7) < first ? value.slice(0, 7) : first, month);
  const busy = saving || savingPayment;

  const copyStatement = async () => {
    const lines = [
      `${supplier.name} – ${titleMonth}`,
      `Milk: ${formatMilk(monthly.totalMilk)}`,
      `Amount: ${money(monthly.totalAmount)}`,
      `Opening balance: ${money(-openingBalance)}`,
      `Paid: ${money(amountPaid)}`,
      `${due ? 'Pending (still to pay)' : 'Remaining balance'}: ${money(Math.abs(balance))}`
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('Statement copied');
    } catch {
      toast.error('Copy not available here');
    }
  };

  return <div className="dairy-supplier-page">
    {loadError?.url === url && <div role="alert">Could not refresh supplier data. <Button onClick={load}>Retry</Button></div>}
    <div className="dairy-supplier-header">
      <div>
        <h1>{supplier.name}</h1>
        <p className="dairy-ledger-subtitle">Milk supplier · rate <b>{money(supplier.ratePerKg)}</b> per kg</p>
      </div>
      <nav className="dairy-month-switcher" aria-label="Statement month">
        <button type="button" disabled={busy || month <= firstMonth} onClick={() => setMonth(shiftMonth(month, -1))}>Previous</button>
        <strong>{titleMonth}</strong>
        <button type="button" disabled={busy} onClick={() => setMonth(shiftMonth(month, 1))}>Next</button>
      </nav>
    </div>
    <DairyPrimaryLayout
      main={<>
        <div className="dairy-summary-strip">
          <div><span>Total milk</span><strong>{formatMilk(monthly.totalMilk)}</strong></div>
          <div><span>Total amount</span><strong>{money(monthly.totalAmount)}</strong></div>
          <div><span>Received days</span><strong>{monthly.receivedDays}</strong></div>
          <div><span>Naga days</span><strong>{monthly.nagaDays}</strong></div>
        </div>
        <DairyCalendar month={month} rows={monthly.calendar} today={dateToday()} canCollectMilk={canCollectMilk} busy={busy} onSelect={selectCalendarDay} />
        {!canCollectMilk && <p className="dairy-ledger-subtitle">Milk collection paused. Payments and previous record corrections remain available.</p>}
      </>}
      statement={<>
        <Card className="dairy-ledger-card">
          <h2 className="dairy-statement-heading">Monthly statement <span>{titleMonth}</span></h2>
          <dl>
            <StatementRow label={openingBalance > 0 ? 'Opening pending' : 'Advance'} value={money(Math.abs(openingBalance))} tone={openingBalance > 0 ? 'due' : undefined} />
            <StatementRow label="This month total" value={`− ${money(monthly.totalAmount)}`} />
            {amountPaid > 0 && <StatementRow label="Payments" value={`+ ${money(amountPaid)}`} />}
            <StatementRow label={due ? 'Pending (still to pay)' : 'Remaining balance'} value={money(Math.abs(balance))} tone={due ? 'due' : 'advance'} closing />
          </dl>
          <p className="dairy-balance-note">{due
            ? 'The milk bill is more than the advance, so this amount is still to be paid.'
            : 'This month’s total is cut from the advance. What is left is the remaining balance.'}</p>
          <div className="dairy-all-months">
            <h3>All months total</h3>
            {totals && <dl>
              <StatementRow label="Total milk" value={formatMilk(totals.totalMilk)} />
              <StatementRow label="Total amount" value={money(totals.totalAmount)} />
              <StatementRow label="Total payments" value={money(totals.amountPaid)} />
              <StatementRow label={due ? 'Overall pending' : 'Overall advance left'} value={money(Math.abs(balance))} tone={due ? 'due' : 'advance'} />
            </dl>}
          </div>
          <p className="dairy-payment-note">Payment applies to {titleMonth}. Extra payment becomes advance.</p>
          <form id="dairy-payment-form" onSubmit={savePayment}>
            <fieldset className="dairy-payment-modes" disabled={busy || month > currentMonth()}>
              <legend className="sr-only">Payment type</legend>
              {Object.entries(paymentLabels).map(([value, label]) => (
                <label key={value}>
                  <input type="radio" className="sr-only" name="paymentType" value={value} checked={paymentType === value} onChange={() => setPaymentType(value)} />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <p className="dairy-payment-hint">{paymentType === 'advance'
              ? 'Paid ahead. It adds to the advance carried forward.'
              : 'Pays this month’s milk bill. Any extra becomes advance.'}</p>
            <Input label="Payment date" type="date" max={dateToday()} value={paymentDate} onChange={event => setPaymentDate(event.target.value)} required disabled={busy || month > currentMonth()} />
            <Input label="Amount paid (Rs.)" type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="0" value={payment} onChange={event => setPayment(event.target.value)} required disabled={busy || month > currentMonth()} />
            <div className="dairy-ledger-error" role="alert">{paymentError}</div>
            <Button className="dairy-ledger-primary" type="submit" disabled={busy || month > currentMonth()}>
              {savingPayment ? 'Saving...' : editingPayment ? 'Update payment' : 'Save payment'}
            </Button>
            {editingPayment && <button className="dairy-ledger-link" type="button" disabled={busy} onClick={resetPaymentForm}>Cancel edit</button>}
          </form>
          <button className="dairy-ledger-link" type="button" onClick={copyStatement}>Copy statement for WhatsApp</button>
        </Card>
        <Card className="dairy-ledger-card">
          <h2>Payment history</h2>
          {monthly.payments?.length ? <ul className="dairy-payment-history">
            {monthly.payments.map(row => (
              <li key={row.id}>
                <div>
                  <span>{row.paymentDate || row.createdAt?.slice(0, 10) || '—'}</span>
                  {row.paymentType && <em>{paymentLabels[row.paymentType]}</em>}
                </div>
                <b>{money(row.amountPaid)}</b>
                <div className="dairy-history-actions">
                  <button type="button" disabled={busy} onClick={() => startPaymentEdit(row)} aria-label="Edit payment">Edit</button>
                  <button type="button" disabled={busy} onClick={() => removePayment(row)} aria-label="Delete payment">Delete</button>
                </div>
              </li>
            ))}
          </ul> : <p className="dairy-ledger-empty">No payments recorded for this month yet.</p>}
        </Card>
      </>}
    />
    {editEntry && <dialog ref={dayDialog} className="dairy-day-dialog" aria-labelledby="dairy-day-title" onCancel={event => {
      event.preventDefault();
      if (!busy) resetForm();
    }}>
      <form onSubmit={event => { event.preventDefault(); void saveEntry(); }}>
        <h2 id="dairy-day-title">{date}</h2>
        <p className="dairy-ledger-subtitle">Rate {money(entryRate)} per kg</p>
        <Input label="Milk received (kg)" type="number" min="0" max="1000000" step="0.001" inputMode="decimal" value={quantity} onChange={event => setQuantity(event.target.value)} autoFocus disabled={busy} />
        <div className="dairy-dialog-buttons">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => saveEntry(true)}>Mark naga</Button>
          <Button type="submit" className="dairy-ledger-primary" disabled={busy}>{saving ? 'Saving...' : 'Save'}</Button>
        </div>
        {entryError && <div className="dairy-ledger-error" role="alert">{entryError}</div>}
        <div className="dairy-dialog-buttons">
          <Button type="button" variant="secondary" disabled={busy} onClick={resetForm}>Cancel</Button>
        </div>
        {existingEntry && (confirmEntryDelete
          ? <div className="dairy-dialog-buttons">
              <button type="button" className="dairy-ledger-link" disabled={busy} onClick={() => setConfirmEntryDelete(false)}>Keep entry</button>
              <button type="button" className="dairy-ledger-link dairy-delete-link" disabled={busy} onClick={() => remove(existingEntry.id)}>Confirm delete</button>
            </div>
          : <button type="button" className="dairy-ledger-link dairy-delete-link" disabled={busy} onClick={() => setConfirmEntryDelete(true)}>Delete entry</button>)}
      </form>
    </dialog>}
  </div>;
}
