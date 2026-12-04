import { Router } from 'express';
import { z } from 'zod';
import * as videoController from '../controllers/videoController.js';
import * as noteController from '../controllers/noteController.js';
import { requireAuth } from '../middleware/auth.js';
import { metadataLimiter } from '../middleware/rateLimiter.js';
import { objectIdSchema, validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { WATCH_STATUSES } from '../models/Video.js';

const router = Router();

const videoIdParamSchema = z.object({
  id: objectIdSchema,
});

const noteParamSchema = z.object({
  id: objectIdSchema,
  noteId: objectIdSchema,
});

const metadataSchema = z.object({
  url: z.string().trim().min(1, 'Video URL is required').max(2048),
});

const SUPPORTED_PLATFORMS = [
  'youtube',
  'vimeo',
  'dailymotion',
  'loom',
  'streamable',
  'ted',
  'direct',
  'other',
];

const SAFE_RASTER_DATA_URI = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;

const thumbnailSchema = z
  .string()
  .trim()
  .max(120000, 'Thumbnail image is too large')
  .refine(
    (val) => {
      if (!val) return true;
      if (SAFE_RASTER_DATA_URI.test(val)) return true;
      try {
        const u = new URL(val);
        return (u.protocol === 'https:' || u.protocol === 'http:') && val.length <= 2048;
      } catch {
        return false;
      }
    },
    { message: 'Thumbnail must be an http(s) URL or a compressed JPEG/PNG/WebP image' }
  );

const createVideoSchema = z.object({
  url: z.string().trim().min(1, 'Video URL is required').max(2048),
  title: z.string().trim().min(1, 'Title is required').max(300),
  thumbnailUrl: thumbnailSchema.optional().default(''),
  creator: z.string().trim().max(200).optional().default(''),
  duration: z.number().min(0).nullable().optional().default(null),
  platform: z.enum(SUPPORTED_PLATFORMS).optional(),
  collectionId: objectIdSchema.optional(),
  tags: z.array(z.string().trim().max(40)).max(25).optional().default([]),
  watchStatus: z.enum(WATCH_STATUSES).optional().default('Not Started'),
  progress: z.number().min(0).max(100).optional().default(0),
  isFavorite: z.boolean().optional().default(false),
});

const updateVideoSchema = z
  .object({
    title: z.string().trim().min(1, 'Title cannot be empty').max(300).optional(),
    thumbnailUrl: thumbnailSchema.optional(),
    duration: z.number().min(0).max(86400 * 7).nullable().optional(),
    collectionId: objectIdSchema.optional(),
    tags: z.array(z.string().trim().max(40)).max(25).optional(),
    watchStatus: z.enum(WATCH_STATUSES).optional(),
    progress: z.number().min(0).max(100).optional(),
    lastPositionSeconds: z.number().min(0).max(86400 * 7).optional(),
    isFavorite: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one update field must be provided',
  });

const listVideosQuerySchema = z.object({
  search: z.string().max(120).optional().default(''),
  collectionId: objectIdSchema.optional(),
  tags: z.union([z.string(), z.array(z.string())]).optional(),
  watchStatus: z.enum(WATCH_STATUSES).optional(),
  favorite: z.enum(['true', 'false']).optional(),
  platform: z.enum(SUPPORTED_PLATFORMS).optional(),
  sort: z
    .enum(['newest', 'oldest', 'title', 'recentlyUpdated', 'recentlyWatched'])
    .optional()
    .default('newest'),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(12),
});

const createNoteSchema = z.object({
  content: z.string().trim().min(1, 'Note content is required').max(4000),
  timestampSeconds: z.number().min(0).max(86400 * 7).nullable().optional().default(null),
});

const updateNoteSchema = z
  .object({
    content: z.string().trim().min(1, 'Note content cannot be empty').max(4000).optional(),
    timestampSeconds: z.number().min(0).max(86400 * 7).nullable().optional(),
  })
  .refine((data) => data.content !== undefined || data.timestampSeconds !== undefined, {
    message: 'Provide content or timestampSeconds to update',
  });

router.use(requireAuth);

// Static paths must precede /:id
router.post('/metadata', metadataLimiter, validateBody(metadataSchema), videoController.fetchMetadata);
router.get('/stats', videoController.getDashboardStats);

// Video CRUD & discovery
router.post('/', validateBody(createVideoSchema), videoController.createVideo);
router.get('/', validateQuery(listVideosQuerySchema), videoController.getVideos);
router.get('/:id', validateParams(videoIdParamSchema), videoController.getVideoById);
router.patch(
  '/:id',
  validateParams(videoIdParamSchema),
  validateBody(updateVideoSchema),
  videoController.updateVideo
);
router.delete('/:id', validateParams(videoIdParamSchema), videoController.deleteVideo);

// Video Notes
router.post(
  '/:id/notes',
  validateParams(videoIdParamSchema),
  validateBody(createNoteSchema),
  noteController.createNote
);
router.patch(
  '/:id/notes/:noteId',
  validateParams(noteParamSchema),
  validateBody(updateNoteSchema),
  noteController.updateNote
);
router.delete('/:id/notes/:noteId', validateParams(noteParamSchema), noteController.deleteNote);

export default router;
