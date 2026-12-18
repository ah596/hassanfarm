// Dairy operates on Pakistan calendar dates, independent of the server/browser timezone.
const dateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit'
});
export function dairyToday(now = new Date()) {
  const parts = dateFormat.formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export const minorUnits = value => Math.round((Number(value || 0) + Number.EPSILON) * 100);
export const sumMoney = (rows, field) => rows.reduce((sum, row) => sum + minorUnits(row[field]), 0) / 100;

export function milkAmount(quantity, rate) {
  // Quantities have up to 3 decimals; rates have up to 2. Round the line total once.
  const scaledQuantity = Math.round(Number(quantity) * 1000);
  const scaledRate = minorUnits(rate);
  // UI previews may receive incomplete or out-of-range input before validation.
  if (!Number.isSafeInteger(scaledQuantity) || !Number.isSafeInteger(scaledRate) || scaledQuantity < 0 || scaledRate < 0) return 0;
  const product = BigInt(scaledQuantity) * BigInt(scaledRate);
  return Number((product + 500n) / 1000n) / 100;
}

export function milkRate(supplier, date, existing) {
  if (existing?.ratePerKg != null) return Number(existing.ratePerKg);
  if (Number(existing?.quantityKg) > 0) return minorUnits(Number(existing.amount) / Number(existing.quantityKg)) / 100;
  const history = (supplier.rateHistory || []).filter(item => item.effectiveDate <= date)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  return Number(history.at(-1)?.rate ?? supplier.ratePerKg ?? 0);
}
