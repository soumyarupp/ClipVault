import { asyncHandler, sendSuccess } from '../middleware/errorHandler.js';
import * as collectionService from '../services/collectionService.js';

export const getCollections = asyncHandler(async (req, res) => {
  const collections = await collectionService.listCollectionsWithCounts(req.user._id);
  return sendSuccess(res, { collections });
});

export const createCollection = asyncHandler(async (req, res) => {
  const collection = await collectionService.createCollection(req.user._id, req.body);
  return sendSuccess(res, { collection }, 201);
});

export const updateCollection = asyncHandler(async (req, res) => {
  const collection = await collectionService.updateCollection(
    req.user._id,
    req.params.id,
    req.body
  );
  return sendSuccess(res, { collection });
});

export const deleteCollection = asyncHandler(async (req, res) => {
  const result = await collectionService.deleteCollection(req.user._id, req.params.id);
  return sendSuccess(res, result);
});
