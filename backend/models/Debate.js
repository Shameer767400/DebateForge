const mongoose = require('mongoose');

const { Schema } = mongoose;

const ArgumentSchema = new Schema(
  {
    speaker: {
      type: String,
      required: true,
      enum: ['user', 'ai'],
    },
    speakerName: {
      type: String,
      default: null,
    },
    speakerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    speakerAvatar: {
      type: String,
      default: null,
    },
    content: {
      type: String,
      required: true,
    },
    scores: {
      logic: {
        type: Number,
        min: 0,
        max: 100,
        default: null,
      },
      evidence: {
        type: Number,
        min: 0,
        max: 100,
        default: null,
      },
      clarity: {
        type: Number,
        min: 0,
        max: 100,
        default: null,
      },
      overall: {
        type: Number,
        min: 0,
        max: 100,
        default: null,
      },
      // overall = Math.round((logic + evidence + clarity) / 3)
      // computed and stored when scores are saved
    },
    fallacy: {
      detected: {
        type: Boolean,
        default: false,
      },
      type: {
        type: String,
        default: null,
      },
      confidence: {
        type: Number,
        default: null, // 0-100
      },
      explanation: {
        type: String,
        default: null,
      },
    },
    turnNumber: {
      type: Number,
      required: true,
    },
    audioDuration: {
      type: Number,
      default: null, // seconds of audio
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
  }
);

/* ── Phase history sub-document (Addition 6) ── */
const PhaseEntrySchema = new Schema(
  {
    phase: { type: String, required: true },
    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date, default: null },
    roundsInPhase: { type: Number, default: 0 },
  },
  { _id: false }
);

const DebateSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      default: null,
    },
    topicSnapshot: {
      type: String,
      required: true,
      // Store the topic title at debate start
      // so if topic is deleted, we still have the text
    },
    userSide: {
      type: String,
      required: true,
      enum: ['for', 'against'],
    },
    difficulty: {
      type: String,
      required: true,
      enum: ['beginner', 'intermediate', 'expert', 'devils_advocate'],
    },
    persona: {
      type: String,
      default: 'balanced',
      enum: ['balanced', 'socratic', 'aggressive', 'academic', 'casual'],
    },

    /* ── Addition 6: Formal Debate Format Fields ── */
    language: {
      type: String,
      default: 'en',
    },
    roomCode: {
      type: String,
      uppercase: true,
      trim: true,
      index: true,
      sparse: true,
    },
    capacity: {
      type: Number,
      default: 4,
    },
    participants: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        name: { type: String, default: 'Candidate' },
        avatar: { type: String, default: null },
        isAI: { type: Boolean, default: false },
        roleTitle: { type: String, default: null },
        seatNumber: { type: Number, default: 1 },
        joinedAt: { type: Date, default: Date.now },
        speakingTimeSeconds: { type: Number, default: 0 },
        turnCount: { type: Number, default: 0 },
        score: { type: Number, default: null },
        verdict: { type: String, enum: ['SELECTED', 'WAITLISTED', 'REJECTED', null], default: null },
        feedback: { type: String, default: null },
        judgeScoreSnapshot: { type: Schema.Types.Mixed, default: null },
      },
    ],
    format: {
      type: String,
      default: 'freeform',
      enum: ['freeform', 'oxford', 'lincoln_douglas', 'parliamentary', 'group_discussion'],
    },
    status: {
      type: String,
      enum: ['waiting', 'active', 'completed'],
      default: 'active',
    },
    currentPhase: {
      type: String,
      default: 'opening',
      enum: ['opening', 'rebuttal', 'cross_examination', 'closing', 'judging', 'ended'],
    },
    judgeScore: {
      rubric: {
        type: [{
          _id: false,
          criterion: { type: String, enum: ['reasoning', 'support', 'engagement', 'clarity'] },
          user: { type: Number, min: 0, max: 100 },
          ai: { type: Number, min: 0, max: 100 },
        }],
        default: undefined,
      },
      userScore: { type: Number, default: null },
      aiScore: { type: Number, default: null },
      feedback: { type: String, default: null },
      winner: { type: String, default: null },
      userStrengths: { type: String, default: null },
      userWeaknesses: { type: String, default: null },
      areasToImprove: {
        type: [String],
        default: [],
      },
      grammarMistakes: {
        type: [String],
        default: [],
      },
      reportCardHeadline: { type: String, default: null },
      improvementSummary: { type: String, default: null },
      gdVerdict: {
        status: { type: String, enum: ['SELECTED', 'WAITLISTED', 'REJECTED', null], default: null },
        selectionTitle: { type: String, default: null },
        entryTimingScore: { type: Number, default: null },
        contentDepthScore: { type: Number, default: null },
        listeningSynthesisScore: { type: Number, default: null },
        leadershipScore: { type: Number, default: null },
        panelRemarks: { type: String, default: null },
      },
    },
    phaseHistory: [PhaseEntrySchema],
    /* ── End Addition 6 ── */

    arguments: [ArgumentSchema], // EMBEDDED array of all turns
    totalRounds: {
      type: Number,
      default: 0,
    },
    winner: {
      type: String,
      default: null,
      enum: ['user', 'ai', 'draw', null],
    },
    userFinalScore: {
      type: Number,
      default: null,
    },
    durationSecs: {
      type: Number,
      default: null,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    endedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

DebateSchema.index({ userId: 1, startedAt: -1 });

// Winner filter (win/loss stats, admin analytics)
DebateSchema.index({ winner: 1 });

// Topic analytics (which topics get debated most)
DebateSchema.index({ topicId: 1 });

// Format analytics (institution reporting: Oxford vs parliamentary usage)
DebateSchema.index({ format: 1, startedAt: -1 });

// organizationId placeholder — add this when multi-tenancy is implemented
// DebateSchema.index({ organizationId: 1, startedAt: -1 });


DebateSchema.methods.getUserArguments = function getUserArguments() {
  return this.arguments.filter((a) => a.speaker === 'user');
};

DebateSchema.methods.getAverageScore = function getAverageScore() {
  const userArgs = this.getUserArguments().filter(
    (a) => a.scores && a.scores.overall != null
  );
  if (!userArgs.length) return 0;

  const total = userArgs.reduce((sum, a) => sum + a.scores.overall, 0);
  return Math.round(total / userArgs.length);
};

const Debate = mongoose.models.Debate || mongoose.model('Debate', DebateSchema);

module.exports = Debate;
