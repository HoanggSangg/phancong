const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  eventId: { type: String, required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  body: { type: String, required: true },
  car: { type: mongoose.Schema.Types.ObjectId, ref: 'Car', required: true },
  url: { type: String, required: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ user: 1, eventId: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1 });
schema.index({ user: 1, readAt: 1 });

module.exports = mongoose.model('AdminNotification', schema);
