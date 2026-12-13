const mongoose = require('mongoose');

const supportMessageSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    name: {
      type: String,
      trim: true,
      maxlength: 100,
      default: '',
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 200,
    },
    topic: {
      type: String,
      enum: ['support', 'billing', 'bug_report', 'institution', 'feedback', 'grievance'],
      default: 'support',
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 2000,
    },
    pageUrl: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    status: {
      type: String,
      enum: ['open', 'resolved'],
      default: 'open',
    },
    consentAcceptedAt: {
      type: Date,
      default: null,
    },
    consentVersion: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

supportMessageSchema.index({ createdAt: -1 });
supportMessageSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('SupportMessage', supportMessageSchema);
