// models/Student.js

const mongoose = require("mongoose");

const tempstudentdetailsSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  year: { type: String, required: true },            // e.g., FY, SY
  branch: { type: String, required: true },
  tgTeacher: { type: String, required: true },
  phone: { type: String, required: true },
  parentPhone: { type: String, required: true },
  hostelName: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("TempStudentDetails", tempstudentdetailsSchema);
