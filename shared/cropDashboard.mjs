const amount = value => Number(value) || 0;
const byNewestDate = (a,b) => String(b.date || b.saleDate || '').localeCompare(String(a.date || a.saleDate || ''));
export function buildCropDashboard(season, activities, yields, sales) {
  const costsByType = Object.fromEntries(['Land Preparation', 'Seed / Sowing', 'Fertilizer', 'Spray / Pesticide', 'Pesticide Application', 'Irrigation', 'Labour', 'Machinery', 'Other Expense', 'Harvesting'].map(type => [type, activities.filter(a => a.type === type).reduce((sum, a) => sum + amount(a.totalCost), 0)]));
  const activityCost = activities.reduce((sum, item) => sum + amount(item.totalCost), 0);
  const rentCost = season.landOwnership === 'Rented / Theka' ? amount(season.rentCost) : 0;
  const totalInvestment = activityCost + rentCost;
  const totalProduction = yields.reduce((sum, item) => sum + amount(item.totalProduction), 0);
  const harvestTotals = yields.reduce((totals, item) => ({ ...totals, [item.unit || 'Unspecified']: (totals[item.unit || 'Unspecified'] || 0) + amount(item.totalProduction) }), {});
  const totalRevenue = sales.reduce((sum, item) => sum + amount(item.netSaleAmount), 0);
  const acres = season.areaUnit === 'Acre' ? amount(season.totalArea) : season.areaUnit === 'Kanal' ? amount(season.totalArea) / 8 : amount(season.totalArea) / 160;
  const landPreparationCost = costsByType['Land Preparation'];
  const fertilizerRecords = activities.filter(a => a.type === 'Fertilizer');
  const fertilizerCost = costsByType.Fertilizer;
  const sprayRecords = activities.filter(a => a.type === 'Spray / Pesticide');
  const pesticideRecords = activities.filter(a => a.type === 'Pesticide Application');
  const timeline = [...activities.map(a => ({ id: a.id, date: a.date, title: a.title, type: a.type, detail: a.quantity ? `${a.quantity} ${a.unit || ''}`.trim() : '' })), ...yields.map(y => ({ id: y.id, date: y.date, title: `${y.harvestNumber} yield recorded`, type: 'Yield', detail: `${y.totalProduction} ${y.unit}` })), ...sales.map(s => ({ id: s.id, date: s.saleDate, title: `Sold to ${s.buyerName}`, type: 'Sale', detail: `${s.quantitySold} ${s.unit}` }))].sort(byNewestDate);
  return { season, activities, yields, sales, timeline, summary: { costsByType, totalInvestment, totalRevenue, netProfit: totalRevenue - totalInvestment, totalProduction, harvestTotals, acres, costPerAcre: acres ? totalInvestment / acres : 0, revenuePerAcre: acres ? totalRevenue / acres : 0, profitPerAcre: acres ? (totalRevenue - totalInvestment) / acres : 0, yieldPerAcre: acres ? totalProduction / acres : 0, roi: totalInvestment ? ((totalRevenue - totalInvestment) / totalInvestment) * 100 : 0, irrigationCount: activities.filter(a => a.type === 'Irrigation').length, landPreparation: { totalCost: landPreparationCost, costPerAcre: acres ? landPreparationCost / acres : 0, operations: activities.filter(a => a.type === 'Land Preparation').length }, fertilizer: { totalCost: fertilizerCost, totalBags: fertilizerRecords.reduce((sum, item) => sum + amount(item.details?.bags), 0), applications: fertilizerRecords.length }, spray: { totalCost: costsByType['Spray / Pesticide'], applications: sprayRecords.length }, pesticide: { totalCost: costsByType['Pesticide Application'], applications: pesticideRecords.length } } };
}

export function applyCropChange(view, kind, record, deletedId) {
  if (!['activities', 'yields', 'sales'].includes(kind)) throw Error('Invalid crop collection');
  const rows = view[kind].filter(row => row.id !== (record?.id || deletedId));
  if (record) rows.push(record);
  const next = { ...view, [kind]: rows };
  return buildCropDashboard(next.season, next.activities, next.yields, next.sales);
}
