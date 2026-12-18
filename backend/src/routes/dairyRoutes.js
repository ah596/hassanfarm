import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { createSupplier, deleteEntry, getSupplier, listSuppliers, saveEntry, savePayment, updateSupplier, deleteSupplier, updatePayment, deletePayment } from '../controllers/dairyController.js';

const router = Router();
router.use(protect);
router.get('/suppliers', listSuppliers); router.post('/suppliers', createSupplier);
router.get('/suppliers/:supplierId', getSupplier); router.put('/suppliers/:supplierId', updateSupplier);
router.post('/suppliers/:supplierId/entries', saveEntry); router.delete('/suppliers/:supplierId/entries/:entryId', deleteEntry);
router.post('/suppliers/:supplierId/payments', savePayment);

router.delete('/suppliers/:supplierId', deleteSupplier);
router.put('/suppliers/:supplierId/payments/:paymentId', updatePayment);
router.delete('/suppliers/:supplierId/payments/:paymentId', deletePayment);

export default router;
