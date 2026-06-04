const express = require("express");
const path = require("path");
const session = require("express-session");
const passport = require("passport");
const mongoose = require("mongoose");
const morgan = require("morgan");
const cors = require("cors");
require("dotenv").config();
require("./config/passport");

const authRoutes = require("./routes/authRoutes");
const githubRoutes = require("./routes/githubRoutes");
const codeRoutes = require("./routes/codeRoutes");
const flowchartRoutes = require("./routes/flowChartRoutes");
const workflowRoutes = require("./routes/workflowRoutes");
const {
  initializeWorkflowScheduler,
} = require("./services/workflowExecutionService");
const { FRONTEND_URL } = require("./lib/constant");

const app = express();

const PRIMARY_MONGO_URI = process.env.MONGO_URI;
const FALLBACK_MONGO_URI =
  process.env.MONGO_URI_FALLBACK || "mongodb://127.0.0.1:27017/aaas_labs";

const connectMongo = async () => {
  if (!PRIMARY_MONGO_URI) {
    console.error(
      "MongoDB Connection Error: MONGO_URI is missing in environment variables."
    );
    process.exit(1);
  }

  try {
    await mongoose.connect(PRIMARY_MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("MongoDB Connected (primary URI)");
    console.log(process.env.GEMINI_API_KEY?.slice(0, 10));
    await initializeWorkflowScheduler();
    return;
  } catch (primaryError) {
    console.error("MongoDB primary connection failed:", primaryError.message);
    console.error(
      "If using MongoDB Atlas, whitelist your current IP and verify username/password/database name."
    );
  }

  try {
    await mongoose.connect(FALLBACK_MONGO_URI, { serverSelectionTimeoutMS: 10000 });
    console.log("MongoDB Connected (fallback URI)");
    await initializeWorkflowScheduler();
  } catch (fallbackError) {
    console.error("MongoDB fallback connection failed:", fallbackError.message);
    console.error(
      "Set a valid MONGO_URI (Atlas/local) or run a local MongoDB instance at mongodb://127.0.0.1:27017/aaas_labs"
    );
    process.exit(1);
  }
};

connectMongo();

// Middleware
app.use(cors({ origin: `${FRONTEND_URL}`, credentials: true }));
// app.use(express.json());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);
app.use(passport.initialize());
app.use(passport.session());

// Logging
app.use(morgan("dev"));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/github", githubRoutes);
app.use("/api/code", codeRoutes);
app.use('/api/flowchart', flowchartRoutes);
app.use("/api/workflows", workflowRoutes);

app.use("/reports", express.static(path.join(__dirname, "../reports")));

module.exports = app;
