const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

// Set env vars BEFORE any test imports server.js (which calls process.exit if missing)
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key-for-jest-32chars!!';
process.env.NODE_ENV = 'test';
// Imported before the replica set starts. Never load a developer database URI.
process.env.MONGODB_URI = 'mongodb://127.0.0.1/test';
// Isolate tests from real developer .env credentials (Redis, SMTP, Resend, Razorpay, Cloudflare, Turnstile)
process.env.REDIS_URL = '';
process.env.SMTP_USER = '';
process.env.SMTP_PASS = '';
process.env.RESEND_API_KEY = '';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.CLOUDFLARE_ORIGIN_SECRET = '';
process.env.TURNSTILE_SECRET_KEY = '';
process.env.SECURITY_ALERT_WEBHOOK_URL = '';

// Timeout for slow startup in CI/local runs
jest.setTimeout(60000);

let mongoServer;

beforeAll(async () => {
  // Start a transaction-capable in-memory replica set
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  await mongoose.connect(uri);
});

afterAll(async () => {
  // Disconnect Mongoose and stop the in-memory replica set
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

afterEach(async () => {
  // Clean up all data between tests to ensure test isolation
  if (mongoose.connection.readyState === 1) {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      const collection = collections[key];
      await collection.deleteMany();
    }
  }
});
