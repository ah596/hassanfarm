const safeDate = value => { if (!value) return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date; };
export function calculateAnimalSummary(animal, expenses, feed, medicine, sale) {
  const feedCost = feed.reduce((sum, item) => sum + Number(item.totalCost || item.amount || 0), 0);
  const medicineCost = medicine.reduce((sum, item) => sum + Number(item.cost || item.amount || 0), 0);
  const otherCost = expenses.filter(item => !['Feed', 'Medicine', 'Veterinary', 'Vaccination', 'Transportation'].includes(item.category)).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const transportCost = expenses.filter(item => item.category === 'Transportation').reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const totalInvestment = Number(animal.purchasePrice || 0) + feedCost + medicineCost + otherCost + transportCost;
  const salePrice = Number(sale?.salePrice || 0);
  const netProfit = salePrice - totalInvestment;
  const daysKept = safeDate(animal.purchaseDate) ? Math.ceil((Date.now() - new Date(animal.purchaseDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;

  return {
    animalId: animal.animalId,
    type: animal.type,
    gender: animal.gender,
    purchaseCost: Number(animal.purchasePrice || 0),
    feedCost,
    medicineCost,
    transportCost,
    otherCost,
    totalInvestment,
    salePrice,
    netProfit,
    roi: totalInvestment > 0 ? (netProfit / totalInvestment) * 100 : 0,
    profitMargin: salePrice > 0 ? (netProfit / salePrice) * 100 : 0,
    daysKept
  };
}
