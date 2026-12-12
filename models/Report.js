const mongoose = require('mongoose');
const reportSchema = new mongoose.Schema({
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  targetType: { type: String, enum: ['post', 'story', 'user', 'comment'], required: true },
  targetId: { type: mongoose.Schema.Types.ObjectId, required: true },
  targetUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reason: { type: String, enum: ['nudity', 'violence', 'harassment', 'spam', 'hate', 'other'], default: 'other' },
  details: { type: String, default: '' },
  status: { type: String, enum: ['pending', 'reviewed', 'dismissed', 'actioned'], default: 'pending' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date }
}, { timestamps: true });
module.exports = mongoose.model('Report', reportSchema);
