import mongoose from 'mongoose';
import { Collection, DEFAULT_COLLECTION_NAME } from '../models/Collection.js';
import { Video } from '../models/Video.js';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Ensures the user has a default "Uncategorized" collection and returns it.
 */
export async function ensureDefaultCollection(userId) {
  let defaultCol = await Collection.findOne({ userId, isDefault: true });
  if (defaultCol) return defaultCol;

  try {
    defaultCol = await Collection.create({
      userId,
      name: DEFAULT_COLLECTION_NAME,
      description: 'Default collection for uncategorized videos',
      isDefault: true,
    });
    return defaultCol;
  } catch (err) {
    if (err?.code === 11000) {
      defaultCol = await Collection.findOne({
        userId,
        nameNormalized: DEFAULT_COLLECTION_NAME.toLowerCase(),
      });
      if (defaultCol) {
        if (!defaultCol.isDefault) {
          defaultCol.isDefault = true;
          await defaultCol.save();
        }
        return defaultCol;
      }
    }
    throw err;
  }
}

export async function listCollectionsWithCounts(userId) {
  await ensureDefaultCollection(userId);

  const ownerId = new mongoose.Types.ObjectId(String(userId));
  const [collections, counts] = await Promise.all([
    Collection.find({ userId }).sort({ isDefault: -1, name: 1 }).lean(),
    Video.aggregate([
      { $match: { userId: ownerId } },
      { $group: { _id: '$collectionId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(counts.map((entry) => [String(entry._id), entry.count]));

  return collections.map((col) => ({
    _id: col._id,
    userId: col.userId,
    name: col.name,
    description: col.description,
    isDefault: Boolean(col.isDefault),
    videoCount: countMap.get(String(col._id)) || 0,
    createdAt: col.createdAt,
    updatedAt: col.updatedAt,
  }));
}

export async function createCollection(userId, { name, description = '' }) {
  const trimmedName = name.trim();
  if (trimmedName.toLowerCase() === DEFAULT_COLLECTION_NAME.toLowerCase()) {
    throw new AppError(
      'The "Uncategorized" collection already exists by default.',
      409,
      'DUPLICATE_COLLECTION'
    );
  }

  const collection = await Collection.create({
    userId,
    name: trimmedName,
    description: description.trim(),
    isDefault: false,
  });

  return {
    ...collection.toJSON(),
    videoCount: 0,
  };
}

export async function updateCollection(userId, collectionId, updates) {
  const collection = await Collection.findOne({ _id: collectionId, userId });
  if (!collection) {
    throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
  }

  if (collection.isDefault && updates.name && updates.name.trim() !== collection.name) {
    throw new AppError('The default "Uncategorized" collection cannot be renamed', 400, 'DEFAULT_COLLECTION_LOCKED');
  }

  if (updates.name !== undefined) {
    collection.name = updates.name.trim();
  }
  if (updates.description !== undefined) {
    collection.description = updates.description.trim();
  }

  await collection.save();

  const videoCount = await Video.countDocuments({ userId, collectionId: collection._id });
  return {
    ...collection.toJSON(),
    videoCount,
  };
}

export async function deleteCollection(userId, collectionId) {
  const collection = await Collection.findOne({ _id: collectionId, userId });
  if (!collection) {
    throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
  }

  if (collection.isDefault) {
    throw new AppError('The default "Uncategorized" collection cannot be deleted', 400, 'DEFAULT_COLLECTION_LOCKED');
  }

  const defaultCol = await ensureDefaultCollection(userId);

  const moveResult = await Video.updateMany(
    { userId, collectionId: collection._id },
    { $set: { collectionId: defaultCol._id } }
  );

  await collection.deleteOne();

  return {
    deletedId: String(collection._id),
    reassignedVideos: moveResult.modifiedCount || 0,
    fallbackCollectionId: String(defaultCol._id),
  };
}
