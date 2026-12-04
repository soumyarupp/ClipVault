import mongoose from 'mongoose';
import { Collection } from '../models/Collection.js';
import { Video, deduplicateTags } from '../models/Video.js';
import { AppError } from '../middleware/errorHandler.js';
import { ensureDefaultCollection } from './collectionService.js';
import { parseAndNormalizeVideoUrl } from './urlService.js';

const SORT_OPTIONS = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  title: { title: 1, _id: 1 },
  recentlyUpdated: { updatedAt: -1, _id: -1 },
  recentlyWatched: { lastWatchedAt: -1, updatedAt: -1 },
};

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function resolveCollectionForUser(userId, requestedCollectionId) {
  if (!requestedCollectionId) {
    return ensureDefaultCollection(userId);
  }
  const collection = await Collection.findOne({ _id: requestedCollectionId, userId });
  if (!collection) {
    throw new AppError('Selected collection does not exist', 404, 'COLLECTION_NOT_FOUND');
  }
  return collection;
}

export async function createVideo(userId, payload) {
  const parsed = parseAndNormalizeVideoUrl(payload.url);

  const existing = await Video.findOne({
    userId,
    normalizedUrl: parsed.normalizedUrl,
  })
    .select('_id title')
    .lean();

  if (existing) {
    throw new AppError(
      'This video URL is already saved in your library',
      409,
      'DUPLICATE_VIDEO',
      { existingVideoId: String(existing._id), title: existing.title }
    );
  }

  const collection = await resolveCollectionForUser(userId, payload.collectionId);
  const watchStatus = payload.watchStatus || 'Not Started';
  let progress = payload.progress ?? 0;
  if (watchStatus === 'Completed') progress = 100;

  const video = await Video.create({
    userId,
    originalUrl: parsed.originalUrl,
    normalizedUrl: parsed.normalizedUrl,
    platform: payload.platform || parsed.platform,
    videoId: parsed.videoId,
    title: payload.title.trim(),
    thumbnailUrl: (payload.thumbnailUrl || '').trim(),
    creator: (payload.creator || '').trim(),
    duration: payload.duration ?? null,
    collectionId: collection._id,
    tags: deduplicateTags(payload.tags || []),
    watchStatus,
    progress,
    lastPositionSeconds: payload.lastPositionSeconds ?? 0,
    lastWatchedAt: watchStatus !== 'Not Started' || progress > 0 ? new Date() : null,
    isFavorite: Boolean(payload.isFavorite),
  });

  return Video.findById(video._id).populate('collectionId', 'name isDefault').lean();
}

export async function listVideos(userId, query) {
  const {
    search = '',
    collectionId,
    tags,
    watchStatus,
    favorite,
    platform,
    sort = 'newest',
    page = 1,
    limit = 12,
  } = query;

  const filter = { userId };

  if (search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [{ title: regex }, { tags: regex }, { creator: regex }];
  }

  if (collectionId) {
    filter.collectionId = collectionId;
  }

  if (tags) {
    const tagList = Array.isArray(tags)
      ? tags
      : String(tags)
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
    if (tagList.length > 0) {
      filter.tags = { $all: tagList };
    }
  }

  if (watchStatus) {
    filter.watchStatus = watchStatus;
  }

  if (favorite === 'true' || favorite === true) {
    filter.isFavorite = true;
  }

  if (platform) {
    filter.platform = platform;
  }

  const sortSpec = SORT_OPTIONS[sort] || SORT_OPTIONS.newest;
  const skip = (page - 1) * limit;

  const [items, totalItems, availableTags] = await Promise.all([
    Video.find(filter)
      .sort(sortSpec)
      .skip(skip)
      .limit(limit)
      .populate('collectionId', 'name isDefault')
      .lean(),
    Video.countDocuments(filter),
    Video.distinct('tags', { userId }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / limit));

  return {
    items,
    availableTags: availableTags.sort((a, b) => a.localeCompare(b)),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
}

export async function getVideoById(userId, videoId) {
  const video = await Video.findOne({ _id: videoId, userId })
    .populate('collectionId', 'name isDefault')
    .lean();

  if (!video) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }

  return video;
}

export async function updateVideo(userId, videoId, updates) {
  const video = await Video.findOne({ _id: videoId, userId });
  if (!video) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }

  if (updates.collectionId !== undefined) {
    const collection = await resolveCollectionForUser(userId, updates.collectionId);
    video.collectionId = collection._id;
  }

  if (updates.title !== undefined) {
    video.title = updates.title.trim();
  }

  if (updates.thumbnailUrl !== undefined) {
    video.thumbnailUrl = updates.thumbnailUrl.trim();
  }

  if (updates.tags !== undefined) {
    video.tags = deduplicateTags(updates.tags);
  }

  if (updates.isFavorite !== undefined) {
    video.isFavorite = Boolean(updates.isFavorite);
  }

  let watchedInteraction = false;

  if (updates.duration !== undefined && updates.duration !== null && updates.duration > 0) {
    video.duration = Math.round(updates.duration);
  }

  if (updates.lastPositionSeconds !== undefined) {
    video.lastPositionSeconds = Math.max(0, Math.floor(updates.lastPositionSeconds));
    watchedInteraction = true;
    if (video.duration && video.duration > 0 && updates.progress === undefined) {
      const computed = Math.min(100, Math.round((video.lastPositionSeconds / video.duration) * 100));
      video.progress = computed;
    }
  }

  if (updates.progress !== undefined) {
    video.progress = Math.min(100, Math.max(0, Math.round(updates.progress)));
    watchedInteraction = true;
  }

  if (updates.watchStatus !== undefined) {
    video.watchStatus = updates.watchStatus;
    if (updates.watchStatus === 'Completed') {
      video.progress = 100;
      watchedInteraction = true;
    } else if (updates.watchStatus === 'Not Started' && updates.progress === undefined) {
      video.progress = 0;
      video.lastPositionSeconds = 0;
    } else if (updates.watchStatus === 'Currently Watching') {
      watchedInteraction = true;
    }
  } else if (updates.progress !== undefined || updates.lastPositionSeconds !== undefined) {
    if (video.progress >= 100) {
      video.watchStatus = 'Completed';
    } else if (
      (video.progress > 0 || video.lastPositionSeconds > 0) &&
      video.watchStatus === 'Not Started'
    ) {
      video.watchStatus = 'Currently Watching';
    }
  }

  if (watchedInteraction) {
    video.lastWatchedAt = new Date();
  }

  await video.save();
  return Video.findById(video._id).populate('collectionId', 'name isDefault').lean();
}

export async function deleteVideo(userId, videoId) {
  const deleted = await Video.findOneAndDelete({ _id: videoId, userId });
  if (!deleted) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }
  return { deletedId: String(deleted._id) };
}

export async function getDashboardStats(userId) {
  const ownerId = new mongoose.Types.ObjectId(String(userId));

  const [statusAgg, favoriteCount, recentlyAdded, recentlyWatched] = await Promise.all([
    Video.aggregate([
      { $match: { userId: ownerId } },
      { $group: { _id: '$watchStatus', count: { $sum: 1 } } },
    ]),
    Video.countDocuments({ userId, isFavorite: true }),
    Video.find({ userId })
      .sort({ createdAt: -1 })
      .limit(6)
      .populate('collectionId', 'name isDefault')
      .lean(),
    Video.find({
      userId,
      $or: [{ watchStatus: 'Currently Watching' }, { lastWatchedAt: { $ne: null } }],
    })
      .sort({ lastWatchedAt: -1, updatedAt: -1 })
      .limit(6)
      .populate('collectionId', 'name isDefault')
      .lean(),
  ]);

  const counts = {
    'Not Started': 0,
    'Currently Watching': 0,
    Completed: 0,
  };
  for (const row of statusAgg) {
    if (row._id in counts) {
      counts[row._id] = row.count;
    }
  }

  const totalVideos =
    counts['Not Started'] + counts['Currently Watching'] + counts.Completed;

  return {
    summary: {
      totalVideos,
      completedVideos: counts.Completed,
      currentlyWatchingVideos: counts['Currently Watching'],
      notStartedVideos: counts['Not Started'],
      favoriteVideos: favoriteCount,
    },
    recentlyAdded,
    recentlyWatched,
  };
}
