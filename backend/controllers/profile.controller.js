const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const { User, Debate } = require('../models');
const redisClient = require('../config/redis');

/* ── Multer config for avatar uploads ── */
const avatarDir = path.resolve(__dirname, '..', 'uploads', 'avatars');
if (!fs.existsSync(avatarDir)) fs.mkdirSync(avatarDir, { recursive: true });

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

/** Verify file magic bytes match an allowed raster image signature. */
function detectImageType(filePath) {
  let fd;
  try {
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return null;

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return 'image/jpeg';
    }
    if (
      bytesRead >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
      return 'image/png';
    }
    if (buf.toString('ascii', 0, 4) === 'GIF8') {
      return 'image/gif';
    }
    if (
      bytesRead >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    ) {
      return 'image/webp';
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* ignore */ }
    }
  }
}

/** Delete an avatar file only if it resolves strictly inside avatarDir. */
function safeUnlinkAvatar(picUrl) {
  if (typeof picUrl !== 'string' || !picUrl.startsWith('/uploads/avatars/')) return;
  const filename = path.basename(picUrl);
  const resolved = path.resolve(avatarDir, filename);
  if (!resolved.startsWith(avatarDir + path.sep)) return;
  if (fs.existsSync(resolved)) {
    fs.unlinkSync(resolved);
  }
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, avatarDir),
  filename: (req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || '.jpg';
    const token = crypto.randomBytes(16).toString('hex');
    cb(null, `${req.user.id}_${token}${ext}`);
  },
});

const avatarUpload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (MIME_TO_EXT[file.mimetype] && (!ext || ALLOWED_EXTS.has(ext))) {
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
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }
    try {
      const detectedMime = detectImageType(req.file.path);
      if (!detectedMime) {
        if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Invalid or corrupted image file content' });
      }

      // Normalize extension to match actual detected image bytes
      const expectedExt = MIME_TO_EXT[detectedMime];
      let finalFilename = req.file.filename;
      if (path.extname(finalFilename) !== expectedExt) {
        const renamed = `${path.basename(finalFilename, path.extname(finalFilename))}${expectedExt}`;
        const renamedPath = path.resolve(avatarDir, renamed);
        fs.renameSync(req.file.path, renamedPath);
        finalFilename = renamed;
      }

      const existing = await User.findById(req.user.id).select('profilePicUrl');
      if (existing?.profilePicUrl) {
        safeUnlinkAvatar(existing.profilePicUrl);
      }

      const picUrl = `/uploads/avatars/${finalFilename}`;
      await User.findByIdAndUpdate(req.user.id, { profilePicUrl: picUrl });
      return res.status(200).json({ profilePicUrl: picUrl });
    } catch (error) {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch { /* ignore */ }
      }
      console.error('Error uploading profile pic:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });
}

async function removeProfilePic(req, res) {
  try {
    const user = await User.findById(req.user.id);
    if (user?.profilePicUrl) {
      safeUnlinkAvatar(user.profilePicUrl);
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
    const bio = (req.body.bio ?? '').slice(0, 200);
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

