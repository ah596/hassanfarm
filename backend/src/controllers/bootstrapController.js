import { asyncHandler } from '../utils/asyncHandler.js';
import { loadDashboard } from './dashboardController.js';
import { loadSeasons } from './cropController.js';
import { loadSuppliers } from './dairyController.js';

export const getBootstrap = asyncHandler(async (req, res) => {
  const [dashboard, crops, dairy] = await Promise.all([
    loadDashboard(req.user.uid),
    loadSeasons(req.user.uid),
    loadSuppliers(req.user.uid)
  ]);
  res.json({ dashboard, crops, dairy });
});
