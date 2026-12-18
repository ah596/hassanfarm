import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { applyDairyChange, cacheDairyChange } from '../lib/dairyChanges';
import { dairySnapshot } from '../lib/dairySnapshot';
import { createPaymentAttempt } from '../lib/dairyPayment';
import { useAuth } from '../context/AuthContext';
import { dairyToday, milkAmount, milkRate } from '../../../shared/dairy.mjs';
import { Button, Card, Input, LoadingState, Textarea } from '../components/ui';
import DairyCalendar from '../components/DairyCalendar';
import DairyPrimaryLayout from '../components/DairyPrimaryLayout';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';

const money = value => `Rs. ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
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
  const [editingPayment, setEditingPayment] = useState(null);
  const [paymentDate, setPaymentDate] = useState(dateToday());
  const [savingPayment, setSavingPayment] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editEntry, setEditEntry] = useState(null);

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
    setDate(month === currentMonth() ? dateToday() : `${month}-01`);
    load();
    return () => { requestId.current += 1; };
  }, [load, month]);

  const commit = change => {
    requestId.current += 1;
    const next = applyDairyChange(data, change);
    setRecord({ url, data: next }); setLoadError(null);
    api.prime(url, next, user.uid);
    cacheDairyChange(api, user.uid, supplierId, change);
  };
  const resetForm = () => { setEditEntry(null); setDate(month === currentMonth() ? dateToday() : `${month}-01`); setQuantity(''); setNotes(''); };
  const saveEntry = async event => {
    event?.preventDefault(); if (mutationLock.current) return; const existing = monthly.calendar.find(row => row.id === editEntry); if (data?.supplier?.status === 'Inactive' && !existing) return toast.error('Activate this supplier before recording new milk.'); if (quantity === '' || !Number.isFinite(Number(quantity)) || Number(quantity) < 0 || Number(quantity) > 1000000) return toast.error('Enter a valid milk quantity.'); if (!date.startsWith(month)) return toast.error('Choose a date from the selected month.'); if (!existing && monthly.calendar.some(row => row.id && row.date === date)) return toast.error('A milk record already exists for this date.'); mutationLock.current = true; setSaving(true);
    try {
      const response = await api.post(`/dairy/suppliers/${supplierId}/entries`, { date, quantityKg: quantity, notes, entryId: existing?.id, createOnly: !existing?.id }, { timeout: 15000, showLoader: false });
      commit(response.data);
      toast.success(existing ? 'Milk entry updated' : 'Milk entry saved');
      resetForm();
    } catch (err) {
      Swal.fire({ icon: 'error', title: 'Could not save milk entry', text: err.response?.data?.message || err.message, confirmButtonColor: '#001e00' });
    } finally { mutationLock.current = false; setSaving(false); }
  };
  const editKey = row => row.id || `new-${row.date}`;
  const startEdit = row => { setDate(row.date); setQuantity(String(row.quantityKg ?? '')); setNotes(row.notes || ''); setEditEntry(editKey(row)); };
  const selectCalendarDay = cell => {
    startEdit(cell.row || { date: cell.date });
    requestAnimationFrame(() => document.getElementById('dairy-entry-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const remove = async id => {
    if (mutationLock.current) return;
    const answer = await Swal.fire({ title: 'Delete milk entry?', icon: 'warning', showCancelButton: true, confirmButtonColor: '#b91c1c', cancelButtonColor: '#001e00' });
    if (!answer.isConfirmed || mutationLock.current) return;
    mutationLock.current = true; setSaving(true);
    try { const response = await api.delete(`/dairy/suppliers/${supplierId}/entries/${id}`, { showLoader: false }); commit(response.data); toast.success('Milk entry deleted'); if (editEntry === id) resetForm(); }
    catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { mutationLock.current = false; setSaving(false); }
  };
  const savePayment = async event => {
    event.preventDefault();
    if (mutationLock.current) return;
    if (!Number.isFinite(Number(payment)) || Number(payment) <= 0) return toast.error('Enter a payment greater than zero.');
    mutationLock.current = true; setSavingPayment(true);
    try {
      const response = editingPayment
        ? await api.put(`/dairy/suppliers/${supplierId}/payments/${editingPayment.id}`, { month, amountPaid: payment, paymentDate }, { timeout: 15000, showLoader: false })
        : await api.post(`/dairy/suppliers/${supplierId}/payments`, paymentAttempt.body({ month, amountPaid: payment, paymentDate }), { timeout: 15000, showLoader: false });
      commit(response.data);
      paymentAttempt.complete(); toast.success(editingPayment ? 'Payment updated' : 'Payment saved');
      setPayment(''); setEditingPayment(null); setPaymentDate(dateToday());
    }
    catch (err) { toast.error(`${err.response?.data?.message || err.message}. Retry with the same details if the payment was not confirmed.`); }
    finally { mutationLock.current = false; setSavingPayment(false); }
  };
  const startPaymentEdit = row => {
    setEditingPayment(row); setPayment(String(row.amountPaid)); setPaymentDate(row.paymentDate || dateToday());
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
      if (editingPayment?.id === row.id) { setEditingPayment(null); setPayment(''); }
      toast.success('Payment deleted');
    } catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { mutationLock.current = false; setSavingPayment(false); }
  };


  if (!data && loadError?.url === url) return <Card><p role="alert">{loadError.message}</p><Button onClick={load}>Retry</Button><Button variant="secondary" onClick={() => navigate('/dairy')}>Back to suppliers</Button></Card>;
  if (!data) return <LoadingState label="Loading supplier..." />;
  const { supplier, monthly, account } = data;
  const canCollectMilk = supplier.status !== 'Inactive';
  const existingEntry = monthly.calendar.find(row => row.id === editEntry);
  const entryRate = milkRate(supplier, date, existingEntry);
  const remaining = Math.max(0, monthly.payment.balance);
  const advance = Math.max(0, -monthly.payment.balance);
  const titleMonth = new Date(`${month}-01T00:00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' });


  return <div className="dairy-supplier-page space-y-4 sm:space-y-5">
    {loadError?.url === url ? <div role="alert">Could not refresh supplier data. <Button onClick={load}>Retry</Button></div> : null}
    <div className="dairy-supplier-header">
      <div><h2>{supplier.name}</h2><p>Milk supplier · rate {money(supplier.ratePerKg)} per kg</p></div>
      <div className="dairy-month-switcher">
        <button type="button" disabled={saving || savingPayment} onClick={() => setMonth(shiftMonth(month, -1))}>Previous</button>
        <strong>{titleMonth}</strong>
        <button type="button" disabled={saving || savingPayment} onClick={() => setMonth(shiftMonth(month, 1))}>Next</button>
      </div>
    </div>
    <DairyPrimaryLayout
      main={<>
        <div className="dairy-summary-strip">
          <div><span>Total milk</span><strong>{monthly.totalMilk.toLocaleString()} kg</strong></div>
          <div><span>Total amount</span><strong>{money(monthly.totalAmount)}</strong></div>
          <div><span>Received days</span><strong>{monthly.receivedDays}</strong></div>
          <div><span>Naga days</span><strong>{monthly.nagaDays}</strong></div>
        </div>
        <DairyCalendar month={month} rows={monthly.calendar} today={dateToday()} startDate={monthly.startDate} canCollectMilk={canCollectMilk} selectedDate={editEntry ? date : null} onSelect={selectCalendarDay} />
      </>}
      statement={<Card className="dairy-statement-card"><form id="dairy-payment-form" className="grid gap-3" onSubmit={savePayment}>
        <div className="text-lg font-bold">{editingPayment ? 'Edit payment' : 'Monthly statement'}</div>
        <div className="grid grid-cols-[1fr_auto] gap-2 text-sm">
          <span>{monthly.payment.openingBalance < 0 ? 'Opening advance' : 'Opening remaining'}</span><b>{money(Math.abs(monthly.payment.openingBalance || 0))}</b>
          <span>Milk amount this month</span><b>{money(monthly.totalAmount)}</b>
          <span>Payable after opening balance</span><b>{money(monthly.payment.totalPayable)}</b>
          <span>Payments for this month</span><b>{money(monthly.payment.amountPaid)}</b>
          <span>{advance ? 'Advance carried forward' : 'Remaining carried forward'}</span><b>{money(advance || remaining)}</b>
        </div>
        <div className="text-sm font-semibold">{monthly.payment.status}</div>
        <p className="text-sm text-[#3a8a3a]">Payment applies to {titleMonth}. Extra payment becomes advance.</p>
        <Input label="Payment date" type="date" max={dateToday()} value={paymentDate} onChange={e => setPaymentDate(e.target.value)} required disabled={savingPayment} />
        <Input label="Amount paid (Rs.)" type="number" min="0.01" step="0.01" value={payment} onChange={e => setPayment(e.target.value)} required disabled={savingPayment} />
        <Button type="submit" disabled={savingPayment || saving || month > currentMonth()}>{savingPayment ? 'Saving...' : editingPayment ? 'Update payment' : 'Save payment'}</Button>{editingPayment ? <Button type="button" variant="secondary" disabled={savingPayment} onClick={() => { setEditingPayment(null); setPayment(''); setPaymentDate(dateToday()); }}>Cancel edit</Button> : null}
      </form>
      {account ? <p className="mt-4 border-t pt-3 text-sm font-semibold">All months: {account.balance < 0 ? 'Advance' : 'Remaining'} {money(Math.abs(account.balance))}</p> : null}
      </Card>}
    />
    <div className="dairy-detail-actions grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
      {editEntry ? <Card><form id="dairy-entry-form" className="grid gap-4" onSubmit={saveEntry}><div className="text-lg font-bold">{existingEntry ? 'Edit milk entry' : 'Add milk entry'}</div><Input label="Date" type="date" max={dateToday()} value={date} disabled required /><Input label="Milk quantity (Kg)" type="number" min="0" max="1000000" step="0.001" value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="e.g. 1.25" required /><div className="rounded-xl bg-[#f0faf0] p-3 text-sm">Rate: <b>{money(entryRate)} / Kg</b><br />Daily amount: <b>{money(milkAmount(Number(quantity) || 0, entryRate))}</b></div><Textarea label="Notes" rows="2" value={notes} onChange={e => setNotes(e.target.value)} /><div className="flex flex-col gap-2 sm:flex-row"><Button className="w-full sm:w-auto" type="submit" disabled={saving}>{saving ? 'Saving...' : existingEntry ? 'Update entry' : 'Save milk'}</Button><Button className="w-full sm:w-auto" type="button" variant="secondary" onClick={resetForm}>Cancel</Button>{existingEntry ? <Button className="w-full sm:w-auto" type="button" variant="danger" disabled={saving || savingPayment} onClick={() => remove(existingEntry.id)}>Delete</Button> : null}</div></form></Card> : null}
      {!canCollectMilk && !editEntry ? <Card><div className="text-lg font-bold">Milk collection paused</div><p className="mt-2 text-sm text-[#3a8a3a]">This supplier is inactive. Payments and previous record corrections remain available.</p></Card> : null}
        <Card><div className="mb-3 text-lg font-bold">Payment history</div>
          {monthly.payments?.length ? <div className="space-y-3">{monthly.payments.map(row => <div key={row.id} className="rounded-xl border border-[#d6f0d6] p-3">
            <div className="flex items-center justify-between gap-3 text-sm"><span>{row.paymentDate || row.createdAt?.slice(0, 10) || '-'}</span><b>{money(row.amountPaid)}</b></div>
            <div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={saving || savingPayment} onClick={() => startPaymentEdit(row)}>Edit payment</Button><Button variant="danger" disabled={saving || savingPayment} onClick={() => removePayment(row)}>Delete payment</Button></div>
          </div>)}</div> : <p className="text-sm text-[#3a8a3a]">No payments allocated to this month.</p>}
        </Card>
    </div>
  </div>;
}
