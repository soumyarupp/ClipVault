import mongoose from 'mongoose';

export const WATCH_STATUSES = ['Not Started', 'Currently Watching', 'Completed'];

const noteSchema = new mongoose.Schema(
  {
    content: {
      type: String,
      required: [true, 'Note content is required'],
      trim: true,
      minlength: [1, 'Note content cannot be empty'],
      maxlength: [4000, 'Note content cannot exceed 4000 characters'],
    },
    timestampSeconds: {
      type: Number,
      default: null,
      min: [0, 'Timestamp cannot be negative'],
      max: [86400 * 7, 'Timestamp is out of range'],
    },
  },
  {
    timestamps: true,
  }
);

const videoSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    originalUrl: {
      type: String,
      required: [true, 'Video URL is required'],
      trim: true,
      maxlength: [2048, 'URL cannot exceed 2048 characters'],
    },
    normalizedUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: [2048, 'Normalized URL cannot exceed 2048 characters'],
    },
    platform: {
      type: String,
      required: true,
      enum: ['youtube', 'vimeo', 'dailymotion', 'loom', 'streamable', 'ted', 'direct', 'other'],
      default: 'other',
    },
    videoId: {
      type: String,
      default: null,
      trim: true,
    },
    title: {
      type: String,
      required: [true, 'Video title is required'],
      trim: true,
      minlength: [1, 'Title cannot be empty'],
      maxlength: [300, 'Title cannot exceed 300 characters'],
    },
    thumbnailUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2048, 'Thumbnail URL cannot exceed 2048 characters'],
    },
    creator: {
      type: String,
      default: '',
      trim: true,
      maxlength: [200, 'Creator name cannot exceed 200 characters'],
    },
    duration: {
      type: Number,
      default: null,
      min: [0, 'Duration cannot be negative'],
    },
    collectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Collection',
      required: true,
      index: true,
    },
    tags: {
      type: [String],
      default: [],
      set: deduplicateTags,
    },
    watchStatus: {
      type: String,
      enum: WATCH_STATUSES,
      default: 'Not Started',
    },
    progress: {
      type: Number,
      default: 0,
      min: [0, 'Progress must be between 0 and 100'],
      max: [100, 'Progress must be between 0 and 100'],
    },
    lastPositionSeconds: {
      type: Number,
      default: 0,
      min: [0, 'Position cannot be negative'],
    },
    lastWatchedAt: {
      type: Date,
      default: null,
    },
    isFavorite: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: [noteSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

/**
 * Normalizes and deduplicates tags (trimmed, lowercase, preserving first occurrence).
 */
export function deduplicateTags(rawTags) {
  if (!Array.isArray(rawTags)) return [];
  const seen = new Set();
  const result = [];
  for (const tag of rawTags) {
    if (typeof tag !== 'string') continue;
    const cleaned = tag.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!cleaned || cleaned.length > 40 || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }
  return result.slice(0, 25);
}

// Required indexes for performance, filtering, and duplicate detection
videoSchema.index({ userId: 1, normalizedUrl: 1 }, { unique: true });
videoSchema.index({ userId: 1, collectionId: 1 });
videoSchema.index({ userId: 1, tags: 1 });
videoSchema.index({ userId: 1, watchStatus: 1 });
videoSchema.index({ userId: 1, isFavorite: 1 });
videoSchema.index({ userId: 1, createdAt: -1 });
videoSchema.index({ userId: 1, updatedAt: -1 });
videoSchema.index({ userId: 1, lastWatchedAt: -1 });
videoSchema.index({ userId: 1, title: 1 });
videoSchema.index({ title: 'text', tags: 'text' });

export const Video = mongoose.model('Video', videoSchema);
