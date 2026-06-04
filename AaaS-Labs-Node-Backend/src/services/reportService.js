const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const {
  renderMermaidToImage,
  getFlowchartRasterBuffer,
} = require("../lib/mermaidRenderer");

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
const resolveReportAssetPath = (filePath) => {
  if (!filePath) throw new Error("No image file path provided");

  if (filePath.startsWith("/reports/")) {
    return path.join(process.cwd(), filePath);
  }
  return filePath;
};

/**
 * PDFKit requires Node Buffer (not Uint8Array from Puppeteer screenshots).
 */
const toImageBuffer = (data) => {
  if (!data) {
    throw new Error("Empty image data");
  }
  if (Buffer.isBuffer(data)) {
    return data;
  }
  if (data instanceof Uint8Array || Array.isArray(data)) {
    return Buffer.from(data);
  }
  if (data.buffer instanceof ArrayBuffer) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new Error(`Unsupported image buffer type: ${typeof data}`);
};

/**
 * Prefer companion .png (Puppeteer-rendered with labels) over .svg for PDF embedding.
 */
const loadImageFile = async (filePath, label = "flowchart") => {
  let absolutePath = resolveReportAssetPath(filePath);

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Image file not found: ${absolutePath}`);
  }

  const ext = path.extname(absolutePath).toLowerCase();

  if (ext === ".svg") {
    const pngSibling = absolutePath.replace(/\.svg$/i, ".png");
    if (fs.existsSync(pngSibling)) {
      console.log(`[ReportService] Using PNG sibling for PDF embed: ${pngSibling}`);
      absolutePath = pngSibling;
    }
  }

  const finalExt = path.extname(absolutePath).toLowerCase();

  if (finalExt === ".svg") {
    return getFlowchartRasterBuffer(absolutePath, {
      width: 1200,
      backgroundColor: "#ffffff",
      label,
    });
  }

  if (finalExt === ".png" || finalExt === ".jpg" || finalExt === ".jpeg") {
    return fs.promises.readFile(absolutePath);
  }

  throw new Error(`Unsupported image format: ${finalExt}`);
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
    let rawBuffer;

    // Check if it's a file path
    if (
      flowchartPathOrCode.includes("\\") ||
      flowchartPathOrCode.includes("/") ||
      flowchartPathOrCode.endsWith(".svg") ||
      flowchartPathOrCode.endsWith(".png")
    ) {
      rawBuffer = await loadImageFile(flowchartPathOrCode, label);
    } else {
      rawBuffer = await renderMermaidToImage(flowchartPathOrCode, {
        width: 1200,
        backgroundColor: "#ffffff",
        theme: "neutral",
        label,
      });
    }

    const imageBuffer = toImageBuffer(rawBuffer);

    console.log(`[ReportService] Flowchart image size: ${imageBuffer.length} bytes (${label})`);

    if (imageBuffer.length === 0) {
      throw new Error("Generated image buffer is empty");
    }

    const pageWidth = doc.page.width - 80;

    if (doc.y > 500) doc.addPage();

    doc.image(imageBuffer, {
      fit: [pageWidth, 350],
      align: "center",
    });

    const pageRange = doc.bufferedPageRange();
    console.log(`[ReportService] Flowchart embedded successfully: ${label}`);
    console.log(`[ReportService] PDF page count (buffered): ${pageRange.count}`);
    return true;
  } catch (error) {
    console.error(`[ReportService] Failed to embed flowchart image (${label}):`, error.message);
    return false;
  }
};

/**
 * @deprecated PDFs are generated once via reportBuilderService during workflow execution.
 * This wrapper delegates to ReportBuilder to avoid duplicate PDF formats if called.
 */
const generateWorkflowPdfReport = async ({ workflow, execution, scanPayload }) => {
  console.warn(
    "[reportService] generateWorkflowPdfReport is deprecated — use reportBuilderService.generateCompleteReport"
  );
  const { generateCompleteReport } = require("./reportBuilderService");
  const { pdfMeta } = await generateCompleteReport({ workflow, execution, scanPayload });
  return pdfMeta;
};

module.exports = {
  generateWorkflowPdfReport,
  addFlowchartImage,
  loadImageFile,
  toImageBuffer,
};
