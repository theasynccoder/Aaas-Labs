const mongoose = require("mongoose");
const { Schema } = mongoose;

const workflowSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    ownerId: { type: String, required: true, index: true },
    ownerUsername: { type: String, required: true, index: true },
    name: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    nodes: { type: Array, default: [] },
    edges: { type: Array, default: [] },
    lastRunAt: { type: Date, default: null },
    nextRunAt: { type: Date, default: null },
    lastRunStatus: { type: String, default: "never" },
    lastRunMessage: { type: String, default: "Not executed yet" },
    lastRunPayload: { type: Schema.Types.Mixed, default: null },
    lastReportPdfPath: { type: String, default: null },
    lastReportPdfAbsolutePath: { type: String, default: null },
    lastReportId: { type: String, default: null },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model("Workflow", workflowSchema);
