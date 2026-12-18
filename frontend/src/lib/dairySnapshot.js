export function dairySnapshot(api, supplierId, month) {
  const detail = api.peek(`/dairy/suppliers/${supplierId}?month=${month}`);
  if (detail) return detail;
  const supplier = api.peek('/dairy/suppliers')?.suppliers.find(item => item.id === supplierId);
  if (supplier?.monthly?.month !== month || !Array.isArray(supplier.monthly.calendar)) return null;
  const { monthly, account, ...record } = supplier;
  return { supplier: record, monthly, account };
}
