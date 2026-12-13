'use strict';

/**
 * @fileoverview Unit tests verifying DPDP explicit consent validation and audit storage
 * across registration, support/grievance requests, and feedback submissions.
 */

jest.mock('mongoose', () => ({}));
jest.mock('bcrypt', () => ({
  hash: jest.fn().mockResolvedValue('hashed-password'),
}));

jest.mock('../models', () => {
  const MockUser = jest.fn(function MockUserCtor(doc) {
    Object.assign(this, doc);
    this._id = 'user-new-1';
    this.createEmailVerificationOTP = jest.fn().mockReturnValue('123456');
    this.save = jest.fn().mockResolvedValue(this);
    this.toSafeObject = jest.fn(() => ({
      id: this._id,
      username: this.username,
      email: this.email,
      consentAcceptedAt: this.consentAcceptedAt,
      consentVersion: this.consentVersion,
    }));
  });
  MockUser.findOne = jest.fn().mockResolvedValue(null);
  MockUser.findById = jest.fn();
  MockUser.deleteOne = jest.fn();

  return {
    User: MockUser,
    SupportMessage: {
      create: jest.fn(),
    },
    Debate: {
      countDocuments: jest.fn(),
    },
  };
});

jest.mock('../models/Feedback', () => ({
  findOne: jest.fn(),
  create: jest.fn(),
}));

jest.mock('../config/redis', () => ({
  get: jest.fn().mockResolvedValue(null),
  setex: jest.fn().mockResolvedValue('OK'),
  del: jest.fn().mockResolvedValue(1),
}));

jest.mock('../services/email.service', () => ({
  sendVerificationEmail: jest.fn().mockResolvedValue(true),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
  sendMail: jest.fn().mockResolvedValue(true),
}));

jest.mock('../services/security-logger.service', () => ({
  logHoneypotTriggered: jest.fn(),
  logRegistration: jest.fn(),
}));

const bcrypt = require('bcrypt');
const { User, SupportMessage, Debate } = require('../models');
const Feedback = require('../models/Feedback');
const emailService = require('../services/email.service');
const { register } = require('../controllers/auth.controller');
const { submitSupportRequest } = require('../controllers/support.controller');
const { submitFeedback } = require('../controllers/feedback.controller');

describe('DPDP Explicit Consent Enforcement', () => {
  let req;
  let res;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-for-dpdp-unit-tests';
    req = { body: {}, headers: {}, cookies: {}, ip: '127.0.0.1' };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      cookie: jest.fn(),
    };
    jest.clearAllMocks();
  });

  describe('auth.controller.register', () => {
    it('rejects registration with 400 when consentAccepted is false', async () => {
      req.body = {
        username: 'debater_one',
        email: 'debater@example.com',
        password: 'StrongPassword1!',
        consentAccepted: false,
      };

      await register(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Please accept the Terms of Service and Privacy Policy to create an account.',
      });
      expect(bcrypt.hash).not.toHaveBeenCalled();
    });

    it('records consentAcceptedAt and consentVersion when consentAccepted is true', async () => {
      User.findOne.mockResolvedValue(null);
      req.body = {
        username: 'debater_two',
        email: 'debater2@example.com',
        password: 'StrongPassword1!',
        consentAccepted: true,
      };

      await register(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(User).toHaveBeenCalledWith(
        expect.objectContaining({
          username: 'debater_two',
          email: 'debater2@example.com',
          consentAcceptedAt: expect.any(Date),
          consentVersion: '2026-12',
        })
      );
    });
  });

  describe('support.controller.submitSupportRequest', () => {
    it('rejects support submission with 400 when consentAccepted is false', async () => {
      req.body = {
        name: 'Shameer',
        email: 'user@example.com',
        topic: 'grievance',
        message: 'I would like to exercise my DPDP correction right.',
        consentAccepted: false,
      };

      await submitSupportRequest(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Please confirm consent to process your request under our Privacy Policy.',
      });
      expect(SupportMessage.create).not.toHaveBeenCalled();
    });

    it('persists grievance topic and consent metadata when consentAccepted is true', async () => {
      SupportMessage.create.mockResolvedValue({ _id: 'ticket-dpdp-1' });
      req.body = {
        name: 'Shameer',
        email: 'user@example.com',
        topic: 'grievance',
        message: 'Requesting correction of my account email record.',
        consentAccepted: true,
      };

      await submitSupportRequest(req, res);

      expect(SupportMessage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: 'grievance',
          consentAcceptedAt: expect.any(Date),
          consentVersion: '2026-12',
        })
      );
      expect(emailService.sendMail).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: 'grievance',
          ticketId: 'ticket-dpdp-1',
        })
      );
    });
  });

  describe('feedback.controller.submitFeedback', () => {
    it('rejects feedback with 400 when consentAccepted is false', async () => {
      req.user = { id: 'user-1', username: 'shameer' };
      req.body = {
        rating: 5,
        reviewText: 'Very clear bilingual practice sessions!',
        category: 'review',
        consentAccepted: false,
      };

      await submitFeedback(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: 'Please accept our Privacy Policy to submit feedback.',
      });
      expect(Feedback.create).not.toHaveBeenCalled();
    });

    it('stores consentAcceptedAt and consentVersion when feedback is submitted with consent', async () => {
      req.user = { id: 'user-1', username: 'shameer' };
      req.body = {
        rating: 5,
        reviewText: 'Very helpful AI feedback after each debate round.',
        category: 'review',
        isPublic: true,
        consentAccepted: true,
      };
      User.findById.mockResolvedValue({ _id: 'user-1', totalDebates: 2 });
      Debate.countDocuments.mockResolvedValue(2);
      Feedback.findOne.mockResolvedValue(null);
      Feedback.create.mockResolvedValue({ _id: 'fb-1', rating: 5 });

      await submitFeedback(req, res);

      expect(Feedback.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          consentAcceptedAt: expect.any(Date),
          consentVersion: '2026-12',
        })
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });
  });
});
