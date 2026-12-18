import { minorUnits } from '../../../shared/dairy.mjs';

export function dairyTotals(suppliers) {
  const sums = suppliers.reduce((total, supplier) => {
    const balance = minorUnits(supplier.account?.balance ?? supplier.totalRemaining ?? 0);
    total.milk += Math.round(Number(supplier.monthly?.totalMilk || 0) * 1000);
    total.amount += minorUnits(supplier.monthly?.totalAmount);
    total.remaining += Math.max(0, balance);
    total.advance += Math.max(0, -balance);
    return total;
  }, { milk: 0, amount: 0, remaining: 0, advance: 0 });
  return { totalMilk: sums.milk / 1000, totalAmount: sums.amount / 100, remaining: sums.remaining / 100, advance: sums.advance / 100 };
}
