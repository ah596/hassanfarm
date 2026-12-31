import { dairyToday, minorUnits } from '../../../shared/dairy.mjs';
import { balanceFields, supplierSummary, statementPayment } from '../../../shared/dairyLedger.mjs';

const replace = (rows, next, before) => [...rows.filter(row => row.id !== (before?.id || next?.id)), ...(next ? [next] : [])];

export function newSupplierView(supplier, month = dairyToday().slice(0, 7)) {
  return { supplier, monthly: supplierSummary(supplier, [], month), account: { totalAmount: 0, amountPaid: 0, ...balanceFields(0) } };
}

// Reconcile the confirmed server mutation without waiting for another GET.
export function applyDairyChange(view, change) {
  const supplier = change.supplier || view.supplier;
  const month = view.monthly.month;
  let entries = view.monthly.calendar.filter(row => row.id);
  let payments = view.monthly.payments || [];
  let milkDelta = 0, paidDelta = 0, openingDelta = 0;
  const totals = view.monthly.totalsThroughMonth && { ...view.monthly.totalsThroughMonth };
  if ('entry' in change || change.previousEntry) {
    const next = change.entry;
    const before = (view.entries || entries).find(row => row.id === (next?.id || change.previousEntry?.id)) || change.previousEntry;
    milkDelta = minorUnits(next?.amount) - minorUnits(before?.amount);
    openingDelta += (next?.date < `${month}-01` ? minorUnits(next.amount) : 0) - (before?.date < `${month}-01` ? minorUnits(before.amount) : 0);
    if (totals) {
      const added = next?.date?.slice(0, 7) <= month ? next : null;
      const removed = before?.date?.slice(0, 7) <= month ? before : null;
      totals.totalMilk = Math.round((totals.totalMilk + Number(added?.quantityKg || 0) - Number(removed?.quantityKg || 0)) * 1000) / 1000;
      totals.totalAmount = (minorUnits(totals.totalAmount) + minorUnits(added?.amount) - minorUnits(removed?.amount)) / 100;
    }
    entries = replace(entries, next, before).filter(row => row.date.slice(0, 7) === month);
  }
  if ('payment' in change || change.previousPayment) {
    const next = change.payment;
    const before = (view.payments || payments).find(row => row.id === (next?.id || change.previousPayment?.id)) || change.previousPayment;
    paidDelta = minorUnits(next?.amountPaid) - minorUnits(before?.amountPaid);
    openingDelta -= (next?.month < month ? minorUnits(next.amountPaid) : 0) - (before?.month < month ? minorUnits(before.amountPaid) : 0);
    if (totals) {
      const added = next?.month <= month ? minorUnits(next.amountPaid) : 0;
      const removed = before?.month <= month ? minorUnits(before.amountPaid) : 0;
      totals.amountPaid = (minorUnits(totals.amountPaid) + added - removed) / 100;
    }
    payments = replace(payments, next, before).filter(row => row.month === month);
  }
  const monthly = supplierSummary({ ...supplier, startDate: supplier.startDate || view.monthly.startDate }, entries, month, payments);
  monthly.payment = statementPayment((minorUnits(view.monthly.payment.openingBalance) + openingDelta) / 100, monthly.totalAmount, monthly.payment.amountPaid);
  monthly.totalsThroughMonth = totals;
  const account = {
    totalAmount: (minorUnits(view.account.totalAmount) + milkDelta) / 100,
    amountPaid: (minorUnits(view.account.amountPaid) + paidDelta) / 100,
    ...balanceFields((minorUnits(view.account.balance) + milkDelta - paidDelta) / 100)
  };
  return { ...view, supplier, monthly, account,
    ...(view.entries && ('entry' in change || change.previousEntry) ? { entries: replace(view.entries, change.entry, change.previousEntry) } : {}),
    ...(view.payments && ('payment' in change || change.previousPayment) ? { payments: replace(view.payments, change.payment, change.previousPayment) } : {})
  };
}

export function updateDairyDirectory(suppliers, supplierId, change) {
  if (change.deleted) return suppliers.filter(item => item.id !== supplierId);
  let found = false;
  const next = suppliers.map(item => {
    if (item.id !== supplierId) return item;
    found = true;
    const { monthly, account, ...supplier } = item;
    const result = applyDairyChange({ supplier, monthly, account }, change);
    return { ...result.supplier, monthly: result.monthly, account: result.account, totalRemaining: result.account.balance };
  });
  if (!found && change.supplier) {
    const result = newSupplierView(change.supplier);
    next.push({ ...result.supplier, monthly: result.monthly, account: result.account, totalRemaining: 0 });
  }
  return next;
}

export function cacheDairyChange(api, uid, supplierId, change) {
  const directory = api.peek('/dairy/suppliers');
  if (directory) api.prime('/dairy/suppliers', { suppliers: updateDairyDirectory(directory.suppliers, supplierId, change) }, uid);
}
