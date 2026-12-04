import { asyncHandler, sendSuccess } from '../middleware/errorHandler.js';
import * as noteService from '../services/noteService.js';

export const createNote = asyncHandler(async (req, res) => {
  const note = await noteService.addNote(req.user._id, req.params.id, req.body);
  return sendSuccess(res, { note }, 201);
});

export const updateNote = asyncHandler(async (req, res) => {
  const note = await noteService.updateNote(
    req.user._id,
    req.params.id,
    req.params.noteId,
    req.body
  );
  return sendSuccess(res, { note });
});

export const deleteNote = asyncHandler(async (req, res) => {
  const result = await noteService.deleteNote(req.user._id, req.params.id, req.params.noteId);
  return sendSuccess(res, result);
});
