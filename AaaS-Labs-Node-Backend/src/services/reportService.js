const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { renderMermaidToImage, convertSvgToPng } = require("../lib/mermaidRenderer");

const REPORTS_DIR = path.join(process.cwd(), "reports");

const ensureReportsDir = async () => {
  await fs.promises.mkdir(REPORTS_DIR, { recursive: true });
};

const stripCodeFence = (text = "") => {
  const trimmed = text.trim();
  return trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
};

const parseAnalysis = (analysisText) => {
  if (typeof analysisText !== "string") {
    return {
      summary: "No analysis summary available.",
      key_features: [],
      potential_issues: [],
      best_practices: [],
    };
  }

  const cleaned = stripCodeFence(analysisText);
  try {
    const parsed = JSON.parse(cleaned);
    return {
      summary: parsed.summary || "No summary available.",
      key_features: Array.isArray(parsed.key_features) ? parsed.key_features : [],
      potential_issues: Array.isArray(parsed.potential_issues)
        ? parsed.potential_issues
        : [],
      best_practices: Array.isArray(parsed.best_practices)
        ? parsed.best_practices
        : [],
    };
  } catch {
    return {
      summary: cleaned || "No analysis summary available.",
      key_features: [],
      potential_issues: [],
      best_practices: [],
    };
  }
};

const addSectionTitle = (doc, title) => {
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(14).text(title);
  doc.moveDown(0.3);
};

const addBulletList = (doc, items = []) => {
  if (!items.length) {
    doc.font("Helvetica").fontSize(11).text("- None");
    return;
  }

  items.forEach((item) => {
    const content = typeof item === "string" ? item : JSON.stringify(item);
    doc.font("Helvetica").fontSize(11).text(`- ${content}`);
  });
};

/**
 * Load and convert image file to buffer
 * Handles SVG by converting to PNG, and PNG/JPEG directly
 * @param {string} filePath - Path to image file (absolute or relative /reports/ URL)
 * @returns {Promise<Buffer>} Image buffer
 */
const loadImageFile = async (filePath) => {
  if (!filePath) throw new Error("No image file path provided");

  // Handle relative URLs starting with /reports/ by converting to absolute path
  let absolutePath = filePath;
  if (filePath.startsWith("/reports/")) {
    // If filePath is /reports/flowchart/..., map to the reports folder in CWD
    absolutePath = path.join(process.cwd(), filePath);
  }

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Image file not found: ${absolutePath}`);
  }

  const ext = path.extname(absolutePath).toLowerCase();
  
  if (ext === ".svg") {
    return await convertSvgToPng(absolutePath, { width: 1200, backgroundColor: "#ffffff" });
  } else if (ext === ".png" || ext === ".jpg" || ext === ".jpeg") {
    return await fs.promises.readFile(absolutePath);
  } else {
    throw new Error(`Unsupported image format: ${ext}`);
  }
};

/**
 * Add flowchart image to PDF document
 * @param {object} doc - PDFKit document
 * @param {string} flowchartPathOrCode - Path to flowchart file or Mermaid code
 * @param {string} label - Label for logging
 * @returns {Promise<boolean>} true if image was added
 */
const addFlowchartImage = async (doc, flowchartPathOrCode, label = "Flowchart") => {
  if (!flowchartPathOrCode) return false;

  try {
    let imageBuffer;
    
    // Check if it's a file path
    if (flowchartPathOrCode.includes('\\') || flowchartPathOrCode.includes('/') || 
        flowchartPathOrCode.endsWith('.svg') || flowchartPathOrCode.endsWith('.png')) {
      imageBuffer = await loadImageFile(flowchartPathOrCode);
    } else {
      // Treat as Mermaid code
      imageBuffer = await renderMermaidToImage(flowchartPathOrCode, { width: 1200 });
    }

    if (!imageBuffer || imageBuffer.length === 0) {
      throw new Error("Generated image buffer is empty");
    }

    const pageWidth = doc.page.width - 80;
    
    // Check if there's enough space on the page, if not add a new page
    if (doc.y > 500) doc.addPage();

    doc.image(imageBuffer, {
      fit: [pageWidth, 350],
      align: "center",
    });
    
    console.log(`[ReportService] ✓ Embedded ${label} image successfully`);
    return true;
  } catch (error) {
    console.error(`[ReportService] Failed to embed flowchart image (${label}):`, error);
    return false;
  }
};

const generateWorkflowPdfReport = async ({
  workflow,
  execution,
  scanPayload,
}) => {
  await ensureReportsDir();

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `${workflow.id}-${timestamp}.pdf`;
  const absolutePath = path.join(REPORTS_DIR, fileName);

  const doc = new PDFDocument({ margin: 40, size: "A4" });
  const output = fs.createWriteStream(absolutePath);
  doc.pipe(output);

  const repository = scanPayload?.repository || "N/A";
  const analysis = parseAnalysis(scanPayload?.analysis);
  const summaryFlowchart = scanPayload?.summaryFlowchart;
  const technicalFlowchart = scanPayload?.technicalFlowchart;
  const legacyFlowchart = scanPayload?.flowchart;

  // ── Header ──────────────────────────────────────────────────────────────────
  doc.font("Helvetica-Bold").fontSize(20).text("AaaS Labs Security Workflow Report", {
    align: "center",
  });
  doc.moveDown(1);

  // ── Metadata ─────────────────────────────────────────────────────────────────
  doc.font("Helvetica").fontSize(11).text(`Workflow: ${workflow.name}`);
  doc.text(`Workflow ID: ${workflow.id}`);
  doc.text(`Repository: ${repository}`);
  doc.text(`Files Analyzed: ${scanPayload?.filesAnalyzed ?? "N/A"}`);
  doc.text(`Run Type: ${execution?.runType || "manual"}`);
  doc.text(`Executed At: ${execution?.executedAt || new Date().toISOString()}`);

  // ── Scan Summary ──────────────────────────────────────────────────────────────
  addSectionTitle(doc, "Scan Summary");
  doc.font("Helvetica").fontSize(11).text(analysis.summary);

  // ── Key Features ──────────────────────────────────────────────────────────────
  addSectionTitle(doc, "Key Features");
  addBulletList(doc, analysis.key_features);

  // ── Potential Issues ──────────────────────────────────────────────────────────
  addSectionTitle(doc, "Potential Issues");
  if (!analysis.potential_issues.length) {
    doc.font("Helvetica").fontSize(11).text("- None");
  } else {
    analysis.potential_issues.forEach((issue, index) => {
      const title = issue.title || issue.finding_id || `Issue ${index + 1}`;
      const severity = issue.severity || "Medium";
      const description = issue.description || "No description provided.";
      const recommendation = issue.remediation || issue.recommendation || "No recommendation provided.";

      doc.font("Helvetica-Bold").fontSize(11).text(`- ${title} (${severity})`);
      doc.font("Helvetica").fontSize(10).text(`  Description: ${description}`);
      doc.text(`  Recommendation: ${recommendation}`);
      doc.moveDown(0.3);
    });
  }

  // ── Summary Flowchart ─────────────────────────────────────────────────────────
  if (summaryFlowchart || legacyFlowchart) {
    addSectionTitle(doc, "Summary Flowchart");
    console.log("Adding summary flowchart to PDF...");
    const added = await addFlowchartImage(doc, summaryFlowchart || legacyFlowchart, "Summary Flowchart");
    if (!added) {
      doc.font("Helvetica-Oblique").fontSize(9).text("Flowchart visualization unavailable.");
    }
    doc.moveDown(1);
  }

  // ── Technical Flowchart ───────────────────────────────────────────────────────
  if (technicalFlowchart) {
    addSectionTitle(doc, "Technical Flowchart");
    console.log("Adding technical flowchart to PDF...");
    const added = await addFlowchartImage(doc, technicalFlowchart, "Technical Flowchart");
    if (!added) {
      doc.font("Helvetica-Oblique").fontSize(9).text("Technical flowchart visualization unavailable.");
    }
    doc.moveDown(1);
  }

  // ── Best Practices ────────────────────────────────────────────────────────────
  addSectionTitle(doc, "Best Practices");
  addBulletList(doc, analysis.best_practices);

  // ── Finalise ──────────────────────────────────────────────────────────────────
  doc.end();

  await new Promise((resolve, reject) => {
    output.on("finish", resolve);
    output.on("error", reject);
  });

  return {
    fileName,
    absolutePath,
    relativePath: path.join("reports", fileName).replace(/\\/g, "/"),
  };
};

module.exports = {
  generateWorkflowPdfReport,
  addFlowchartImage,
  loadImageFile,
};
