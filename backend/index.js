import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import ExcelJS from "exceljs";
import nodemailer from "nodemailer";

const app = express();
const port = Number(process.env.PORT || 4000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(__dirname, "..", "uploads");
const roles = ["superadmin", "admin", "staff"];
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png"]);
fs.mkdirSync(uploadDir, { recursive: true });

app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));
app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({ status: connected ? "ok" : "database_disconnected" });
});

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: roles, required: true },
  active: { type: Boolean, default: true },
  mustChangePassword: { type: Boolean, default: false },
}, { timestamps: true });
const customerSchema = new mongoose.Schema({
  customerCode: { type: String, unique: true, required: true },
  name: { type: String, required: true, trim: true },
  mobile: { type: String, default: "", trim: true },
  assignedStaff: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  filesExportedAt: { type: Date, default: undefined },
  visits: [{ reason: { type: String, required: true }, visitedAt: { type: Date, default: Date.now }, staff: { type: mongoose.Schema.Types.ObjectId, ref: "User" } }],
}, { timestamps: true });
const sopSchema = new mongoose.Schema({
  taskName: { type: String, required: true, trim: true },
  description: { type: String, default: "" },
  requiredDocuments: [{ type: String, trim: true }],
  applicationFee: { type: Number, min: 0, default: 0 },
  links: [{
    label: { type: String, trim: true } ,
    url: { type: String, trim: true } ,
  }],
  active: { type: Boolean, default: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });
const enquirySchema = new mongoose.Schema({
  customer: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    default: null
  },
  name: {
    type: String,
    trim: true,
    default: ""
  },
  mobile: {
    type: String,
    trim: true,
    default: ""
  },
  reason: {
    type: String,
    trim: true,
    default: ""
  },
  taskName: {
    type: String,
    trim: true,
    default: ""
  },
  sop: { type: mongoose.Schema.Types.ObjectId, ref: "Sop", default: null },
  taskCreated: { type: Boolean, default: false },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User"
  }
}, { timestamps: true });

const Enquiry = mongoose.model("Enquiry", enquirySchema);
const taskSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  sop: { type: mongoose.Schema.Types.ObjectId, ref: "Sop", default: null },
  staff: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  taskName: { type: String, required: true },
  details: { type: String, default: "" },
  status: { type: String, enum: ["open", "in_progress", "waiting_documents", "completed"], default: "open" },
  requiredDocuments: [{ type: String }],
  documentsReceived: [{ type: String }],
  pendingDocuments: [{ type: String }],
  paymentMethod: { type: String, default: "" },
  amount: { type: Number, min: 0, default: 0 },
}, { timestamps: true });
const applicationCredentialSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  applicationType: { type: String, default: "" },
  applicationNumber: { type: String, default: "" },
  userId: { type: String, default: "" },
  password: { type: String, default: "" },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
const documentSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
  task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },
  originalName: { type: String, required: true },
  storedName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
const visitSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  loginAt: { type: Date, default: Date.now },
});
const auditSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  action: { type: String, required: true },
  targetType: { type: String, required: true },
  targetId: { type: String, default: "" },
  details: { type: String, default: "" },
}, { timestamps: true });

const User = mongoose.model("User", userSchema);
const Customer = mongoose.model("Customer", customerSchema);
const Sop = mongoose.model("Sop", sopSchema);

function cleanSopLinks(links) {
  if (!Array.isArray(links)) return [];

  return links.map((item) => {
    const label = String(item.label || "").trim();
    const url = String(item.url || "").trim();

    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) return null;
      if (!label || !url) return null;

      return { label, url };
    } catch {
      return null;
    }
  }).filter(Boolean);
}
// const name = (req.body.name || "").trim();
// const mobile = (req.body.mobile || "").trim();
// const reason = (req.body.reason || "").trim();

// let customer = null;

// if (name && mobile) {
//   customer = await Customer.findOne({
//     name: {
//       $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
//       $options: "i"
//     },
//     mobile
//   });
// }

// const enquiry = await Enquiry.create({
//   customer: customer?._id || null,
//   name,
//   mobile,
//   reason,
//   createdBy: req.user._id
// });
// const enquiries = await Enquiry.find()
//   .sort({ createdAt: -1 })
//   .populate("customer", "customerCode name mobile")
//   .populate("createdBy", "name");

// res.json({ enquiries });

const Task = mongoose.model("Task", taskSchema);
const CustomerDocument = mongoose.model("CustomerDocument", documentSchema);
const ApplicationCredential = mongoose.model("ApplicationCredential", applicationCredentialSchema);
const Visit = mongoose.model("Visit", visitSchema);
const AuditLog = mongoose.model("AuditLog", auditSchema);





async function generateCustomerCode (name, mobile = "", visitDate = new Date()) {
  const firstName = String(name || "")
    .trim()
    .split(/\s+/)[0]
    .toUpperCase();

  const namePart = firstName.length > 3
    ? firstName.slice(0, 4)
    : firstName;

  const date = new Date(visitDate);
  const year = date.getFullYear();
  const monthLetter = "ABCDEFGHIJKL"[date.getMonth()];

  const mobileDigits = String(mobile || "").replace(/\D/g, "");
  const mobilePart = mobileDigits.slice(-4);

  const token = `${namePart}${mobilePart}`;
  const baseCode = token ? `CRM-${year}${monthLetter}-${token}` : `CRM-${year}${monthLetter}`;

  // With no name and no mobile, always number the ID: CRM-2026L-001, -002 ...
  if (token && !(await Customer.exists({ customerCode: baseCode }))) {
    return baseCode;
  }

  let sequence = 1;

  while (true) {
    const suffix = String(sequence).padStart(3, "0");
    const candidate = `${baseCode}-${suffix}`;

    if (!(await Customer.exists({ customerCode: candidate }))) {
      return candidate;
    }

    sequence++;
  }
}





function auth(allowedRoles = roles) {
  return async (req, res, next) => {
    try {
      const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
      if (!token) return res.status(401).json({ error: "Sign in to continue." });
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.sub).select("-passwordHash");
      if (!user || !user.active) return res.status(401).json({ error: "Account is inactive." });
      if (!allowedRoles.includes(user.role)) return res.status(403).json({ error: "You do not have permission for this action." });
      if (user.mustChangePassword && !["/api/auth/me", "/api/auth/password"].includes(req.originalUrl.split("?")[0])) return res.status(403).json({ error: "Change your temporary password before using the CRM." });
      req.user = user;
      next();
    } catch (error) {
      if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") return res.status(401).json({ error: "Your session is invalid or expired. Sign in again." });
      next(error);
    }
  };
}
const adminRoles = ["superadmin", "admin"];
async function logActivity(actor, action, targetType, targetId = "", details = "") {
  await AuditLog.create({ actor: actor?._id || null, action, targetType, targetId: String(targetId), details });
}
function canAccessCustomer(_user, _customer) { return true; }
function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, active: user.active, mustChangePassword: user.mustChangePassword };
}
function failIfDbDown(req, res, next) {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: "Database is not connected. Check MONGODB_URI and restart the server." });
  next();
}
app.use("/api", failIfDbDown);

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await User.findOne({ email });
    if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: "Email or password is incorrect." });
    const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { expiresIn: "12h" });
    await Visit.create({ user: user._id });
    await logActivity(user, "login", "user", user.id);
    res.json({ token, user: safeUser(user) });
  } catch (error) { next(error); }
});
app.get("/api/auth/me", auth(), (req, res) => res.json({ user: safeUser(req.user) }));
app.patch("/api/auth/password", auth(), async (req, res, next) => {
  try {
    const password = String(req.body.password || "");
    // if (password.length < 12) return res.status(400).json({ error: "Use a password with at least 12 characters." });
    const minLength = req.user.role === "superadmin" ? 12 : 6;
    if (password.length < minLength) return res.status(400).json({ error: `Use a password with at least ${minLength} characters.` });
    req.user.passwordHash = await bcrypt.hash(password, 12);
    req.user.mustChangePassword = false;
    await req.user.save();
    await logActivity(req.user, "changed_password", "user", req.user.id);
    res.json({ user: safeUser(req.user) });
  } catch (error) { next(error); }
});


async function visitFilterFor(user) {
  if (user.role === "staff") return { user: user._id };
  if (user.role === "admin") return { user: { $in: await User.find({ role: { $in: ["admin", "staff"] } }).distinct("_id") } };
  return {};
}
app.get("/api/dashboard", auth(), async (req, res, next) => {
  try {
    const customerFilter = {};
    const customers = await Customer.countDocuments(customerFilter);
    const customerIds = (await Customer.find(customerFilter).distinct("_id"));
    const taskFilter = req.user.role === "staff" ? { staff: req.user._id } : {};
    const tasks = await Task.countDocuments(taskFilter);
    const openTasks = await Task.countDocuments({ ...taskFilter, status: { $ne: "completed" } });
    const documents = await CustomerDocument.countDocuments({ customer: { $in: customerIds } });
    const recent = await Visit.find(await visitFilterFor(req.user)).sort({ loginAt: -1 }).limit(8).populate("user", "name");
    res.json({ customers, tasks, openTasks, documents, recentVisits: recent });
  } catch (error) { next(error); }
});


app.get("/api/enquiries", auth(), async (req, res, next) => {
  try {
    const enquiries = await Enquiry.find()
      .sort({ createdAt: -1 })
      .populate("customer", "customerCode name mobile")
      .populate("createdBy", "name");

    res.json({ enquiries });
  } catch (error) {
    next(error);
  }
});

app.post("/api/enquiries", auth(), async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const mobile = String(req.body.mobile || "").trim();
    let reason = String(req.body.reason || "").trim();
    if (!name) return res.status(400).json({ error: "Customer name is required." });

    // Task (only sent when "Add to Tasks to do" = Yes) and its optional SOP
    const wantsTask = req.body.createTask === true;
    const sop = wantsTask && req.body.sop ? await Sop.findOne({ _id: req.body.sop, active: true }) : null;
    if (wantsTask && req.body.sop && !sop) return res.status(400).json({ error: "Selected SOP was not found or is inactive." });
    let taskName = wantsTask ? (String(req.body.taskName || "").trim() || sop?.taskName || "") : "";

    // Reason and task fill in for each other when only one of them is provided
    if (!reason && taskName) reason = taskName;
    if (!taskName && reason) taskName = reason;

    let customer = null;
    if (req.body.customerId) {
      customer = await Customer.findById(req.body.customerId);
      if (!customer) return res.status(400).json({ error: "The selected customer no longer exists. Refresh and select again." });
      if (customer.name.trim().toLowerCase() !== name.toLowerCase()) return res.status(400).json({ error: "The selected customer name does not match the entered name." });
      if (mobile && customer.mobile && customer.mobile.replace(/\D/g, "") !== mobile.replace(/\D/g, "")) return res.status(400).json({ error: "The selected customer has a different mobile number." });
      if (mobile && !customer.mobile) { customer.mobile = mobile; await customer.save(); }
    }
    if (!customer) {
      const digits = mobile.replace(/\D/g, "");
      const sameName = await Customer.find({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }).limit(20);
      const exact = sameName.filter(item => item.mobile.replace(/\D/g, "") === digits);
      if (exact.length === 1) customer = exact[0];
      else if (!digits && sameName.length === 1) customer = sameName[0];
    }
    if (customer) {
      if (!canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
      customer.visits.push({ reason: reason || "Customer enquiry", staff: req.user._id, visitedAt: new Date() });
      await customer.save();
    } else {
      customer = await Customer.create({
        customerCode: await generateCustomerCode(name, mobile), name, mobile,
        assignedStaff: req.user.role === "staff" ? req.user._id : null,
        createdBy: req.user._id,
        visits: [{ reason: reason || "Customer enquiry", staff: req.user._id }]
      });
    }

    const enquiry = await Enquiry.create({ customer: customer._id, name: customer.name || name, mobile: mobile || customer.mobile || "", reason, taskName, sop: sop?._id || null, taskCreated: Boolean(wantsTask && taskName), createdBy: req.user._id });
    if (wantsTask && taskName) {
      const docs = sop?.requiredDocuments || [];
      await Task.create({ customer: customer._id, sop: sop?._id || null, staff: customer.assignedStaff || req.user._id, taskName, details: "", status: "open", requiredDocuments: docs, documentsReceived: [], pendingDocuments: [...docs] });
    }
    await logActivity(req.user, "created", "enquiry", enquiry.id, customer.customerCode);
    res.status(201).json({ enquiry: await enquiry.populate("customer", "customerCode name mobile") });
  } catch (error) { next(error); }
});


app.post("/api/enquiries/:id/create-task", auth(), async (req, res, next) => {
  try {
    const enquiry = await Enquiry.findById(req.params.id).populate("customer", "name customerCode assignedStaff createdBy");
    if (!enquiry) return res.status(404).json({ error: "Enquiry not found." });
    if (enquiry.taskCreated) return res.status(409).json({ error: "This enquiry has already been added to Tasks to do." });
    const customer = enquiry.customer;
    if (!customer) return res.status(400).json({ error: "This enquiry has no linked customer record." });
    if (!canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "You cannot create a task for this customer." });
    const sop = enquiry.sop ? await Sop.findOne({ _id: enquiry.sop, active: true }) : null;
    const taskName = String(enquiry.taskName || enquiry.reason || sop?.taskName || "Customer enquiry").trim();
    const docs = sop?.requiredDocuments || [];
    const task = await Task.create({ customer: customer._id, sop: sop?._id || null, staff: customer.assignedStaff || req.user._id, taskName, details: enquiry.reason || "", status: "open", requiredDocuments: docs, documentsReceived: [], pendingDocuments: [...docs] });
    enquiry.taskName = taskName;
    enquiry.taskCreated = true;
    await enquiry.save();
    await logActivity(req.user, "created", "task_from_enquiry", task.id, customer.customerCode);
    res.status(201).json({ ok: true, taskId: task.id, enquiry });
  } catch (error) { next(error); }
});


app.get("/api/customers", auth(), async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.search) {
      const term = String(req.query.search).trim();
      const searchFilter = [{ name: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }, { customerCode: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }, { mobile: new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") }];
      if (filter.$or) filter.$and = [{ $or: filter.$or }, { $or: searchFilter }];
      else filter.$or = searchFilter;
    }
    const customers = await Customer.find(filter).sort({ updatedAt: -1 }).populate("assignedStaff", "name").populate("createdBy", "name").populate("visits.staff", "name");
    res.json({ customers });
  } catch (error) { next(error); }
});
app.post("/api/customers", auth(), async (req, res, next) => {
  try {
    const { name, reason } = req.body;
    if (!String(name || "").trim() || !String(reason || "").trim()) return res.status(400).json({ error: "Customer name and visit reason are required." });
    const staffId = req.user.role === "staff" ? req.user._id : req.body.assignedStaff || null;
    const staff = staffId ? await User.findOne({ _id: staffId, active: true, role: "staff" }) : null;
    if (staffId && !staff) return res.status(400).json({ error: "Select an active staff account." });
//     const firstName = String(req.body.name || "").trim().split(/\s+/)[0].toUpperCase();

//     const namePart = firstName.slice(0, 4);

//     const mobile = String(req.body.mobile || "").trim();
//     const mobileDigits = mobile.replace(/\D/g, "");

//     const year = new Date().getFullYear();
//     const prefix = `CRM-${year}-${namePart}`;

//     let customerCode;

//     if (mobileDigits.length >= 4) {
//       const mobilePart = mobileDigits.slice(-4);
//       customerCode = `${prefix}${mobilePart}`;
//     }

// // If mobile is missing or has fewer than 4 digits,
// // generate a sequential number.
//    if (!customerCode || await Customer.exists({ customerCode })) {
//      let sequence = 1;

//   while (true) {
//     const numberPart = String(sequence).padStart(4, "0");
//     const candidate = `${prefix}${numberPart}`;

//     const exists = await Customer.exists({
//       customerCode: candidate
//     });

//     if (!exists) {
//       customerCode = candidate;
//       break;
//     }

//     sequence++;
//   }
// }
// const customerCode = await generateCustomerCode(
//   name,
//   req.body.mobile
// );

// if (!customerCode || await Customer.exists({ customerCode })) {
//   let sequence = 1;

//   while (true) {
//     const numberPart = String(sequence).padStart(4, "0");
//     const candidate = `${prefix}${numberPart}`;

//     const exists = await Customer.exists({
//       customerCode: candidate
//     });

//     if (!exists) {
//       customerCode = candidate;
//       break;
//     }

//     sequence++;
//   }
// }
const cleanName = String(name).trim();
    const cleanMobile = String(req.body.mobile || "").trim();
    const sameNameCustomers = await Customer.find({ name: { $regex: `^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
    let customer = req.body.customerId ? await Customer.findById(req.body.customerId) : null;
    if (req.body.customerId && !customer) return res.status(400).json({ error: "The selected customer no longer exists. Refresh and select again." });
    if (customer && customer.name.trim().toLowerCase() !== cleanName.toLowerCase()) return res.status(400).json({ error: "The selected customer name does not match the entered name." });
    if (customer && cleanMobile && customer.mobile && customer.mobile.replace(/\D/g, "") !== cleanMobile.replace(/\D/g, "")) return res.status(400).json({ error: "The selected customer has a different mobile number." });
    if (customer && cleanMobile && !customer.mobile) { customer.mobile = cleanMobile; await customer.save(); }
    if (!customer) {
      const exact = sameNameCustomers.filter(item => item.mobile.replace(/\D/g, "") === cleanMobile.replace(/\D/g, ""));
      if (exact.length === 1) customer = exact[0];
      else if (!cleanMobile && sameNameCustomers.length === 1) customer = sameNameCustomers[0];
    }
    if (customer) {
      if (!canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
      customer.visits.push({ reason: String(reason).trim(), staff: req.user._id, visitedAt: new Date() });
      await customer.save();
    } else {
      const customerCode = await generateCustomerCode(cleanName, cleanMobile);
      customer = await Customer.create({ customerCode, name: cleanName, mobile: cleanMobile, assignedStaff: staff?._id || null, createdBy: req.user._id, visits: [{ reason: String(reason).trim(), staff: req.user._id }] });
      await logActivity(req.user, "created", "customer", customer.id, customerCode);
    }
    if (req.body.createTask === true) {
      const sop = req.body.sop ? await Sop.findOne({ _id: req.body.sop, active: true }) : null;
      if (req.body.sop && !sop) return res.status(400).json({ error: "Selected SOP was not found or is inactive." });
      const taskName = String(req.body.taskName || "").trim() || sop?.taskName || "";
      if (taskName) {
        const docs = sop?.requiredDocuments || [];
        await Task.create({ customer: customer._id, sop: sop?._id || null, staff: customer.assignedStaff || req.user._id, taskName, details: "", status: "open", requiredDocuments: docs, documentsReceived: [], pendingDocuments: [...docs] });
      }
    }
    res.status(201).json({ customer: await customer.populate("assignedStaff", "name") });
  } catch (error) { next(error); }
});
app.post("/api/customers/:id/visits", auth(), async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: "Customer not found." });
    if (!canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
    if (!String(req.body.reason || "").trim()) return res.status(400).json({ error: "Visit reason is required." });
    customer.visits.push({ reason: String(req.body.reason).trim(), staff: req.user._id, visitedAt: new Date() });
    await customer.save();
    await logActivity(req.user, "recorded_visit", "customer", customer.id);
    res.json({ customer: await customer.populate("visits.staff", "name") });
  } catch (error) { next(error); }
});
app.patch("/api/customers/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const updates = {};
    for (const key of ["name", "mobile"]) if (req.body[key] !== undefined) updates[key] = String(req.body[key]).trim();
    if (req.body.assignedStaff) {
      const staff = await User.findOne({ _id: req.body.assignedStaff, role: "staff", active: true });
      if (!staff) return res.status(400).json({ error: "Select an active staff account." });
      updates.assignedStaff = staff._id;
    }
    const customer = await Customer.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true }).populate("assignedStaff", "name");
    if (!customer) return res.status(404).json({ error: "Customer not found." });
    await logActivity(req.user, "updated", "customer", customer.id);
    res.json({ customer });
  } catch (error) { next(error); }
});

app.get("/api/tasks", auth(), async (req, res, next) => {
  try {
    const filter = req.user.role === "staff" ? { staff: req.user._id } : {};
    const tasks = await Task.find(filter).sort({ updatedAt: -1 }).populate("customer", "name customerCode mobile").populate("staff", "name").populate("sop", "taskName");
    res.json({ tasks });
  } catch (error) { next(error); }
});
app.post("/api/tasks", auth(), async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.body.customer);
    if (!customer) return res.status(400).json({ error: "Select an existing customer." });
    if (!canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
    const sop = req.body.sop ? await Sop.findOne({ _id: req.body.sop, active: true }) : null;
    if (req.body.sop && !sop) return res.status(400).json({ error: "Selected SOP was not found or is inactive." });
    const requiredDocuments = sop?.requiredDocuments || [];
    const task = await Task.create({
      customer: customer._id, sop: sop?._id || null, staff: req.user._id,
      taskName: String(req.body.taskName || sop?.taskName || "Task").trim(),
      details: String(req.body.details || "").trim(),
      status: "open", requiredDocuments, documentsReceived: [], pendingDocuments: [...requiredDocuments],
      paymentMethod: String(req.body.paymentMethod || ""), amount: Number(req.body.amount || 0),
    });
    
    await logActivity(req.user, "created", "task", task.id);
    res.status(201).json({ task: await task.populate([{ path: "customer", select: "name customerCode" }, { path: "staff", select: "name" }, { path: "sop", select: "taskName" }]) });
  } catch (error) { next(error); }
});
app.patch("/api/tasks/:id", auth(), async (req, res, next) => {
  try {
    const task = await Task.findById(req.params.id).populate("customer", "assignedStaff createdBy");
    if (!task) return res.status(404).json({ error: "Task not found." });
    if (req.user.role === "staff" && (String(task.staff._id || task.staff) !== String(req.user._id) || !canAccessCustomer(req.user, task.customer))) return res.status(403).json({ error: "You can only update your own customer tasks." });
    if (req.body.status && ["open", "in_progress", "waiting_documents", "completed"].includes(req.body.status)) task.status = req.body.status;
    if (req.body.sop !== undefined) {
      const sop = req.body.sop ? await Sop.findOne({ _id: req.body.sop, active: true }) : null;
      if (req.body.sop && !sop) return res.status(400).json({ error: "Selected SOP was not found or is inactive." });
      task.sop = sop?._id || null;
      task.requiredDocuments = sop?.requiredDocuments || [];
      task.documentsReceived = (task.documentsReceived || []).filter(name => task.requiredDocuments.includes(name));
      task.pendingDocuments = task.requiredDocuments.filter(name => !task.documentsReceived.includes(name));
      if (task.pendingDocuments.length && task.status === "completed") task.status = "waiting_documents";
    }
    if (req.body.details !== undefined) task.details = String(req.body.details);
    if (req.body.paymentMethod !== undefined) task.paymentMethod = String(req.body.paymentMethod);
    if (req.body.amount !== undefined) {
      const amount = Number(req.body.amount);
      if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Amount must be a non-negative number." });
      task.amount = amount;
    }
    if (req.body.documentsReceived !== undefined) {
      if (!Array.isArray(req.body.documentsReceived) || req.body.documentsReceived.some((name) => !task.requiredDocuments.includes(name))) return res.status(400).json({ error: "Received documents must be selected from this task's SOP checklist." });
      task.documentsReceived = [...new Set(req.body.documentsReceived)];
      task.pendingDocuments = task.requiredDocuments.filter((name) => !task.documentsReceived.includes(name));
      if (task.pendingDocuments.length && task.status === "completed") task.status = "waiting_documents";
    }
    await task.save();
    await logActivity(req.user, "updated", "task", task.id);
    res.json({ task: await task.populate("sop", "taskName requiredDocuments") });
  } catch (error) { next(error); }
});

app.get("/api/sops", auth(), async (req, res, next) => {
  try { res.json({ sops: await Sop.find({ active: true }).sort({ taskName: 1 }) }); }
  catch (error) { next(error); }
});
app.post("/api/sops", auth(adminRoles), async (req, res, next) => {
  try {
    const taskName = String(req.body.taskName || "").trim();
    if (!taskName) return res.status(400).json({ error: "SOP task name is required." });
    const sop = await Sop.create({ taskName, description: String(req.body.description || "").trim(), requiredDocuments: Array.isArray(req.body.requiredDocuments) ? req.body.requiredDocuments.map(String).map((x) => x.trim()).filter(Boolean) : [], applicationFee: Math.max(0, Number(req.body.applicationFee || 0)), links: cleanSopLinks(req.body.links), createdBy: req.user._id });
    await logActivity(req.user, "created", "sop", sop.id);
    res.status(201).json({ sop });
  } catch (error) { next(error); }
});
app.patch("/api/sops/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const updates = {};
    if (req.body.taskName !== undefined) updates.taskName = String(req.body.taskName).trim();
    if (req.body.description !== undefined) updates.description = String(req.body.description);
    if (req.body.active !== undefined) updates.active = Boolean(req.body.active);
    if (req.body.requiredDocuments !== undefined && Array.isArray(req.body.requiredDocuments)) updates.requiredDocuments = req.body.requiredDocuments.map(String).map((x) => x.trim()).filter(Boolean);
    if (req.body.applicationFee !== undefined) updates.applicationFee = Math.max(0, Number(req.body.applicationFee || 0));
    // if (req.body.links !== undefined && Array.isArray(req.body.links)) { updates.links = req.body.links .map((item) => ({ label: String(item.label || "").trim(), url: String(item.url || "").trim(), })) .filter((item) => item.label && item.url); }
    if (req.body.links !== undefined && Array.isArray(req.body.links)) { updates.links = cleanSopLinks(req.body.links); }
    const sop = await Sop.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!sop) return res.status(404).json({ error: "SOP not found." });
    await logActivity(req.user, "updated", "sop", sop.id);
    res.json({ sop });
  } catch (error) { next(error); }
});

app.get("/api/users", auth(adminRoles), async (req, res, next) => {
  try {
    const filter = req.user.role === "admin" ? { role: "staff" } : { role: { $in: ["admin", "staff"] } };
    const users = await User.find(filter).select("-passwordHash").sort({ name: 1 });
    const visits = await Visit.aggregate([{ $sort: { loginAt: -1 } }, { $group: { _id: "$user", loginAt: { $first: "$loginAt" } } }]);
    const lastLogin = new Map(visits.map((visit) => [String(visit._id), visit.loginAt]));
    res.json({ users: users.map((user) => ({ ...safeUser(user), lastLogin: lastLogin.get(String(user._id)) || null })) });
  } catch (error) { next(error); }
});
app.post("/api/users", auth(adminRoles), async (req, res, next) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const role = req.user.role === "superadmin" && req.body.role === "admin" ? "admin" : "staff";
    const password = String(req.body.password || "");
    //if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Enter a name and a valid email address." });
    if (!name || email.length < 3 || /\s/.test(email)) return res.status(400).json({ error: "Enter a name and a username of at least 3 characters with no spaces." });
    //if (password.length < 12) return res.status(400).json({ error: "Temporary password must contain at least 12 characters." });
    if (password.length < 6) return res.status(400).json({ error: "Temporary password must contain at least 6 characters." });
    const user = await User.create({ name, email, role, passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true });
    await logActivity(req.user, "created", "user", user.id, role);
    res.status(201).json({ user: safeUser(user) });
  } catch (error) { next(error); }
});
app.patch("/api/users/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "superadmin" || (req.user.role === "admin" && user.role !== "staff")) return res.status(404).json({ error: "Account not found." });
    if (req.body.active !== undefined) user.active = Boolean(req.body.active);
    if (req.body.name !== undefined) user.name = String(req.body.name).trim();
    await user.save();
    await logActivity(req.user, user.active ? "updated" : "deactivated", "user", user.id);
    res.json({ user: safeUser(user) });
  } catch (error) { next(error); }
});
app.get("/api/visits", auth(adminRoles), async (req, res, next) => {
  try { res.json({ visits: await Visit.find(await visitFilterFor(req.user)).sort({ loginAt: -1 }).limit(100).populate("user", "name email role") }); }
  catch (error) { next(error); }
});
app.get("/api/audit", auth(["superadmin"]), async (req, res, next) => {
  try { res.json({ logs: await AuditLog.find().sort({ createdAt: -1 }).limit(200).populate("actor", "name email role") }); }
  catch (error) { next(error); }
});
app.delete("/api/sops/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const sop = await Sop.findByIdAndDelete(req.params.id);
    if (!sop) return res.status(404).json({ error: "SOP not found." });
    await logActivity(req.user, "deleted", "sop", sop.id, sop.taskName);
    res.json({ ok: true });
  } catch (error) { next(error); }
});
app.delete("/api/customers/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) return res.status(404).json({ error: "Customer not found." });
    const files = await CustomerDocument.find({ customer: customer._id });
    for (const file of files) await fs.promises.unlink(path.join(uploadDir, file.storedName)).catch(() => {});
    await CustomerDocument.deleteMany({ customer: customer._id });
    await Task.deleteMany({ customer: customer._id });
    await customer.deleteOne();
    await logActivity(req.user, "deleted", "customer", customer.id, customer.customerCode);
    res.json({ ok: true });
  } catch (error) { next(error); }
});
app.delete("/api/users/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user || user.role === "superadmin" || (req.user.role === "admin" && user.role !== "staff")) return res.status(404).json({ error: "Account not found." });
    if (String(user._id) === String(req.user._id)) return res.status(400).json({ error: "You cannot delete your own account." });
    const customers = await Customer.countDocuments({ $or: [{ assignedStaff: user._id }, { createdBy: user._id }] });
    const tasks = await Task.countDocuments({ staff: user._id });
    if (customers || tasks) return res.status(409).json({ error: `This account is linked to ${customers} customer(s) and ${tasks} task(s). Reassign or delete those first, or use Deactivate to block sign-in.` });
    await Visit.deleteMany({ user: user._id });
    await user.deleteOne();
    await logActivity(req.user, "deleted", "user", user.id, user.role);
    res.json({ ok: true });
  } catch (error) { next(error); }
});
app.get("/api/reports/customers.xlsx", auth(adminRoles), async (req, res, next) => {
  try {
    const rows = await Customer.find().sort({ createdAt: -1 }).populate("assignedStaff", "name").lean();
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Customers");
    sheet.columns = [
      { header: "Customer ID", key: "customerCode", width: 20 },
      { header: "Name", key: "name", width: 24 },
      { header: "Mobile", key: "mobile", width: 18 },
      { header: "Reason for visit", key: "reason", width: 32 },
      { header: "Date of visit", key: "visitedAt", width: 24 },
      { header: "Assigned staff", key: "staff", width: 22 },
    ];
    sheet.addRows(rows.map((customer) => ({
      customerCode: customer.customerCode,
      name: customer.name,
      mobile: customer.mobile,
      reason: customer.visits.at(-1)?.reason || "",
      visitedAt: customer.visits.at(-1)?.visitedAt || customer.createdAt,
      staff: customer.assignedStaff?.name || "",
    })));
    res.setHeader("Content-Disposition", 'attachment; filename="office-crm-customers.xlsx"');
    res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet").send(Buffer.from(await workbook.xlsx.writeBuffer()));
  } catch (error) { next(error); }
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 30 },
  fileFilter: (_req, file, cb) => cb(null, allowedTypes.has(file.mimetype)),
});
const qrDir = path.resolve(__dirname, "..", "uploads", "share-images");
fs.mkdirSync(qrDir, { recursive: true });
// const qrUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) });
app.get("/share/:kind", (req, res) => {
  const kind = req.params.kind === "whatsapp" ? "Whatsapp" : req.params.kind === "gpay" ? "Gpay" : null;
  if (!kind) return res.status(404).end();
  const file = path.join(qrDir, `${kind}.png`);
  if (!fs.existsSync(file)) return res.status(404).end();
  // const mime = fs.existsSync(`${file}.mime`) ? fs.readFileSync(`${file}.mime`, "utf8") : "image/png";
  // res.type(mime).sendFile(file);
  res.type("image/png").sendFile(file);
});
app.get("/api/share-image/:kind", auth(), (req, res) => {
  const kind = req.params.kind === "whatsapp" ? "Whatsapp" : req.params.kind === "gpay" ? "Gpay" : null;
  if (!kind) return res.status(404).end();
  const file = path.join(qrDir, `${kind}.png`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: `${kind} image has not been uploaded yet.` });
  // const mime = fs.existsSync(`${file}.mime`) ? fs.readFileSync(`${file}.mime`, "utf8") : "image/png";
  // res.type(mime).sendFile(file);
  res.type("image/png").sendFile(file);
});
// Send a QR image through SMTP. Credentials stay on the server in .env.
app.post("/api/share/:kind/email", auth(), async (req, res, next) => {
  try {
    const kind = req.params.kind === "whatsapp" ? "Whatsapp" : req.params.kind === "gpay" ? "Gpay" : null;
    if (!kind) return res.status(404).json({ error: "Unknown QR image." });

    const email = String(req.body.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid recipient email address." });
    }
    const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
    if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
      return res.status(503).json({ error: "Email is not configured. Set SMTP_HOST, SMTP_USER and SMTP_PASS in the server .env file." });
    }

    const filePath = path.join(qrDir, `${kind}.png`);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: `${kind} QR image has not been uploaded.` });
    const port = Number(SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: SMTP_SECURE ? SMTP_SECURE.toLowerCase() === "true" : port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    const label = kind === "Gpay" ? "GPay QR Code" : "WhatsApp QR Code";
    await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to: email,
      subject: label,
      text: `Hello,\n\nPlease find the ${label} attached.\n\nThank you.`,
      attachments: [{ filename: `${kind}.png`, path: filePath, contentType: "image/png" }],
    });
    await logActivity(req.user, "sent_qr_email", "share_image", kind);
    res.json({ ok: true, message: `${label} emailed to ${email}.` });
  } catch (error) {
    if (error.code && String(error.code).startsWith("E")) {
      return res.status(502).json({ error: "SMTP could not send the email. Check the SMTP settings and provider app password." });
    }
    next(error);
  }
});

// Upload the QR image to Meta, then send it to an opted-in WhatsApp recipient.
app.post("/api/share/:kind/whatsapp", auth(), async (req, res, next) => {
  try {
    const kind = req.params.kind === "whatsapp" ? "Whatsapp" : req.params.kind === "gpay" ? "Gpay" : null;
    if (!kind) return res.status(404).json({ error: "Unknown QR image." });

    const phone = String(req.body.phone || "").replace(/[\s()+.-]/g, "");
    if (!/^\d{8,15}$/.test(phone)) {
      return res.status(400).json({ error: "Enter the recipient number with country code, using 8–15 digits." });
    }
    if (req.body.consent !== true) {
      return res.status(400).json({ error: "Confirm that the recipient agreed to receive WhatsApp messages." });
    }

    const token = process.env.WA_ACCESS_TOKEN;
    const phoneNumberId = process.env.WA_PHONE_NUMBER_ID;
    const graphVersion = process.env.WA_GRAPH_VERSION || "v26.0";
    if (!token || !phoneNumberId) {
      return res.status(503).json({ error: "WhatsApp Cloud API is not configured. Set WA_ACCESS_TOKEN and WA_PHONE_NUMBER_ID in the server .env file." });
    }
    if (!/^v\d+\.\d+$/.test(graphVersion)) {
      return res.status(500).json({ error: "WA_GRAPH_VERSION must look like v26.0." });
    }

    const filePath = path.join(qrDir, `${kind}.png`);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: `${kind} QR image has not been uploaded.` });
    const imageBuffer = await fs.promises.readFile(filePath);
    if (imageBuffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: "WhatsApp image messages support PNG/JPEG images up to 5 MB. Reduce this QR image size." });
    }

    const mediaForm = new FormData();
    mediaForm.append("messaging_product", "whatsapp");
    mediaForm.append("file", new Blob([imageBuffer], { type: "image/png" }), `${kind}.png`);
    const mediaResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: mediaForm,
    });
    const mediaResult = await mediaResponse.json().catch(() => ({}));
    if (!mediaResponse.ok || !mediaResult.id) {
      return res.status(502).json({ error: mediaResult.error?.message || "Meta could not upload the QR image." });
    }

    const label = kind === "Gpay" ? "GPay QR Code" : "WhatsApp QR Code";
    let messageBody;
    if (process.env.WA_TEMPLATE_NAME) {
      // The configured template must be approved by Meta and have an IMAGE header.
      messageBody = {
        messaging_product: "whatsapp",
        to: phone,
        type: "template",
        template: {
          name: process.env.WA_TEMPLATE_NAME,
          language: { code: process.env.WA_TEMPLATE_LANGUAGE || "en_US" },
          components: [{ type: "header", parameters: [{ type: "image", image: { id: mediaResult.id } }] }],
        },
      };
    } else {
      // Free-form image messages require an open 24-hour customer service window.
      messageBody = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: phone,
        type: "image",
        image: { id: mediaResult.id, caption: label },
      };
    }

    const sendResponse = await fetch(`https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(messageBody),
    });
    const sendResult = await sendResponse.json().catch(() => ({}));
    if (!sendResponse.ok || !sendResult.messages?.length) {
      return res.status(502).json({
        error: sendResult.error?.message || "WhatsApp did not accept the message. Check the recipient opt-in and 24-hour messaging window or approved template.",
      });
    }

    await logActivity(req.user, "sent_qr_whatsapp", "share_image", kind);
    res.json({ ok: true, message: `${label} sent through WhatsApp.` });
  } catch (error) { next(error); }
});
app.get("/api/application-credentials", auth(), async (req,res,next) => {
  try { const items = await ApplicationCredential.find().sort({ updatedAt: -1 }).populate("customer", "name customerCode mobile").populate("createdBy", "name"); res.json({ items }); }
  catch(e) { next(e); }
});
app.post("/api/application-credentials", auth(), async (req,res,next) => {
  try {
    const name = String(req.body.customerName || "").trim();
    const mobile = String(req.body.mobile || (req.body.applicationIsMobile ? req.body.applicationNumber : "") || "").trim();
    if (!name) return res.status(400).json({ error: "Customer name is required." });
    if (req.body.applicationIsMobile && !mobile) return res.status(400).json({ error: "Enter the mobile number or turn off the mobile-number option." });
    let customer = req.body.customerId ? await Customer.findById(req.body.customerId) : null;
    if (req.body.customerId && !customer) return res.status(400).json({ error: "The selected customer no longer exists. Refresh and select again." });
    if (customer && customer.name.trim().toLowerCase() !== name.toLowerCase()) return res.status(400).json({ error: "The selected customer name does not match the entered name." });
    if (customer && mobile) {
      const existingDigits = String(customer.mobile || "").replace(/\D/g, "");
      const newDigits = mobile.replace(/\D/g, "");
      if (existingDigits && existingDigits !== newDigits) {
        return res.status(400).json({ error: "The selected customer has a different mobile number. Select the matching customer or enter a new customer name." });
      }
      if (!existingDigits) { customer.mobile = mobile; await customer.save(); }
    }
    if (!customer && mobile) {
      const digits = mobile.replace(/\D/g, "");
      const sameName = await Customer.find({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }).limit(30);
      const exact = sameName.filter(item => item.mobile.replace(/\D/g, "") === digits);
      if (exact.length === 1) customer = exact[0];
    }
    if (!customer && !mobile) {
      const sameName = await Customer.find({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }).limit(2);
      if (sameName.length === 1) customer = sameName[0];
    }
    if (customer && !canAccessCustomer(req.user, customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
    if (!customer) {
      const customerCode = await generateCustomerCode(name, mobile);
      customer = await Customer.create({ customerCode, name, mobile, assignedStaff: req.user.role === "staff" ? req.user._id : null, createdBy: req.user._id, visits: [] });
      await logActivity(req.user, "created", "customer", customer.id, customerCode);
    }
    const item = await ApplicationCredential.create({ customer: customer._id, applicationType: String(req.body.applicationType || ""), applicationNumber: String(req.body.applicationNumber || ""), userId: String(req.body.userId || ""), password: String(req.body.password || ""), createdBy: req.user._id });
    await logActivity(req.user, "saved_application_credentials", "application_credential", item.id, customer.customerCode);
    res.status(201).json({ item });
  } catch(e) { next(e); }
});
app.patch("/api/application-credentials/:id", auth(), async (req,res,next) => {
  try { const item = await ApplicationCredential.findByIdAndUpdate(req.params.id, { $set: { applicationType: String(req.body.applicationType || ""), applicationNumber: String(req.body.applicationNumber || ""), userId: String(req.body.userId || ""), password: String(req.body.password || "") } }, { new: true }).populate("customer", "name customerCode mobile"); if (!item) return res.status(404).json({error:"Record not found."}); res.json({item}); }
  catch(e) { next(e); }
});
app.delete("/api/application-credentials/:id", auth(adminRoles), async (req,res,next) => { try { await ApplicationCredential.findByIdAndDelete(req.params.id); res.json({ok:true}); } catch(e) { next(e); } });
app.post("/api/customers/export-new-files", auth(), async (req,res,next) => {
  try {
    const now = new Date();
    const day = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
    const exportRoot = path.resolve(__dirname, "..", "CustomerFiles", day);
    await fs.promises.mkdir(exportRoot, { recursive: true });
    const customers = await Customer.find({ createdAt: { $gte: startOfDay, $lt: startOfTomorrow }, filesExportedAt: { $exists: false } }).lean();
    let copied = 0;
    for (const c of customers) {
      const docs = await CustomerDocument.find({ customer: c._id }).lean();
      const safeName = c.name.replace(/[<>:"/\\|?*]/g, "_").trim() || c.customerCode;
      const folder = path.join(exportRoot, safeName);
      await fs.promises.mkdir(folder, { recursive: true });
      for (const doc of docs) { const source = path.join(uploadDir, doc.storedName); if (fs.existsSync(source)) { await fs.promises.copyFile(source, path.join(folder, doc.originalName)); copied++; } }
      if (docs.length) await Customer.updateOne({ _id: c._id }, { $set: { filesExportedAt: new Date() } });
    }
    res.json({ ok:true, customers: customers.length, files: copied, folder: `CustomerFiles/${day}` });
  } catch(e) { next(e); }
});

app.get("/api/documents", auth(), async (req, res, next) => {
  try {
    const documents = await CustomerDocument.find().sort({ createdAt: -1 }).populate("customer", "name customerCode").populate("uploadedBy", "name");
    res.json({ documents });
  } catch (error) { next(error); }
});
app.post("/api/customers/:id/documents", auth(), (req, res, next) => {
  upload.array("files", 30)(req, res, async (uploadError) => {
    if (uploadError) return res.status(400).json({ error: uploadError.code === "LIMIT_FILE_SIZE" ? "Each file must be 10 MB or smaller." : uploadError.message });
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: "Choose one or more PDF, JPG, or PNG files (maximum 10 MB each)." });
    const created = [];
    try {
      const customer = await Customer.findById(req.params.id);
      if (!customer) { for (const f of files) await fs.promises.unlink(f.path).catch(() => {}); return res.status(404).json({ error: "Customer not found." }); }
      for (const file of files) {
        const handle = await fs.promises.open(file.path, "r"); const signature = Buffer.alloc(8);
        try { await handle.read(signature, 0, 8, 0); } finally { await handle.close(); }
        const valid = file.mimetype === "application/pdf" ? signature.subarray(0,5).toString() === "%PDF-" : file.mimetype === "image/png" ? signature.equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) : signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
        if (!valid) { await fs.promises.unlink(file.path).catch(() => {}); throw new Error(`Invalid file content: ${file.originalname}`); }
        created.push(await CustomerDocument.create({ customer: customer._id, task: req.body.task || null, originalName: path.basename(file.originalname).slice(0,200), storedName: file.filename, mimeType: file.mimetype, size: file.size, uploadedBy: req.user._id }));
      }
      await logActivity(req.user, "uploaded_documents", "customer", customer.id, `${created.length} file(s)`);
      res.status(201).json({ documents: created });
    } catch (error) { await CustomerDocument.deleteMany({ _id: { $in: created.map(item => item._id) } }).catch(() => {}); for (const f of files) await fs.promises.unlink(f.path).catch(() => {}); next(error); }
  });
});

app.get("/api/documents/:id/download", auth(), async (req, res, next) => {
  try {
    const document = await CustomerDocument.findById(req.params.id).populate("customer", "assignedStaff createdBy");
    if (!document) return res.status(404).json({ error: "Document not found." });
    if (!canAccessCustomer(req.user, document.customer)) return res.status(403).json({ error: "This customer is assigned to another staff member." });
    const filePath = path.join(uploadDir, document.storedName);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Stored file is missing." });
    res.download(filePath, document.originalName);
  } catch (error) { next(error); }
});

// ---- Quick entry (desktop popup) and Today's Transactions ----
const transactionSchema = new mongoose.Schema({
  customer: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", default: null },
  customerCode: { type: String, default: "" },
  name: { type: String, default: "" },
  mobile: { type: String, default: "" },
  reason: { type: String, default: "" },
  amount: { type: Number, min: 0, default: 0 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
}, { timestamps: true });
const Transaction = mongoose.model("Transaction", transactionSchema);
const WALK_IN = "Walk-in";
const text = (value) => String(value ?? "").trim();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Reuses a selected or unambiguous matching customer; otherwise creates a new one.
async function findOrCreateQuickCustomer(user, name, mobile, customerId) {
  const cleanName = text(name);
  const digits = text(mobile).replace(/\D/g, "");
  let customer = null;
  if (customerId) {
    customer = await Customer.findById(customerId);
    if (!customer) throw Object.assign(new Error("The selected customer no longer exists. Refresh the customer list and select again."), { status: 400 });
    if (!canAccessCustomer(user, customer)) throw Object.assign(new Error("This customer is assigned to another staff member."), { status: 403 });
    if (cleanName && customer.name.trim().toLowerCase() !== cleanName.toLowerCase()) throw Object.assign(new Error("The selected customer name does not match the entered name."), { status: 400 });
    if (digits && String(customer.mobile || "").replace(/\D/g, "") && String(customer.mobile || "").replace(/\D/g, "") !== digits) {
      throw Object.assign(new Error("The selected customer has a different mobile number. Select the matching customer or clear the selection."), { status: 400 });
    }
    if (digits && !String(customer.mobile || "").replace(/\D/g, "")) { customer.mobile = text(mobile); await customer.save(); }
    return customer;
  }
  if (digits) {
    const byMobile = await Customer.find({ mobile: { $regex: escapeRegex(digits.slice(-7)) } }).limit(100);
    const matches = byMobile.filter(item => String(item.mobile || "").replace(/\D/g, "") === digits && (!cleanName || item.name.trim().toLowerCase() === cleanName.toLowerCase()));
    if (matches.length === 1) customer = matches[0];
  } else if (cleanName) {
    const byName = await Customer.find({ name: { $regex: `^${escapeRegex(cleanName)}$`, $options: "i" } }).limit(3);
    if (byName.length === 1) customer = byName[0];
  }
  if (customer) {
    if (!canAccessCustomer(user, customer)) throw Object.assign(new Error("This customer is assigned to another staff member."), { status: 403 });
    return customer;
  }
  const customerCode = await generateCustomerCode(cleanName, text(mobile));
  customer = await Customer.create({ customerCode, name: cleanName || WALK_IN, mobile: text(mobile), assignedStaff: user.role === "staff" ? user._id : null, createdBy: user._id, visits: [] });
  await logActivity(user, "created", "customer", customer.id, customerCode);
  return customer;
}

app.post("/api/quick/transaction", auth(), async (req, res, next) => {
  try {
    const [name, mobile, reason, rawAmount] = [req.body.name, req.body.mobile, req.body.reason, req.body.amount].map(text);
    if (!name && !mobile && !reason && !rawAmount) return res.status(400).json({ error: "Type at least one detail before saving." });
    const amount = rawAmount ? Number(rawAmount.replace(/,/g, "")) : 0;
    if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Amount paid must be a number, for example 250." });
    const customer = await findOrCreateQuickCustomer(req.user, name, mobile, req.body.customerId);
    if (reason) { customer.visits.push({ reason, staff: req.user._id, visitedAt: new Date() }); await customer.save(); }
    const item = await Transaction.create({ customer: customer._id, customerCode: customer.customerCode, name: customer.name, mobile: mobile || customer.mobile, reason, amount, createdBy: req.user._id });
    await logActivity(req.user, "recorded_transaction", "transaction", item.id, customer.customerCode);
    res.status(201).json({ item, customerCode: customer.customerCode });
  } catch (error) { next(error); }
});

app.post("/api/quick/application", auth(), async (req, res, next) => {
  try {
    const [name, mobile, applicationType, applicationNumber, userId] = [req.body.name, req.body.mobile, req.body.applicationName, req.body.applicationNumber, req.body.userId].map(text);
    const password = String(req.body.password ?? "");
    if (![name, mobile, applicationType, applicationNumber, userId, password].some(Boolean)) return res.status(400).json({ error: "Type at least one detail before saving." });
    const customer = await findOrCreateQuickCustomer(req.user, name, mobile, req.body.customerId);
    const item = await ApplicationCredential.create({ customer: customer._id, applicationType, applicationNumber, userId, password, createdBy: req.user._id });
    await logActivity(req.user, "saved_application_credentials", "application_credential", item.id, customer.customerCode);
    res.status(201).json({ item, customerCode: customer.customerCode });
  } catch (error) { next(error); }
});

app.get("/api/transactions", auth(), async (req, res, next) => {
  try {
    const from = new Date(req.query.from), to = new Date(req.query.to);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return res.status(400).json({ error: "Choose a valid date." });
    const items = await Transaction.find({ createdAt: { $gte: from, $lt: to } }).sort({ createdAt: -1 }).populate("createdBy", "name");
    res.json({ items });
  } catch (error) { next(error); }
});

app.delete("/api/transactions/:id", auth(adminRoles), async (req, res, next) => {
  try {
    const item = await Transaction.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ error: "Record not found." });
    await logActivity(req.user, "deleted", "transaction", item.id, `${item.customerCode} ${item.amount}`);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

app.use("/api", (_req, res) => res.status(404).json({ error: "API endpoint not found." }));
const clientDist = path.resolve(__dirname, "..", "frontend", "dist");
if (fs.existsSync(path.join(clientDist, "index.html"))) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}
app.use((error, _req, res, _next) => {
  if (error.code === 11000) return res.status(409).json({ error: "A record with that email already exists." });
  if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({ error: error.message });
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

async function start() {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("Set JWT_SECRET to a random value of at least 32 characters.");
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI before starting the CRM.");
  await mongoose.connect(process.env.MONGODB_URI);
  if (process.env.BOOTSTRAP_EMAIL && process.env.BOOTSTRAP_PASSWORD) {
    const email = process.env.BOOTSTRAP_EMAIL.trim().toLowerCase();
    const exists = await User.exists({ email });
    if (!exists) {
      if (process.env.BOOTSTRAP_PASSWORD.length < 12) throw new Error("BOOTSTRAP_PASSWORD must be at least 12 characters.");
      await User.create({
        name: process.env.BOOTSTRAP_NAME || "Super Admin", email, role: "superadmin",
        passwordHash: await bcrypt.hash(process.env.BOOTSTRAP_PASSWORD, 12),
        mustChangePassword: true,
      });
      console.log(`Created initial super admin: ${email}`);
    }
  }
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  app.listen(port, () => console.log(`Office CRM API listening on http://localhost:${port}`));
}
start().catch((error) => { console.error(error.message); process.exit(1); });
