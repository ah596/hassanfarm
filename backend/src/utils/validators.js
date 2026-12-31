import { z } from 'zod';

export const animalSchema = z.object({
  animalId: z.string().trim().min(1).max(80).optional(),
  name: z.string().optional().nullable(),
  type: z.enum(['Cow', 'Goat', 'Sheep', 'Buffalo']),
  gender: z.enum(['Male', 'Female']),
  breed: z.string().min(1),
  color: z.string().optional().nullable(),
  weight: z.coerce.number().min(0).optional().nullable(),
  dob: z.string().optional().nullable(),
  purchaseDate: z.string().optional().nullable(),
  purchasePrice: z.coerce.number().min(0).optional().nullable(),
  sellerName: z.string().optional().nullable(),
  sellerContact: z.string().optional().nullable(),
  status: z.enum(['Available', 'Observation', 'Treatment', 'Sold', 'Dead', 'Transferred']).default('Available'),
  notes: z.string().optional().nullable(),
  image: z.string().optional().nullable(),
  isSelfBreed: z.boolean().optional().default(false)
});

export const breedingSchema = z.object({
  breedingDate: z.string().min(1),
  pregnancyNumber: z.coerce.number().int().min(1).max(30).default(1),
  notes: z.string().optional().nullable()
});

export const birthSchema = z.object({
  actualBirthDate: z.string().min(1),
  notes: z.string().optional().nullable()
});

export const pregnancyOutcomeSchema = z.object({
  outcome: z.enum(['Birth', 'Abortion', 'Stillbirth']),
  outcomeDate: z.string().min(1),
  babyName: z.string().trim().max(80).optional().nullable(),
  babyGender: z.enum(['Male', 'Female']).optional(),
  notes: z.string().optional().nullable()
}).superRefine((value, ctx) => {
  if (value.outcome === 'Birth' && !value.babyGender) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['babyGender'], message: 'Select the baby gender' });
  }
});

export const expenseSchema = z.object({
  animalId: z.string().optional().nullable(),
  category: z.enum(['Feed', 'Medicine', 'Veterinary', 'Vaccination', 'Transportation', 'Labor', 'Other']),
  amount: z.coerce.number().min(0),
  date: z.string().min(1),
  description: z.string().optional().nullable(),
  receipt: z.string().optional().nullable()
});

export const feedSchema = z.object({
  animalId: z.string().optional().nullable(),
  feedType: z.string().min(1),
  quantity: z.coerce.number().min(0),
  unit: z.string().min(1),
  pricePerUnit: z.coerce.number().min(0),
  date: z.string().min(1),
  notes: z.string().optional().nullable()
});

export const medicineSchema = z.object({
  animalId: z.string().optional().nullable(),
  medicineName: z.string().min(1),
  medicineType: z.string().min(1),
  quantity: z.coerce.number().min(0),
  cost: z.coerce.number().min(0),
  date: z.string().min(1),
  veterinaryDoctor: z.string().optional().nullable(),
  description: z.string().optional().nullable()
});

export const saleSchema = z.object({
  animalId: z.string().min(1),
  saleDate: z.string().min(1),
  salePrice: z.coerce.number().min(0),
  buyerName: z.string().min(1),
  buyerContact: z.string().optional().nullable(),
  saleWeight: z.coerce.number().min(0).optional().nullable(),
  pricePerKg: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().optional().nullable()
});

export const cropSeasonSchema = z.object({
  cropName: z.string().trim().min(1).max(80),
  variety: z.string().trim().optional().nullable(),
  season: z.string().trim().min(1).max(50),
  fieldName: z.string().trim().max(100).optional().nullable(),
  totalArea: z.coerce.number().positive(),
  areaUnit: z.enum(['Acre', 'Kanal', 'Marla']),
  sowingDate: z.string().optional().nullable(),
  expectedHarvestDate: z.string().optional().nullable(),
  landOwnership: z.enum(['Own', 'Rented / Theka']).default('Own'),
  rentCost: z.coerce.number().min(0).optional().default(0),
  notes: z.string().optional().nullable(),
  status: z.enum(['Planned', 'Active', 'Harvested', 'Sold', 'Closed']).default('Planned')
});

export const cropActivitySchema = z.object({
  type: z.enum(['Land Preparation', 'Seed / Sowing', 'Fertilizer', 'Spray / Pesticide', 'Pesticide Application', 'Irrigation', 'Labour', 'Machinery', 'Other Expense', 'Harvesting']),
  date: z.string().optional().nullable(),
  title: z.string().trim().max(120).optional().default(''),
  quantity: z.coerce.number().min(0).optional().default(0),
  unit: z.string().trim().max(30).optional().nullable(),
  totalCost: z.coerce.number().min(0).optional().default(0),
  details: z.record(z.any()).optional().default({}),
  notes: z.string().optional().nullable()
});

export const cropYieldSchema = z.object({
  date: z.string().optional().nullable(),
  harvestNumber: z.string().trim().min(1).max(80),
  totalProduction: z.coerce.number().min(0).optional().default(0),
  unit: z.enum(['Kg', 'Maund', 'Ton', 'Bags']).optional().nullable(),
  bags: z.coerce.number().min(0).optional().default(0),
  weightPerBag: z.coerce.number().min(0).optional().default(0),
  unitPerBag: z.enum(['Kg', 'Maund']).optional().nullable(),
  calculatedProduction: z.coerce.number().min(0).optional().default(0),
  quality: z.string().optional().nullable(),
  moisture: z.string().optional().nullable(),
  storedQuantity: z.coerce.number().min(0).optional().default(0),
  soldQuantity: z.coerce.number().min(0).optional().default(0),
  notes: z.string().optional().nullable()
});

export const cropSaleSchema = z.object({
  saleDate: z.string().min(1),
  buyerName: z.string().trim().min(1),
  quantitySold: z.coerce.number().min(0),
  unit: z.enum(['Kg', 'Maund', 'Ton', 'Bags']),
  weightPerBag: z.coerce.number().min(0).optional().default(0),
  ratePerUnit: z.coerce.number().min(0),
  applyKaat: z.boolean().optional().default(false),
  kaatDeductionKg: z.coerce.number().min(0).optional().default(1),
  kaatPerKg: z.coerce.number().min(1).optional().default(50),
  notes: z.string().optional().nullable()
});

const dairyDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Choose a valid calendar date');

const dairyNumber = (max, decimals) => z.union([z.number(), z.string().trim().min(1)])
  .pipe(z.coerce.number().finite().min(0).max(max).multipleOf(10 ** -decimals));

export const milkSupplierSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  startDate: z.union([dairyDateSchema, z.literal('')]).optional().nullable(),
  ratePerKg: dairyNumber(1000000, 2).optional().default(0),
  status: z.enum(['Active', 'Inactive']).default('Active'),
  notes: z.string().optional().nullable()
});

export const milkEntrySchema = z.object({
  entryId: z.string().min(1).optional(),
  createOnly: z.boolean().optional(),
  date: dairyDateSchema,
  quantityKg: dairyNumber(1000000, 3),
  ratePerKg: dairyNumber(1000000, 2).optional(),
  notes: z.string().optional().nullable()
});

export const milkPaymentSchema = z.object({
  requestId: z.string().min(16).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  paymentType: z.enum(['advance', 'payable']).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  amountPaid: dairyNumber(1000000000000, 2).refine(value => value > 0, 'Payment must be greater than zero'),
  paymentDate: dairyDateSchema.optional().nullable(),
  notes: z.string().optional().nullable()
});
