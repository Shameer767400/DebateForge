const mongoose = require('mongoose');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const { User, Debate } = require('../models');
const redisClient = require('../config/redis');
const { stripHtml } = require('../utils/sanitize');

/* ── Multer config for avatar uploads ── */
const avatarDir = path.join(__dirname, '..', 'uploads', 'avatars');
if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true });
const resolvedAvatarDir = path.resolve(avatarDir);

/**
 * Inspect binary magic bytes to verify genuine image format regardless of
 * client-supplied MIME type or file extension.
 */
function detectImageFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return 'png';
  // GIF: GIF87a or GIF89a
  const header6 = buf.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') return 'gif';
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return 'webp';
  return null;
}

const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    if (/^image\/(jpeg|png|gif|webp)$/.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, GIF, and WebP images are allowed'));
    }
  },
}).single('avatar');

async function uploadProfilePic(req, res) {
  avatarUpload(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Upload failed' });
    }
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'No file provided' });
    }

    const detectedExt = detectImageFormat(req.file.buffer);
    if (!detectedExt) {
      return res.status(400).json({ error: 'Invalid or corrupted image file' });
    }

    const safeFilename = `${String(req.user.id).replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${detectedExt}`;
    const targetPath = path.resolve(resolvedAvatarDir, safeFilename);
    if (!targetPath.startsWith(resolvedAvatarDir + path.sep)) {
      return res.status(400).json({ error: 'Invalid file path' });
    }

    try {
      const existingUser = await User.findById(req.user.id).select('profilePicUrl');
      await fs.promises.writeFile(targetPath, req.file.buffer, { mode: 0o644 });

      const picUrl = `/uploads/avatars/${safeFilename}`;
      await User.findByIdAndUpdate(req.user.id, { profilePicUrl: picUrl });

      // Remove prior avatar inside avatarDir if present
      if (existingUser?.profilePicUrl && existingUser.profilePicUrl.startsWith('/uploads/avatars/')) {
        const oldName = path.basename(existingUser.profilePicUrl);
        const oldPath = path.resolve(resolvedAvatarDir, oldName);
        if (oldPath.startsWith(resolvedAvatarDir + path.sep) && oldPath !== targetPath && fs.existsSync(oldPath)) {
          fs.promises.unlink(oldPath).catch(() => {});
        }
      }

      return res.status(200).json({ profilePicUrl: picUrl });
    } catch (error) {
      console.error('Error uploading profile pic:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
}

async function removeProfilePic(req, res) {
  try {
    const user = await User.findById(req.user.id);
    if (user?.profilePicUrl) {
      if (user.profilePicUrl.startsWith('/uploads/avatars/')) {
        const safeName = path.basename(user.profilePicUrl);
        const filePath = path.resolve(resolvedAvatarDir, safeName);
        if (filePath.startsWith(resolvedAvatarDir + path.sep) && fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      user.profilePicUrl = null;
      await user.save();
    }
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error removing profile pic:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function updateBio(req, res) {
  try {
    if (typeof req.body.bio !== 'string') {
      return res.status(400).json({ error: 'Bio must be a string' });
    }
    const bio = stripHtml(req.body.bio).trim().slice(0, 200);
    await User.findByIdAndUpdate(req.user.id, { bio });
    return res.status(200).json({ bio });
  } catch (error) {
    console.error('Error updating bio:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getMyProfile(req, res) {
  try {
    const userPromise = User.findById(req.user.id).select('-passwordHash');

    const statsPromise = Debate.aggregate([
      {
        $match: { userId: new mongoose.Types.ObjectId(req.user.id) },
      },
      {
        $group: {
          _id: null,
          avgScore: { $avg: '$userFinalScore' },
          totalDebates: { $sum: 1 },
        },
      },
    ]);

    const [user, stats] = await Promise.all([userPromise, statsPromise]);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const aggregated = stats[0] || { avgScore: null, totalDebates: 0 };

    // Compute per-dimension averages from cumulative fields
    const turns = user.totalScoredTurns || 0;
    const avgLogic    = turns > 0 ? Math.round(user.totalLogicScore    / turns) : null;
    const avgEvidence = turns > 0 ? Math.round(user.totalEvidenceScore / turns) : null;
    const avgClarity  = turns > 0 ? Math.round(user.totalClarityScore  / turns) : null;

    return res.status(200).json({
      user,
      stats: {
        avgScore: aggregated.avgScore,
        totalDebates: aggregated.totalDebates,
        avgLogic,
        avgEvidence,
        avgClarity,
        totalScoredTurns: turns,
      },
      coaching: {
        level:        user.coachingState?.coachingLevel  || 0,
        activeDrill:  user.coachingState?.activeDrillFallacy || null,
        weakPhase:    user.coachingState?.weakPhase || null,
        weaknesses:   (user.coachingState?.weaknessHistory || [])
          .filter((w) => !w.improved)
          .map((w) => ({
            fallacy:     w.fallacyType,
            occurrences: w.totalOccurrences,
            cleanStreak: w.cleanStreak,
          })),
      },
    });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in getMyProfile controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getFallacyProfile(req, res) {
  try {
    const user = await User.findById(req.user.id).select('fallacyProfile');

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const map = user.fallacyProfile || new Map();
    const entries =
      map instanceof Map ? Array.from(map.entries()) : Object.entries(map.toObject ? map.toObject() : map);

    if (!entries.length) {
      return res.status(200).json({ fallacies: [] });
    }

    const total = entries.reduce((sum, [, count]) => sum + (count || 0), 0) || 1;

    const fallacies = entries
      .map(([type, count]) => ({
        type,
        count,
        percentage: Math.round(((count || 0) / total) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    return res.status(200).json({ fallacies });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in getFallacyProfile controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function getLeaderboard(req, res) {
  try {
    if (redisClient) {
      try {
        const cached = await redisClient.get('leaderboard');
        if (cached) {
          const parsed = JSON.parse(cached);
          return res.status(200).json({ leaderboard: parsed, cached: true });
        }
      } catch { /* cache read non-critical */ }
    }

    const users = await User.find({})
      .select('username eloRating wins losses totalDebates')
      .sort({ eloRating: -1 })
      .limit(50);

    const ranked = users.map((u, index) => ({
      rank: index + 1,
      username: u.username,
      eloRating: u.eloRating,
      wins: u.wins,
      losses: u.losses,
      totalDebates: u.totalDebates,
    }));

    if (redisClient) {
      try {
        await redisClient.setex('leaderboard', 60, JSON.stringify(ranked));
      } catch { /* cache write non-critical */ }
    }

    return res.status(200).json({ leaderboard: ranked, cached: false });
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Error in getLeaderboard controller:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

module.exports = {
  getMyProfile,
  getFallacyProfile,
  getLeaderboard,
  uploadProfilePic,
  removeProfilePic,
  updateBio,
};

