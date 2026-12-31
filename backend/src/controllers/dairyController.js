import { createHash } from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/errors.js';
import { collectionRefs } from '../services/firestore.js';
import { milkEntrySchema, milkPaymentSchema, milkSupplierSchema } from '../utils/validators.js';
import { groupRecords } from '../utils/groupRecords.js';
import { accountSummary, supplierSummary, validMonth } from '../services/dairyLedger.js';
import { dairyToday, milkAmount, milkRate } from '../../../shared/dairy.mjs';

const toDoc = doc => ({ id: doc.id, ...doc.data() });
const recordId = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const requireActiveRate = supplier => {
  if (supplier.status !== 'Inactive' && Number(supplier.ratePerKg) <= 0) {
    throw new AppError('Enter a milk rate greater than zero for an active supplier', 400);
  }
};
const ensure = async (id, uid, includeDeleted = false) => {
  const doc = await collectionRefs.milkSuppliers().doc(id).get();
  if (!doc.exists || (!includeDeleted && doc.data().deletedAt) || doc.data().userId !== uid) throw new AppError('Supplier not found', 404);
  return toDoc(doc);
};
const entriesFor = async (supplierId, uid) => (await collectionRefs.milkEntries()
  .where('userId', '==', uid).where('supplierId', '==', supplierId).get()).docs.map(toDoc).filter(item => !item.deletedAt);

export async function loadSuppliers(userId, month = dairyToday().slice(0, 7)) {
  validMonth(month);
  const [suppliersSnap, entriesSnap, paymentsSnap] = await Promise.all([
    collectionRefs.milkSuppliers().where('userId', '==', userId).get(),
    collectionRefs.milkEntries().where('userId', '==', userId).get(),
    collectionRefs.milkPayments().where('userId', '==', userId).get()
  ]);
  const entriesBySupplier = groupRecords(entriesSnap.docs.map(toDoc).filter(item => !item.deletedAt), 'supplierId');
  const paymentsBySupplier = groupRecords(paymentsSnap.docs.map(toDoc).filter(item => !item.deletedAt), 'supplierId');
  const suppliers = await Promise.all(suppliersSnap.docs.map(toDoc).filter(item => !item.deletedAt).map(async storedSupplier => {
    let supplier = storedSupplier;
    if (supplier.status === 'Inactive' && !supplier.inactiveFrom) {
      supplier = { ...supplier, inactiveFrom: dairyToday() };
      await collectionRefs.milkSuppliers().doc(supplier.id).set({ inactiveFrom: supplier.inactiveFrom }, { merge: true });
    }
    const entries = entriesBySupplier.get(supplier.id) || [];
    const payments = paymentsBySupplier.get(supplier.id) || [];
    const account = accountSummary(entries, payments);
    return { ...supplier, monthly: supplierSummary(supplier, entries, month, payments), account, totalRemaining: account.balance };
  }));
  return { suppliers };
}

export const listSuppliers = asyncHandler(async (req, res) => res.json(await loadSuppliers(req.user.uid, req.query.month || undefined)));
export const createSupplier = asyncHandler(async (req, res) => {
  const payload = milkSupplierSchema.parse(req.body);
  requireActiveRate(payload);
  const startDate = payload.startDate || dairyToday();
  const doc = { ...payload, startDate, userId: req.user.uid, createdAt: new Date().toISOString(),
    rateHistory: [{ rate: payload.ratePerKg, effectiveDate: startDate }] };
  const ref = collectionRefs.milkSuppliers().doc();
  await ref.set(doc);
  res.status(201).json({ supplier: { id: ref.id, ...doc } });
});
export const getSupplier = asyncHandler(async (req, res) => {
  const month = validMonth(req.query.month || dairyToday().slice(0, 7));
  const [supplier, entries, paymentsSnap] = await Promise.all([
    ensure(req.params.supplierId, req.user.uid),
    entriesFor(req.params.supplierId, req.user.uid),
    collectionRefs.milkPayments().where('userId', '==', req.user.uid).where('supplierId', '==', req.params.supplierId).get()
  ]);
  const payments = paymentsSnap.docs.map(toDoc).filter(item => !item.deletedAt);
  res.json({ supplier, entries, payments, account: accountSummary(entries, payments), monthly: supplierSummary(supplier, entries, month, payments) });
});
export const updateSupplier = asyncHandler(async (req, res) => {
  const current = await ensure(req.params.supplierId, req.user.uid);
  const payload = milkSupplierSchema.partial().parse(req.body);
  requireActiveRate({ ...current, ...payload });
  const update = { ...payload };
  if (payload.status === 'Inactive' && current.status !== 'Inactive') update.inactiveFrom = dairyToday();
  if (payload.status === 'Active') update.inactiveFrom = null;
  if (payload.ratePerKg !== undefined && payload.ratePerKg !== Number(current.ratePerKg)) {
    const history = current.rateHistory?.length ? current.rateHistory : [{ rate: Number(current.ratePerKg || 0), effectiveDate: current.startDate || '1000-01-01' }];
    const effectiveDate = dairyToday();
    update.rateHistory = [...history.filter(item => item.effectiveDate !== effectiveDate), { rate: payload.ratePerKg, effectiveDate }];
  }
  if (payload.startDate && payload.startDate !== current.startDate) {
    const entries = await entriesFor(current.id, req.user.uid);
    if (entries.some(item => item.date < payload.startDate)) {
      throw new AppError('Start date cannot be after an existing milk record', 409);
    }
  }
  await collectionRefs.milkSuppliers().doc(current.id).set(update, { merge: true });
  res.json({ supplier: { ...current, ...update } });
});
export const saveEntry = asyncHandler(async (req, res) => {
  const payload = milkEntrySchema.parse(req.body);
  if (payload.date > dairyToday()) throw new AppError('Milk cannot be received for a future date', 400);
  const supplier = await ensure(req.params.supplierId, req.user.uid);
  const matches = (await collectionRefs.milkEntries().where('userId', '==', req.user.uid)
    .where('supplierId', '==', supplier.id).where('date', '==', payload.date).get()).docs.map(toDoc);
  if (matches.length > 1) throw new AppError('Multiple records exist for this date. Review them before editing.', 409);
  const stored = matches[0];
  const found = stored && !stored.deletedAt ? stored : null;
  if (supplier.status === 'Inactive' && !found) throw new AppError('Activate this supplier before recording new milk', 409);
  if (payload.createOnly && found) throw new AppError('A milk record already exists for this date', 409);
  if (payload.entryId && found?.id !== payload.entryId) throw new AppError('Milk entry changed. Refresh before editing.', 409);
  if (!found && supplier.startDate && payload.date < supplier.startDate) throw new AppError('Choose a date on or after the supplier start date', 400);
  const ratePerKg = payload.ratePerKg ?? milkRate(supplier, payload.date, found);
  if (Number(payload.quantityKg) > 0 && Number(ratePerKg) <= 0) requireActiveRate({ ...supplier, status: 'Active', ratePerKg });
  const doc = { supplierId: supplier.id, date: payload.date, quantityKg: payload.quantityKg, ratePerKg,
    amount: milkAmount(payload.quantityKg, ratePerKg), notes: payload.notes ?? found?.notes ?? '',
    userId: req.user.uid, updatedAt: new Date().toISOString(), deletedAt: null, deletedBy: null };
  // A fixed ID makes simultaneous daily saves one record, including retries.
  const ref = collectionRefs.milkEntries().doc(found?.id || stored?.id || recordId(req.user.uid, supplier.id, payload.date));
  if (payload.createOnly && !stored) {
    try { await ref.create({ ...doc, createdAt: doc.updatedAt }); }
    catch (err) { if (err.code === 6 || err.code === 'already-exists') throw new AppError('A milk record already exists for this date', 409); throw err; }
  } else await ref.set({ ...doc, createdAt: found?.createdAt || doc.updatedAt }, { merge: true });
  res.status(found ? 200 : 201).json({ entry: { id: ref.id, ...doc }, previousEntry: found || null });
});
export const deleteEntry = asyncHandler(async (req, res) => {
  const doc = await collectionRefs.milkEntries().doc(req.params.entryId).get();
  if (!doc.exists || doc.data().deletedAt || doc.data().userId !== req.user.uid || doc.data().supplierId !== req.params.supplierId) throw new AppError('Milk entry not found', 404);
  const previousEntry = toDoc(doc);
  await collectionRefs.milkEntries().doc(req.params.entryId).set({ deletedAt: new Date().toISOString(), deletedBy: req.user.uid }, { merge: true });
  res.json({ message: 'Milk entry deleted', previousEntry });
});
export const savePayment = asyncHandler(async (req, res) => {
  const { requestId, ...payload } = milkPaymentSchema.parse(req.body);
  const today = dairyToday();
  const paymentDate = payload.paymentDate || today;
  if (paymentDate > today || payload.month > today.slice(0, 7)) throw new AppError('Payments cannot be recorded for a future date or month', 400);
  await ensure(req.params.supplierId, req.user.uid);
  const doc = { ...payload, paymentDate, supplierId: req.params.supplierId, userId: req.user.uid, createdAt: new Date().toISOString() };
  const ref = requestId ? collectionRefs.milkPayments().doc(recordId(req.user.uid, req.params.supplierId, requestId)) : collectionRefs.milkPayments().doc();
  if (requestId) {
    try { await ref.create(doc); }
    catch (err) {
      if (err.code !== 6 && err.code !== 'already-exists') throw err;
      const saved = (await ref.get()).data();
      if (saved.deletedAt) throw new AppError('This payment was deleted. Start a new payment to record another amount.', 409);
      if (['amountPaid', 'month', 'paymentDate', 'notes'].some(key => (saved[key] ?? '') !== (doc[key] ?? ''))) throw new AppError('This payment request was already used with different details', 409);
      if ((saved.paymentType ?? 'advance') !== (doc.paymentType ?? 'advance')) throw new AppError('This payment request was already used with a different payment type', 409);
      return res.json({ payment: { id: ref.id, ...saved } });
    }
  } else await ref.set(doc);
  res.status(201).json({ payment: { id: ref.id, ...doc } });
});


export const deleteSupplier = asyncHandler(async (req, res) => {
  const supplier = await ensure(req.params.supplierId, req.user.uid, true);
  const [entries, paymentsSnap] = await Promise.all([
    entriesFor(supplier.id, req.user.uid),
    collectionRefs.milkPayments().where('userId', '==', req.user.uid).where('supplierId', '==', supplier.id).get()
  ]);
  const payments = paymentsSnap.docs.map(toDoc).filter(item => !item.deletedAt);
  if (accountSummary(entries, payments).balance !== 0) {
    throw new AppError('Settle the supplier balance before deleting. You can mark the supplier inactive meanwhile.', 409);
  }
  await collectionRefs.milkSuppliers().doc(supplier.id).set({ deletedAt: new Date().toISOString() }, { merge: true });
  res.json({ supplierId: supplier.id, message: 'Supplier deleted' });
});

const ensurePayment = async (req, includeDeleted = false) => {
  const [doc] = await Promise.all([
    collectionRefs.milkPayments().doc(req.params.paymentId).get(),
    ensure(req.params.supplierId, req.user.uid)
  ]);
  if (!doc.exists || (!includeDeleted && doc.data().deletedAt) || doc.data().userId !== req.user.uid || doc.data().supplierId !== req.params.supplierId) throw new AppError('Payment not found', 404);
  return toDoc(doc);
};
export const updatePayment = asyncHandler(async (req, res) => {
  const previousPayment = await ensurePayment(req);
  const patch = milkPaymentSchema.omit({ requestId: true }).partial().parse(req.body);
  const payload = milkPaymentSchema.omit({ requestId: true }).parse({ ...previousPayment, ...patch });
  if (payload.paymentDate > dairyToday() || payload.month > dairyToday().slice(0, 7)) throw new AppError('Payments cannot be recorded for a future date or month', 400);
  const update = { ...payload, updatedAt: new Date().toISOString() };
  await collectionRefs.milkPayments().doc(previousPayment.id).set(update, { merge: true });
  res.json({ payment: { ...previousPayment, ...update }, previousPayment });
});
export const deletePayment = asyncHandler(async (req, res) => {
  const previousPayment = await ensurePayment(req, true);
  // Keep the request ID reserved so a delayed retry cannot recreate a deleted payment.
  await collectionRefs.milkPayments().doc(previousPayment.id).set({ deletedAt: new Date().toISOString() }, { merge: true });
  res.json({ previousPayment, message: 'Payment deleted' });
});
