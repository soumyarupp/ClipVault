import { Router } from 'express';
import authRoutes from './authRoutes.js';
import collectionRoutes from './collectionRoutes.js';
import videoRoutes from './videoRoutes.js';
import { sendSuccess } from '../middleware/errorHandler.js';

const router = Router();

router.get('/health', (_req, res) => {
  sendSuccess(res, { status: 'ok', timestamp: new Date().toISOString() });
});

router.use('/auth', authRoutes);
router.use('/collections', collectionRoutes);
router.use('/videos', videoRoutes);

export default router;
