import { Router } from 'express';
import { z } from 'zod';
import * as collectionController from '../controllers/collectionController.js';
import { requireAuth } from '../middleware/auth.js';
import { objectIdSchema, validateBody, validateParams } from '../middleware/validate.js';

const router = Router();

const collectionIdParamSchema = z.object({
  id: objectIdSchema,
});

const createCollectionSchema = z.object({
  name: z.string().trim().min(1, 'Collection name is required').max(80),
  description: z.string().trim().max(500).optional().default(''),
});

const updateCollectionSchema = z
  .object({
    name: z.string().trim().min(1, 'Collection name cannot be empty').max(80).optional(),
    description: z.string().trim().max(500).optional(),
  })
  .refine((data) => data.name !== undefined || data.description !== undefined, {
    message: 'Provide a name or description to update',
  });

router.use(requireAuth);

router.get('/', collectionController.getCollections);
router.post('/', validateBody(createCollectionSchema), collectionController.createCollection);
router.patch(
  '/:id',
  validateParams(collectionIdParamSchema),
  validateBody(updateCollectionSchema),
  collectionController.updateCollection
);
router.delete('/:id', validateParams(collectionIdParamSchema), collectionController.deleteCollection);

export default router;
