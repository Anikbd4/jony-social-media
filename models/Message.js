const mongoose = require('mongoose');
const messageSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, default: '' },
  media: { type: String, default: '' },
  mediaType: { type: String, enum: ['none', 'image', 'video'], default: 'none' },
  msgType: { type: String, enum: ['text', 'call'], default: 'text' },
  callType: { type: String, enum: ['audio', 'video', ''], default: '' },
  callStatus: { type: String, enum: ['missed', 'ended', 'rejected', ''], default: '' },
  callDuration: { type: Number, default: 0 },
  read: { type: Boolean, default: false }
}, { timestamps: true });
module.exports = mongoose.model('Message', messageSchema);
