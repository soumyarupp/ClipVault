import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { AppError, asyncHandler, sendSuccess } from '../middleware/errorHandler.js';
import { clearAuthCookie, setAuthCookie, signAuthToken } from '../middleware/auth.js';
import { ensureDefaultCollection } from '../services/collectionService.js';

const BCRYPT_ROUNDS = 12;

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
  });

  await ensureDefaultCollection(user._id);

  const token = signAuthToken(user._id);
  setAuthCookie(res, token);

  return sendSuccess(res, { user: user.toJSON() }, 201);
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  await ensureDefaultCollection(user._id);

  const token = signAuthToken(user._id);
  setAuthCookie(res, token);

  return sendSuccess(res, { user: user.toJSON() });
});

export const logout = asyncHandler(async (_req, res) => {
  clearAuthCookie(res);
  return sendSuccess(res, { message: 'Logged out successfully' });
});

export const getMe = asyncHandler(async (req, res) => {
  return sendSuccess(res, { user: req.user.toJSON() });
});

export const updateMe = asyncHandler(async (req, res) => {
  const { name, themePreference } = req.body;

  if (name !== undefined) {
    req.user.name = name.trim();
  }
  if (themePreference !== undefined) {
    req.user.themePreference = themePreference;
  }

  await req.user.save();
  return sendSuccess(res, { user: req.user.toJSON() });
});
