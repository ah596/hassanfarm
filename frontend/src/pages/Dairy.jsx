import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { dairyToday } from '../../../shared/dairy.mjs';
import { dairyTotals } from '../lib/dairyTotals';
import { updateDairyDirectory } from '../lib/dairyChanges';
import { useAuth } from '../context/AuthContext';
import { Button, Card, Input, LoadingState, SectionHeader, Select, StatCard, Textarea } from '../components/ui';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';

const blank = { name: '', phone: '', address: '', startDate: '', ratePerKg: '', status: 'Active', notes: '' };
const money = value => `Rs. ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const today = dairyToday;

export default function Dairy() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [deletingSupplier, setDeletingSupplier] = useState(null);
  const milkLock = useRef(false);
  const [initialData] = useState(() => api.peek('/dairy/suppliers'));
  const [suppliers, setSuppliers] = useState(initialData?.suppliers || []); const [form, setForm] = useState(blank); const [showForm, setShowForm] = useState(false); const [loading, setLoading] = useState(!initialData); const [saving, setSaving] = useState(false); const [entryDate, setEntryDate] = useState(today()); const [quantities, setQuantities] = useState({}); const [savingSupplier, setSavingSupplier] = useState('');
  const load = async () => { const hasSnapshot = Boolean(api.peek('/dairy/suppliers')); setLoading(!hasSnapshot && !suppliers.length); try { setSuppliers((await api.get('/dairy/suppliers', { showLoader: !hasSnapshot })).data.suppliers); } catch (err) { toast.error(err.response?.data?.message || err.message); } finally { setLoading(false); } };
  useEffect(() => { load(); }, []);
  const change = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const commit = (supplierId, change) => {
    const next = updateDairyDirectory(suppliers, supplierId, change);
    setSuppliers(next);
    api.prime('/dairy/suppliers', { suppliers: next }, user.uid);
  };
  const openForm = supplier => {
    setEditingSupplier(supplier?.id || null);
    setForm(supplier ? Object.fromEntries(Object.keys(blank).map(key => [key, supplier[key] ?? blank[key]])) : blank);
    setShowForm(true);
    requestAnimationFrame(() => document.getElementById('dairy-supplier-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const submit = async event => {
    event.preventDefault(); if (milkLock.current) return; milkLock.current = true; setSaving(true);
    try {
      const payload = { ...form, ratePerKg: form.ratePerKg === '' ? 0 : form.ratePerKg };
      const response = editingSupplier ? await api.put(`/dairy/suppliers/${editingSupplier}`, payload, { showLoader: false }) : await api.post('/dairy/suppliers', payload, { showLoader: false });
      commit(response.data.supplier.id, { supplier: response.data.supplier });
      toast.success(editingSupplier ? 'Supplier updated' : 'Supplier added');
      setForm(blank); setShowForm(false); setEditingSupplier(null);
    } catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { milkLock.current = false; setSaving(false); }
  };
  const removeSupplier = async supplier => {
    if (milkLock.current) return;
    const answer = await Swal.fire({ title: 'Delete supplier?', text: 'This removes the supplier and their milk/payment records from Dairy views and totals.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Delete supplier', confirmButtonColor: '#b91c1c' });
    if (!answer.isConfirmed || milkLock.current) return;
    milkLock.current = true; setDeletingSupplier(supplier.id);
    try {
      await api.delete(`/dairy/suppliers/${supplier.id}`, { showLoader: false });
      commit(supplier.id, { deleted: true });
      if (editingSupplier === supplier.id) { setEditingSupplier(null); setShowForm(false); setForm(blank); }
      toast.success('Supplier deleted');
    } catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { milkLock.current = false; setDeletingSupplier(null); }
  };
  const saveMilk = async supplier => {
    if (milkLock.current) return;
    const quantityKg = quantities[supplier.id];
    if (quantityKg === '' || quantityKg === undefined) return toast.error('Enter milk quantity first.');
    milkLock.current = true; setSavingSupplier(supplier.id);
    try {
      const response = await api.post(`/dairy/suppliers/${supplier.id}/entries`, { date: entryDate, quantityKg }, { showLoader: false });
      commit(supplier.id, response.data);
      toast.success(`${supplier.name}'s milk saved`);
      setQuantities(current => ({ ...current, [supplier.id]: '' }));
    } catch (err) { toast.error(err.response?.data?.message || err.message); }
    finally { milkLock.current = false; setSavingSupplier(''); }
  };
  const busy = saving || Boolean(deletingSupplier) || Boolean(savingSupplier);
  const totals = dairyTotals(suppliers);
  const supplierForm = <Card><form className="grid gap-4" onSubmit={submit}><div className="flex items-center justify-between"><div className="text-lg font-bold">{editingSupplier ? 'Edit milk supplier' : 'Add milk supplier'}</div>{suppliers.length ? <Button type="button" variant="secondary" disabled={busy} onClick={() => { setShowForm(false); setEditingSupplier(null); setForm(blank); }}>Close</Button> : null}</div><Input label="Supplier name *" value={form.name} onChange={change('name')} required /><Input label="Phone number" value={form.phone} onChange={change('phone')} /><Input label="Address / village" value={form.address} onChange={change('address')} /><Input label="Start date" type="date" value={form.startDate} onChange={change('startDate')} /><Input label={`Milk rate per Kg (Rs.)${form.status === 'Active' ? ' *' : ''}`} type="number" min={form.status === 'Active' ? '0.01' : '0'} step="0.01" value={form.ratePerKg} onChange={change('ratePerKg')} required={form.status === 'Active'} /><Select label="Status" value={form.status} onChange={change('status')}><option>Active</option><option>Inactive</option></Select><Textarea label="Notes" rows="2" value={form.notes} onChange={change('notes')} /><Button type="submit" disabled={saving}>{saving ? 'Saving...' : editingSupplier ? 'Update supplier' : 'Add supplier'}</Button></form></Card>;
  return <div className="mx-auto max-w-7xl space-y-5 sm:space-y-6"><SectionHeader title="Dairy / Milk Collection" subtitle="Enter today's milk for every supplier directly from this page." action={suppliers.length && !showForm ? <Button className="w-full sm:w-auto" disabled={busy} onClick={() => openForm(null)}>+ Add supplier</Button> : null} />{loading ? <LoadingState label="Loading suppliers..." /> : <><div className="grid grid-cols-2 gap-3 xl:grid-cols-4"><StatCard title="Milk this month" value={`${totals.totalMilk.toLocaleString()} Kg`} /><StatCard title="Milk amount this month" value={money(totals.totalAmount)} /><StatCard title="Total remaining" value={money(totals.remaining)} /><StatCard title="Total advance" value={money(totals.advance)} /></div>{!suppliers.length || showForm ? <div id="dairy-supplier-form" className={suppliers.length ? 'max-w-md' : 'mx-auto max-w-md'}>{supplierForm}</div> : null}<Card><div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><div className="text-lg font-bold">Daily milk entry</div><div className="text-sm text-[#3a8a3a]">Zero milk or a missing past day is Naga. Save the daily total; saving again replaces it.</div></div><Input label="Entry date" type="date" max={today()} value={entryDate} onChange={event => setEntryDate(event.target.value)} className="sm:w-48" /></div>{suppliers.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{suppliers.map(supplier => { const accountBalance = Number(supplier.account?.balance ?? supplier.totalRemaining ?? 0); return <div key={supplier.id} className="rounded-2xl border border-[#d6f0d6] bg-[#effbf2] p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><button type="button" onClick={() => navigate(`/dairy/${supplier.id}`)} className="min-w-0 text-left"><div className="break-words text-xl font-bold">{supplier.name}</div><div className="mt-1 text-sm font-medium text-[#006d61]">Rate: {money(supplier.ratePerKg)} / Kg</div></button><span className="shrink-0 rounded-full bg-[#ccf8df] px-3 py-1.5 text-xs font-semibold text-[#006d61]">{supplier.status === 'Inactive' ? 'Inactive' : `Naga: ${supplier.monthly?.nagaDays || 0}`}</span></div><div className="mt-3 flex flex-wrap gap-2"><Button variant="secondary" disabled={busy} onClick={() => openForm(supplier)}>Edit supplier</Button><Button variant="danger" disabled={busy || accountBalance !== 0} title={accountBalance !== 0 ? 'Settle remaining or advance balance before deleting' : undefined} onClick={() => removeSupplier(supplier)}>{deletingSupplier === supplier.id ? 'Deleting...' : accountBalance !== 0 ? 'Settle before delete' : 'Delete supplier'}</Button></div>{supplier.status === 'Active' ? <div className="mt-5 flex gap-2"><input type="number" min="0" max="1000000" step="0.001" value={quantities[supplier.id] || ''} onChange={event => setQuantities(current => ({ ...current, [supplier.id]: event.target.value }))} placeholder="Today's milk (Kg)" className="min-w-0 flex-1 rounded-xl border border-[#e1f3e5] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#001e00]" /><Button onClick={() => saveMilk(supplier)} disabled={busy}>{savingSupplier === supplier.id ? 'Saving...' : 'Save'}</Button></div> : null}<div className="mt-5 text-sm"><div className="mb-2 font-semibold text-[#006d61]">This month</div><div className="grid grid-cols-[1fr_auto] gap-y-1 text-[#43877d]"><span>Total Milk</span><b className="text-[#006d61]">{Number(supplier.monthly?.totalMilk || 0).toLocaleString()} Kg</b><span>Total Amount</span><b className="text-[#006d61]">{money(supplier.monthly?.totalAmount)}</b><span>Payments this month</span><b className="text-[#006d61]">{money(supplier.monthly?.payment?.amountPaid)}</b><span>{accountBalance < 0 ? 'All-time advance' : 'All-time remaining'}</span><b className="text-[#006d61]">{money(Math.abs(accountBalance))}</b></div></div></div>; })}</div> : <div className="py-10 text-center text-[#3a8a3a]">No suppliers. Add one using + Add supplier.</div>}</Card></>}</div>;
}
