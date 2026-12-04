import { Video } from '../models/Video.js';
import { AppError } from '../middleware/errorHandler.js';

export async function addNote(userId, videoId, { content, timestampSeconds = null }) {
  const video = await Video.findOne({ _id: videoId, userId });
  if (!video) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }

  video.notes.push({
    content: content.trim(),
    timestampSeconds: timestampSeconds !== null && timestampSeconds !== undefined ? Math.floor(timestampSeconds) : null,
  });

  await video.save();
  const createdNote = video.notes[video.notes.length - 1];
  return createdNote.toObject();
}

export async function updateNote(userId, videoId, noteId, updates) {
  const video = await Video.findOne({ _id: videoId, userId });
  if (!video) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }

  const note = video.notes.id(noteId);
  if (!note) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }

  if (updates.content !== undefined) {
    note.content = updates.content.trim();
  }
  if (updates.timestampSeconds !== undefined) {
    note.timestampSeconds =
      updates.timestampSeconds === null ? null : Math.floor(updates.timestampSeconds);
  }

  await video.save();
  return note.toObject();
}

export async function deleteNote(userId, videoId, noteId) {
  const video = await Video.findOne({ _id: videoId, userId });
  if (!video) {
    throw new AppError('Video not found', 404, 'VIDEO_NOT_FOUND');
  }

  const note = video.notes.id(noteId);
  if (!note) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }

  note.deleteOne();
  await video.save();
  return { deletedNoteId: String(noteId) };
}
