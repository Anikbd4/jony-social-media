const mongoose = require('mongoose');
const otpSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  code: { type: String, required: true },
  purpose: { type: String, enum: ['signup', 'login'], required: true },
  userData: { type: Object, default: null },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
module.exports = mongoose.model('OTP', otpSchema);
