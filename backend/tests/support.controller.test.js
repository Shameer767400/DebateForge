'use strict';

const request = require('supertest');
const { app } = require('../server');
const { SupportMessage } = require('../models');

describe('POST /api/support', () => {
  it('allows anonymous visitors to submit a bug report or support request', async () => {
    const res = await request(app)
      .post('/api/support')
      .set('User-Agent', 'Mozilla/5.0 JestTest')
      .send({
        name: '<b>Visitor</b>',
        email: 'visitor@example.com',
        topic: 'bug_report',
        subject: 'Bilingual debate button issue',
        message: '<script>alert(1)</script>Selecting bilingual auto failed before starting debate.',
        pageUrl: '/lobby',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body).toHaveProperty('ticketId');
    expect(res.body.email).toBe('visitor@example.com');

    const saved = await SupportMessage.findById(res.body.ticketId);
    expect(saved).not.toBeNull();
    expect(saved.name).toBe('Visitor');
    expect(saved.topic).toBe('bug_report');
    expect(saved.message).not.toContain('<script>');
  });

  it('links authenticated user email automatically when email field is omitted', async () => {
    const reg = await request(app)
      .post('/api/auth/register')
      .set('User-Agent', 'Mozilla/5.0 JestTest')
      .send({
        username: 'campuslead',
        email: 'campus@college.edu',
        password: 'StrongPass1!',
      });

    const cookie = (reg.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');

    const res = await request(app)
      .post('/api/support')
      .set('User-Agent', 'Mozilla/5.0 JestTest')
      .set('Cookie', cookie)
      .send({
        topic: 'institution',
        message: 'Interested in 50 campus seats for placement season.',
        pageUrl: '/pricing',
      });

    expect(res.statusCode).toBe(201);
    expect(res.body.email).toBe('campus@college.edu');
    expect(res.body.topic).toBe('institution');
  });

  it('rejects invalid email and too-short messages', async () => {
    const badEmail = await request(app)
      .post('/api/support')
      .set('User-Agent', 'Mozilla/5.0 JestTest')
      .send({
        email: 'not-an-email',
        message: 'Long enough message for validation test.',
      });
    expect(badEmail.statusCode).toBe(400);

    const shortMsg = await request(app)
      .post('/api/support')
      .set('User-Agent', 'Mozilla/5.0 JestTest')
      .send({
        email: 'valid@example.com',
        message: 'too short',
      });
    expect(shortMsg.statusCode).toBe(400);
  });
});
