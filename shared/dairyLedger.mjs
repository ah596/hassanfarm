import { dairyToday, minorUnits, sumMoney } from './dairy.mjs';

export function validMonth(month) {
  if (typeof month !== 'string' || !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) {
    throw Object.assign(new Error('Choose a valid month (YYYY-MM)'), { statusCode: 400, isOperational: true });
  }
  return month;
}

export function balanceFields(balance) {
  return { balance, remaining: Math.max(0, balance), advance: Math.max(0, -balance) };
}

const sumMilk = entries => entries.reduce((sum, item) => sum + Math.round(Number(item.quantityKg || 0) * 1000), 0) / 1000;

export function accountSummary(entries, payments) {
  const totalAmount = sumMoney(entries, 'amount');
  const amountPaid = sumMoney(payments, 'amountPaid');
  return { totalAmount, amountPaid, ...balanceFields((minorUnits(totalAmount) - minorUnits(amountPaid)) / 100) };
}

export function supplierSummary(supplier, entries, month, payments = [], today = dairyToday()) {
  const [year, monthIndex] = validMonth(month).split('-').map(Number);
  const start = `${month}-01`;
  const end = new Date(Date.UTC(year, monthIndex, 0)).toISOString().slice(0, 10);
  const firstEntry = entries.map(item => item.date).sort()[0];
  const registration = supplier.createdAt ? dairyToday(new Date(supplier.createdAt)) : '';
  const joined = supplier.startDate || [registration, firstEntry].filter(Boolean).sort()[0] || today;
  const list = entries.filter(item => item.date >= start && item.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  // Retain older saved records if a supplier's configured start was later changed.
  const rangeStart = [joined > start ? joined : start, list[0]?.date].filter(Boolean).sort()[0];
  const entriesByDate = new Map();
  for (const item of list) entriesByDate.set(item.date, [...(entriesByDate.get(item.date) || []), item]);
  const inactiveEnd = supplier.status === 'Inactive' && supplier.inactiveFrom
    ? new Date(`${supplier.inactiveFrom}T00:00:00Z`)
    : null;
  if (inactiveEnd) inactiveEnd.setUTCDate(inactiveEnd.getUTCDate() - 1);
  const collectionEnd = [end, today, inactiveEnd?.toISOString().slice(0, 10)].filter(Boolean).sort()[0];
  // Historical saved rows remain visible even if an inactive cutoff was added later.
  const currentEnd = [collectionEnd, list.at(-1)?.date].filter(Boolean).sort().at(-1);
  const calendar = [];
  for (const day = new Date(`${rangeStart}T00:00:00Z`); day.toISOString().slice(0, 10) <= currentEnd; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    const rows = entriesByDate.get(date);
    if (rows) calendar.push(...rows.map(item => ({ ...item, status: Number(item.quantityKg) > 0 ? 'Received' : 'Naga' })));
    else if (date <= today) calendar.push({ date, status: date < today ? 'Naga' : 'Pending' });
  }
  const receivedDates = new Set(list.filter(item => Number(item.quantityKg) > 0).map(item => item.date));
  const nagaDates = new Set(calendar.filter(item => item.status === 'Naga' && !receivedDates.has(item.date)).map(item => item.date));
  const totalMilk = sumMilk(list);
  const totalAmount = sumMoney(list, 'amount');
  // Payment.month is the statement it was allocated to; paymentDate is the actual paid date.
  const monthPayments = payments.filter(item => item.month === month);
  const amountPaid = sumMoney(monthPayments, 'amountPaid');
  const priorEntries = entries.filter(item => item.date < start);
  const priorAmount = minorUnits(sumMoney(priorEntries, 'amount'));
  const priorPaid = minorUnits(sumMoney(payments.filter(item => item.month < month), 'amountPaid'));
  const openingBalance = (priorAmount - priorPaid) / 100;
  return {
    month, startDate: rangeStart, endDate: end, totalMilk, totalAmount,
    receivedDays: receivedDates.size, nagaDays: nagaDates.size,
    averageMilk: receivedDates.size ? totalMilk / receivedDates.size : 0, calendar,
    totalsThroughMonth: {
      totalMilk: sumMilk([...priorEntries, ...list]),
      totalAmount: (priorAmount + minorUnits(totalAmount)) / 100,
      amountPaid: (priorPaid + minorUnits(amountPaid)) / 100
    },
    payments: monthPayments.sort((a, b) => String(b.paymentDate || b.createdAt).localeCompare(String(a.paymentDate || a.createdAt))),
    payment: statementPayment(openingBalance, totalAmount, amountPaid)
  };
}

export function statementPayment(openingBalance, totalAmount, amountPaid) {
  const netPayable = (minorUnits(openingBalance) + minorUnits(totalAmount)) / 100;
  const balance = (minorUnits(netPayable) - minorUnits(amountPaid)) / 100;
  const status = balance < 0 ? 'Advance' : balance === 0 ? (totalAmount || amountPaid || openingBalance ? 'Paid' : 'No dues')
    : amountPaid > 0 || openingBalance < 0 ? 'Partial' : 'Unpaid';
  return { openingBalance, totalPayable: Math.max(0, netPayable), amountPaid, ...balanceFields(balance), status };
}
