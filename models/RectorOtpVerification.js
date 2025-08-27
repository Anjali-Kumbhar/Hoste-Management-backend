const mongoose = require("mongoose");

const rectorOtpVerificationSchema = new mongoose.Schema({
  email: String,
  otp: String,
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("RectorOtpVerification", rectorOtpVerificationSchema);
