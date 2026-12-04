import mongoose from 'mongoose';

export const DEFAULT_COLLECTION_NAME = 'Uncategorized';

const collectionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Collection name is required'],
      trim: true,
      minlength: [1, 'Collection name cannot be empty'],
      maxlength: [80, 'Collection name cannot exceed 80 characters'],
    },
    nameNormalized: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        delete ret.nameNormalized;
        return ret;
      },
    },
  }
);

collectionSchema.pre('validate', function normalizeCollectionName(next) {
  if (this.name) {
    this.nameNormalized = this.name.trim().toLowerCase();
  }
  next();
});

collectionSchema.index({ userId: 1, nameNormalized: 1 }, { unique: true });
collectionSchema.index({ userId: 1, isDefault: 1 });

export const Collection = mongoose.model('Collection', collectionSchema);
