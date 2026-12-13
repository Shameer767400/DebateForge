/**
 * @fileoverview Tests for Profile Controller.
 */

jest.mock('mongoose', () => ({}));
jest.mock('multer', () => {
  const fn = () => ({ single: () => (_req, _res, cb) => cb && cb() });
  fn.memoryStorage = () => ({});
  return fn;
});
jest.mock('../models', () => ({
  User: {
    find: jest.fn(),
    findById: jest.fn(),
    deleteOne: jest.fn(),
  },
  Debate: {
    find: jest.fn(),
    deleteMany: jest.fn(),
  },
  Feedback: {
    findOne: jest.fn(),
    deleteMany: jest.fn(),
  },
  SupportMessage: {
    find: jest.fn(),
    deleteMany: jest.fn(),
  },
  Payment: {
    updateMany: jest.fn(),
  },
}));
jest.mock('../config/redis', () => ({
  get: jest.fn().mockResolvedValue(null),
  setex: jest.fn(),
  del: jest.fn()
}));

const { getLeaderboard, exportMyData, deleteMyAccount } = require('../controllers/profile.controller');
const { User, Debate, Feedback, SupportMessage, Payment } = require('../models');

describe('Profile Controller', () => {
  let req, res;

  beforeEach(() => {
    req = { user: { id: 'user-123' }, body: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      clearCookie: jest.fn()
    };
    jest.clearAllMocks();
  });

  describe('getLeaderboard', () => {
    it('should return leaderboard successfully', async () => {
      const mockUsers = [{ username: 'testuser', eloRating: 1200, wins: 10, losses: 5, totalDebates: 15 }];
      User.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue(mockUsers)
      });

      await getLeaderboard(req, res);

      expect(User.find).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ leaderboard: expect.any(Array), cached: false });
    });

    it('should return 500 if DB fails', async () => {
      User.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockRejectedValue(new Error('DB error'))
      });

      await getLeaderboard(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Internal server error' });
    });
  });

  describe('exportMyData (DPDP Right of Access)', () => {
    it('should return 404 if user does not exist', async () => {
      User.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue(null),
      });

      await exportMyData(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ error: 'User not found' });
    });

    it('should export safe account, debates, feedback, and support messages', async () => {
      const safeAccount = { id: 'user-123', username: 'shameer', email: 'shameer@example.com' };
      User.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({
          toSafeObject: () => safeAccount,
        }),
      });
      Debate.find.mockReturnValue({
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([{ _id: 'deb-1', topic: 'AI regulation' }]),
      });
      Feedback.findOne.mockReturnValue({
        select: jest.fn().mockResolvedValue({ rating: 5, reviewText: 'Great voice coach!' }),
      });
      SupportMessage.find.mockReturnValue({
        select: jest.fn().mockResolvedValue([{ topic: 'support', subject: 'Billing' }]),
      });

      await exportMyData(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          exportedAt: expect.any(String),
          policyVersion: '2026-12',
          account: safeAccount,
          debates: [{ _id: 'deb-1', topic: 'AI regulation' }],
          feedback: { rating: 5, reviewText: 'Great voice coach!' },
          supportMessages: [{ topic: 'support', subject: 'Billing' }],
        })
      );
    });
  });

  describe('deleteMyAccount (DPDP Right to Erasure)', () => {
    it('should return 400 when currentPassword is missing', async () => {
      req.body = {};

      await deleteMyAccount(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Current password is required to delete your account.',
      });
    });

    it('should return 401 when currentPassword is incorrect', async () => {
      req.body = { currentPassword: 'WrongPassword1!' };
      User.findById.mockResolvedValue({
        _id: 'user-123',
        comparePassword: jest.fn().mockResolvedValue(false),
      });

      await deleteMyAccount(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: 'Incorrect password.' });
      expect(User.deleteOne).not.toHaveBeenCalled();
    });

    it('should erase personal data, anonymize payment notes, delete user, and clear auth cookie', async () => {
      req.body = { currentPassword: 'ValidPassword1!' };
      User.findById.mockResolvedValue({
        _id: 'user-123',
        profilePicUrl: '',
        comparePassword: jest.fn().mockResolvedValue(true),
      });
      Debate.deleteMany.mockResolvedValue({ deletedCount: 2 });
      Feedback.deleteMany.mockResolvedValue({ deletedCount: 1 });
      SupportMessage.deleteMany.mockResolvedValue({ deletedCount: 1 });
      Payment.updateMany.mockResolvedValue({ modifiedCount: 1 });
      User.deleteOne.mockResolvedValue({ deletedCount: 1 });

      await deleteMyAccount(req, res);

      expect(Debate.deleteMany).toHaveBeenCalledWith({ userId: 'user-123' });
      expect(Feedback.deleteMany).toHaveBeenCalledWith({ userId: 'user-123' });
      expect(SupportMessage.deleteMany).toHaveBeenCalledWith({ userId: 'user-123' });
      expect(Payment.updateMany).toHaveBeenCalledWith(
        { userId: 'user-123' },
        {
          $set: {
            notes: expect.objectContaining({
              anonymized: true,
              erasedAt: expect.any(String),
            }),
          },
        }
      );
      expect(User.deleteOne).toHaveBeenCalledWith({ _id: 'user-123' });
      expect(res.clearCookie).toHaveBeenCalledWith('token', expect.objectContaining({ httpOnly: true, path: '/' }));
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        message: 'Your account and associated personal data have been permanently deleted.',
      });
    });
  });
});
