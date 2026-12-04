import { asyncHandler, sendSuccess } from '../middleware/errorHandler.js';
import * as videoService from '../services/videoService.js';
import { extractVideoMetadata } from '../services/metadataService.js';

export const fetchMetadata = asyncHandler(async (req, res) => {
  const metadata = await extractVideoMetadata(req.user._id, req.body.url);
  return sendSuccess(res, { metadata });
});

export const getDashboardStats = asyncHandler(async (req, res) => {
  const stats = await videoService.getDashboardStats(req.user._id);
  return sendSuccess(res, stats);
});

export const createVideo = asyncHandler(async (req, res) => {
  const video = await videoService.createVideo(req.user._id, req.body);
  return sendSuccess(res, { video }, 201);
});

export const getVideos = asyncHandler(async (req, res) => {
  const result = await videoService.listVideos(req.user._id, req.validatedQuery);
  return sendSuccess(res, { items: result.items, availableTags: result.availableTags }, 200, {
    pagination: result.pagination,
  });
});

export const getVideoById = asyncHandler(async (req, res) => {
  const video = await videoService.getVideoById(req.user._id, req.params.id);
  return sendSuccess(res, { video });
});

export const updateVideo = asyncHandler(async (req, res) => {
  const video = await videoService.updateVideo(req.user._id, req.params.id, req.body);
  return sendSuccess(res, { video });
});

export const deleteVideo = asyncHandler(async (req, res) => {
  const result = await videoService.deleteVideo(req.user._id, req.params.id);
  return sendSuccess(res, result);
});
