/**
 * Serves the single stored workflow PDF — never regenerates on download/preview.
 */

const path = require("path");
const fs = require("fs");
const Workflow = require("../models/Workflow");
const {
  resolveStoredReportPdf,
  logPdfPathSuite,
  REPORTS_ROOT,
} = require("../services/reportBuilderService");
const { logPdfAudit } = require("../services/unifiedPdfReportGenerator");

const loadWorkflowReport = async (req) => {
  const workflow = await Workflow.findOne({
    id: req.params.id,
    ownerId: req.user.id,
  }).lean();

  if (!workflow) {
    return { error: { status: 404, message: "Workflow not found" } };
  }

  const absolutePath = resolveStoredReportPdf(workflow);

  if (!absolutePath) {
    return {
      error: {
        status: 404,
        message:
          "No PDF report found for this workflow yet. Run the workflow once to generate it.",
      },
    };
  }

  if (!absolutePath.startsWith(REPORTS_ROOT)) {
    return { error: { status: 400, message: "Invalid report file path" } };
  }

  if (!fs.existsSync(absolutePath)) {
    return {
      error: {
        status: 404,
        message: "Report file is missing on server. Run the workflow again.",
      },
    };
  }

  return { workflow, absolutePath };
};

/**
 * Stream existing PDF — attachment (download) or inline (preview).
 */
const serveStoredWorkflowPdf = async (req, res, { disposition = "attachment", auditLabel }) => {
  try {
    const result = await loadWorkflowReport(req);
    if (result.error) {
      return res.status(result.error.status).json({ error: result.error.message });
    }

    const { workflow, absolutePath } = result;
    const stats = fs.statSync(absolutePath);
    const fileName = path.basename(absolutePath);
    const reportId = workflow.lastReportId || workflow.lastRunPayload?.reportId || workflow.id;

    const auditMeta = {
      absolutePath,
      fileName,
      fileSize: stats.size,
      reportId,
    };

    console.log(`[Report] ${auditLabel}: ${absolutePath}`);
    logPdfAudit(auditLabel, auditMeta);

    logPdfPathSuite({
      generated: absolutePath,
      email: absolutePath,
      download: absolutePath,
      preview: absolutePath,
      reportId,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", stats.size);
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${fileName}"`
    );
    res.setHeader("X-Report-Id", reportId);
    res.setHeader("X-Report-Path", absolutePath);

    return res.sendFile(absolutePath);
  } catch (error) {
    console.error(`Error serving report for workflow ${req.params.id}:`, error);
    return res.status(500).json({ error: "Failed to serve workflow report" });
  }
};

exports.downloadLatestWorkflowReport = (req, res) =>
  serveStoredWorkflowPdf(req, res, {
    disposition: "attachment",
    auditLabel: "Download PDF Path",
  });

exports.previewWorkflowReport = (req, res) =>
  serveStoredWorkflowPdf(req, res, {
    disposition: "inline",
    auditLabel: "Preview PDF Path",
  });
