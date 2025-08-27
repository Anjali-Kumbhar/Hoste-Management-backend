require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const csrf = require("csurf");
const session = require("express-session");
const cookieParser = require("cookie-parser");
const bodyParser = require("body-parser");
const nodemailer = require("nodemailer");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

// ✅ Models
const StaffRegistration  = require("./models/StaffRegistration");
const TempUser = require("./models/TempUser");
const OtpVerification = require("./models/OtpVerification");
const TempRectorDetails = require("./models/TempRectorDetails");
const TempStudentDetails = require("./models/TempStudentDetails");
const StudentDetails = require("./models/StudentDetails");
const RectorDetails = require("./models/RectorDetails");
const StudentOtpVerification = require("./models/StudentOtpVerification");
const RectorOtpVerification = require("./models/RectorOtpVerification"); 

const app = express();
const PORT = process.env.PORT || 5001;

// ✅ Ensure uploads folder exists
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

// ✅ MongoDB Connection
mongoose.connect("mongodb://localhost:27017/shree")
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => {
    console.error("❌ MongoDB Error:", err.message);
    process.exit(1);
  });

// ✅ Multer Setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname),
});
const upload = multer({ storage });

// ✅ Middleware
app.use(cors({ origin: "http://localhost:3000", credentials: true }));
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/uploads", express.static(path.join(__dirname, "uploads"))); // Optional: serve uploads

// ✅ Session Setup
app.use(session({
  secret: process.env.SESSION_SECRET || "yoursecret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    maxAge: 1000 * 60 * 30, // 30 mins
  },
}));

// ✅ CSRF Setup (Skip only API calls that do not modify session/cookies)
const csrfProtection = csrf({ cookie: true });
const csrfSkips = ["/register", "/verify-otp", "/staff-login","/staff-verify-otp","/Student-verify-otp","/register","/rector-verify-otp","/rector-login"];
app.use((req, res, next) => {
  if (csrfSkips.includes(req.path)) return next();
  return csrfProtection(req, res, next);
});

// ✅ CSRF Token
app.get("/csrf-token", csrfProtection, (req, res) => {
  res.cookie("XSRF-TOKEN", req.csrfToken(), { httpOnly: false });
  res.json({ csrfToken: req.csrfToken() });
});

// ✅ Staff Registration API
app.post("/staffregister", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      staffId,
      staffType,
      deptName,
      tgYear,
      tgBatch,
      phone
    } = req.body;

    if (!name || !email || !password || !staffId || !staffType || !deptName || !phone) {
      return res.status(400).json({ message: "All required fields must be filled!" });
    }

    // ✅ TG-specific required fields
    if (staffType === "tg" && (!tgYear || !tgBatch)) {
      return res.status(400).json({ message: "TG year and batch are required for TG." });
    }

    // ✅ Duplicate check
    const existingUser = await TempUser.findOne({ $or: [{ email }, { staffId }] }) ||
                         await StaffRegistration.findOne({ $or: [{ email }, { staffId }] });

    if (existingUser) {
      return res.status(400).json({ message: "Email or Staff ID already exists!" });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // ✅ Save to TempUser
    await TempUser.create({
      name,
      email,
      password: hashedPassword,
      staffId,
      staffType,
      deptName,
      tgYear: staffType === "tg" ? tgYear : undefined,
      tgBatch: staffType === "tg" ? tgBatch : undefined,
      phone,
    });

    // ✅ Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.ADMIN_EMAIL,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    await transporter.sendMail({
      from: process.env.ADMIN_EMAIL,
      to: email,
      subject: "OTP Verification",
      text: `Your OTP is: ${otp}. It will expire in 5 minutes.`,
    });

    await OtpVerification.create({ email, otp });

    res.status(200).json({
      success: true,
      message: "OTP sent to your email",
      email,
    });
  } catch (error) {
    console.error("❌ Registration Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// POST /rectorregister
app.post("/rectorregister", async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;

    // ✅ Basic field validation
    if (!name || !email || !password || !phone) {
      return res
        .status(400)
        .json({ message: "❌ All fields must be filled!" });
    }

    // ✅ Email/Phone format checks
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[0-9]{10}$/;

    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "❌ Invalid email format!" });
    }

    if (!phoneRegex.test(phone)) {
      return res.status(400).json({ message: "❌ Phone number must be 10 digits!" });
    }

    // ✅ Check if rector already exists
    const existingRector = await TempRectorDetails.findOne({ email });

    if (existingRector) {
      return res.status(400).json({ message: "❌ Email already registered!" });
    }

    // ✅ Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // ✅ Save rector data to TempRectorDetails
    await TempRectorDetails.create({
      name,
      email,
      password: hashedPassword,
      phone,
    });

    // ✅ Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // ✅ Send email using Nodemailer
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.ADMIN_EMAIL,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    await transporter.sendMail({
      from: process.env.ADMIN_EMAIL,
      to: email,
      subject: "OTP Verification",
      text: `Your OTP is: ${otp}. It will expire in 5 minutes.`,
    });

    // ✅ Save OTP to DB
    await RectorOtpVerification.create({ email, otp });

    // ✅ Respond to frontend
    res.status(200).json({
      success: true,
      message: "✅ OTP sent to your email!",
      email,
    });
  } catch (error) {
    console.error("❌ Rector Registration Error:", error);
    res.status(500).json({ message: "❌ Internal Server Error" });
  }
});



// ✅ Student Registration API
app.post("/studentregister", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      year,
      branch,
      tgTeacher,
      phone,
      parentPhone,
      hostelName,
    } = req.body;

    // 1️⃣ Validate required fields
    if (
      !name ||
      !email ||
      !password ||
      !year ||
      !branch ||
      !tgTeacher ||
      !phone ||
      !parentPhone ||
      !hostelName
    ) {
      return res.status(400).json({ message: "All required fields must be filled!" });
    }

    // 2️⃣ Email/Phone format checks
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^[0-9]{10}$/;

    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: "❌ Invalid email format!" });
    }
    if (!phoneRegex.test(phone) || !phoneRegex.test(parentPhone)) {
      return res.status(400).json({ message: "❌ Phone numbers must be 10 digits!" });
    }

    // 3️⃣ Duplicate check (both in temp & final collections)
    const existingStudent =
      (await TempStudentDetails.findOne({ email })) ||
      (await StudentDetails.findOne({ email }));

    if (existingStudent) {
      return res.status(400).json({ message: "❌ Email already registered!" });
    }

    // 4️⃣ Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // 5️⃣ Save to TempStudentDetails
    await TempStudentDetails.create({
      name,
      email,
      password: hashedPassword,
      year,
      branch,
      tgTeacher,
      phone,
      parentPhone,
      hostelName,
    });

    // 6️⃣ Generate OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();

    // 7️⃣ Send email using Nodemailer
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.ADMIN_EMAIL,
        pass: process.env.EMAIL_PASSWORD,
      },
    });

    await transporter.sendMail({
      from: process.env.ADMIN_EMAIL,
      to: email,
      subject: "OTP Verification",
      text: `Hello ${name},\n\nYour OTP is: ${otp}.\nIt will expire in 5 minutes.\n\nThank you!`,
    });

    // 8️⃣ Save OTP to DB
    await StudentOtpVerification.create({ email, otp });

    // 9️⃣ Respond to frontend
    res.status(200).json({
      success: true,
      message: "✅ OTP sent to your email",
      email,
    });

  } catch (error) {
    console.error("❌ Student Registration Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});



app.post("/staff-verify-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: "❌ Email and OTP are required." });
    }

    // ✅ Get latest OTP entry
    const latestOtpEntry = await OtpVerification.findOne({ email }).sort({ createdAt: -1 });

    if (!latestOtpEntry) {
      return res.status(404).json({ message: "⚠️ No OTP found. Please request a new one." });
    }

    if (latestOtpEntry.otp !== otp) {
      return res.status(400).json({ message: "❌ Incorrect OTP." });
    }

    // ✅ Find temp user
    const tempUser = await TempUser.findOne({ email });
    if (!tempUser) {
      return res.status(404).json({ message: "❌ Email not found in temporary records. Please register again." });
    }

    // ✅ Move to StaffRegistration
    await StaffRegistration.create({
      name: tempUser.name,
      email: tempUser.email,
      password: tempUser.password,
      staffId: tempUser.staffId,
      staffType: tempUser.staffType,
      deptName: tempUser.deptName,
      tgYear: tempUser.tgYear,
      tgBatch: tempUser.tgBatch,
      phone: tempUser.phone,
    });

    // ✅ Cleanup temp data
    await TempUser.deleteOne({ email });
    await OtpVerification.deleteMany({ email }); // Remove all OTPs for the user

    return res.status(200).json({ message: "✅ OTP verified and staff registered successfully!" });

  } catch (error) {
    console.error("❌ OTP Verification Error:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
});

// ✅ Student OTP Verification API
app.post("/student-verify-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;

    // 1️⃣ Validate required fields
    if (!email || !otp) {
      return res.status(400).json({ message: "❌ Email and OTP are required!" });
    }

    // 2️⃣ Find OTP record
    const otpRecord = await StudentOtpVerification.findOne({ email, otp });
    if (!otpRecord) {
      return res.status(400).json({ message: "❌ Invalid OTP!" });
    }

    // 3️⃣ OTP Expiration check (5 mins)
    const currentTime = new Date();
    const otpCreatedTime = otpRecord.createdAt;
    const diffMinutes = (currentTime - otpCreatedTime) / (1000 * 60);

    if (diffMinutes > 5) {
      await StudentOtpVerification.deleteOne({ email }); // cleanup
      return res.status(400).json({ message: "❌ OTP expired! Please register again." });
    }

    // 4️⃣ Move student from TempStudentDetails to StudentDetails
    const tempStudent = await TempStudentDetails.findOne({ email });
    if (!tempStudent) {
      return res.status(400).json({ message: "❌ Temporary student record not found!" });
    }

    await StudentDetails.create({
      name: tempStudent.name,
      email: tempStudent.email,
      password: tempStudent.password, // already hashed in register route
      year: tempStudent.year,
      branch: tempStudent.branch,
      tgTeacher: tempStudent.tgTeacher,
      phone: tempStudent.phone,
      parentPhone: tempStudent.parentPhone,
      hostelName: tempStudent.hostelName,
    });

    // 5️⃣ Cleanup temp and OTP collections
    await TempStudentDetails.deleteOne({ email });
    await StudentOtpVerification.deleteOne({ email });

    // 6️⃣ Response
    res.status(200).json({
      success: true,
      message: "✅ OTP verified successfully! Student registered permanently.",
    });

  } catch (error) {
    console.error("❌ Student OTP Verification Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

app.post("/rector-verify-otp", async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: "⚠️ Email and OTP are required." });
    }

    // Get latest OTP for this email
    const otpRecords = await RectorOtpVerification.find({ email }).sort({ createdAt: -1 }).limit(1);
    if (!otpRecords.length) {
      return res.status(400).json({ message: "❌ No OTP found for this email. Please request again." });
    }

    const otpRecord = otpRecords[0];

    // Check expiry (5 minutes)
    const expiryTime = 5 * 60 * 1000;
    if (new Date() - otpRecord.createdAt > expiryTime) {
      await RectorOtpVerification.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({ message: "⚠️ OTP expired. Please request a new one." });
    }

    // Compare OTP
    if (otpRecord.otp.toString() !== otp.toString()) {
      return res.status(400).json({ message: "❌ Invalid OTP. Please try again." });
    }

    // Move rector from temp → permanent collection
    const tempRector = await TempRectorDetails.findOne({ email });
    if (!tempRector) {
      return res.status(400).json({ message: "❌ Rector details not found in temporary storage." });
    }

    const rector = new RectorDetails({
      name: tempRector.name,
      email: tempRector.email,
      password: tempRector.password,
      phone: tempRector.phone,
      createdAt: tempRector.createdAt,
    });

    await rector.save();

    // Clean up temp and OTP records
    await TempRectorDetails.deleteOne({ email });
    await RectorOtpVerification.deleteOne({ _id: otpRecord._id });

    return res.status(200).json({ message: "✅ OTP verified successfully! Rector registered." });

  } catch (error) {
    console.error("❌ OTP Verification Error:", error);
    res.status(500).json({ message: "❌ Internal Server Error" });
  }
});


// Rector Login API
app.post("/rector-login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "⚠️ Email and password are required." });
    }

    // Find rector in permanent collection
    const rector = await RectorDetails.findOne({ email });
    if (!rector) {
      return res.status(404).json({ message: "❌ Rector not found." });
    }

    // Compare password
    const isMatch = await bcrypt.compare(password, rector.password);
    if (!isMatch) {
      return res.status(401).json({ message: "❌ Incorrect password." });
    }

    // Optional: Set session or JWT here
    req.session.rectorId = rector._id;

    return res.status(200).json({ message: "✅ Login successful!" });

  } catch (error) {
    console.error("❌ Rector Login Error:", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
});



app.post("/staff-login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  try {
    const user = await StaffRegistration.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials (user not found)." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials (wrong password)." });
    }

    req.session.user = {
      id: user._id,
      email: user.email,
      name: user.name,
      userType: "staff",
    };

    res.status(200).json({
      message: "Login successful",
      email: user.email,
      name: user.name,
    });
  } catch (error) {
    console.error("Staff Login Error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});


// POST /student-login
// ✅ Student Login API
app.post("/student-login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // 1️⃣ Validate input
    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required!" });
    }

    // 2️⃣ Find student in permanent collection
    const student = await StudentDetails.findOne({ email });
    if (!student) {
      return res.status(401).json({ message: "❌ Invalid email or password!" });
    }

    // 3️⃣ Compare hashed password
    const isMatch = await bcrypt.compare(password, student.password);
    if (!isMatch) {
      return res.status(401).json({ message: "❌ Invalid email or password!" });
    }

    // 4️⃣ Success
    res.status(200).json({
      email: student.email,
      name: student.name,
      year: student.year,
      branch: student.branch,
    });

  } catch (error) {
    console.error("❌ Student Login Error:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});


// ✅ Logout
app.post("/logout", (req, res) => {
  req.session.destroy(err => {
    if (err) return res.status(500).json({ message: "Logout failed" });
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out successfully" });
  });
});

// ✅ Get Logged-in User
app.get("/me", (req, res) => {
  if (req.session.user) {
    return res.status(200).json({ user: req.session.user });
  }
  res.status(401).json({ message: "Not logged in" });
});

// ✅ Rector Logout
app.post("/rector-logout", (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error("Logout Error:", err);
      return res.status(500).json({ message: "⚠️ Failed to log out." });
    }

    // Clear session cookie
    res.clearCookie("connect.sid", { path: "/" });
    return res.status(200).json({ message: "✅ Logged out successfully." });
  });
});


// ✅ Start Server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
