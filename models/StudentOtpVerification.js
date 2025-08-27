const mongoose = require("mongoose");

const studuentOtpVerificationSchema = new mongoose.Schema({
  email: String,
  otp: String,
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("StudentOtpVerification", studuentOtpVerificationSchema);
