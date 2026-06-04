/**
 * Unified PDF Report Generator — single backend PDF pipeline.
 * Visual theme matches frontend reportGenerator.ts (dark cyber design).
 * Used by: workflow execution → email → download → preview (same file).
 */

const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { formatFindingForReport } = require("./findingsService");
const { addFlowchartImage } = require("./reportService");
const {
  C,
  SEVERITY,
  PAGE_MARGIN,
  FOOTER_HEIGHT,
  installThemedPages,
  renderCoverPage,
  addSectionTitle,
  addSubSectionTitle,
  addBodyText,
  addKeyValue,
  addBulletList,
  ensureSpace,
  drawFindingCard,
  resetCursor,
} = require("../lib/pdfTheme");

const REPORTS_DIR = path.join(process.cwd(), "reports");

const ensureReportsDir = async () => {
  await fs.promises.mkdir(REPORTS_DIR, { recursive: true });
};

const logPdfAudit = (label, meta) => {
  const normalizedPath = meta.absolutePath ? path.normalize(meta.absolutePath) : "MISSING";
  console.log(`[Report] ${label}: ${normalizedPath}`);
  console.log(`[Report]    size: ${meta.fileSize ?? "unknown"} bytes`);
  console.log(`[Report]    reportId: ${meta.reportId ?? "N/A"}`);
  console.log(`[Report]    fileName: ${meta.fileName ?? "N/A"}`);
};

function renderExecutiveSectionA(doc, reportData) {
  addSectionTitle(doc, "SECTION A — EXECUTIVE SUMMARY", 16);
  addBodyText(
    doc,
    "This section provides a high-level overview for faculty, management, and non-technical reviewers."
  );

  const { metrics, findings: counts, riskAssessment } = reportData.executiveSummary;
  addSubSectionTitle(doc, "Scan Overview");
  addKeyValue(doc, "Files Scanned", metrics.filesScanned);
  addKeyValue(doc, "Dependencies Analyzed", metrics.dependenciesAnalyzed);
  addKeyValue(doc, "Endpoints Identified", metrics.endpointsIdentified);
  addKeyValue(doc, "Total Vulnerabilities", metrics.totalFindingsCount);
  doc.moveDown(0.25);
  addKeyValue(doc, "Critical", counts.critical);
  addKeyValue(doc, "High", counts.high);
  addKeyValue(doc, "Medium", counts.medium);
  addKeyValue(doc, "Low", counts.low);
  doc.moveDown(0.35);

  addSubSectionTitle(doc, "Overall Risk");
  addKeyValue(doc, "Risk Score", `${riskAssessment.overallRiskScore}/100`);
  addKeyValue(doc, "Classification", riskAssessment.riskLevel);
  addBulletList(doc, riskAssessment.riskJustification);

  if (reportData.plainLanguageFindings?.length) {
    ensureSpace(doc, 100);
    doc.addPage();
    resetCursor(doc);
    addSubSectionTitle(doc, "Issues in Plain Language");
    reportData.plainLanguageFindings.forEach((item, idx) => {
      ensureSpace(doc, 70);
      doc.font("Helvetica-Bold").fontSize(10).fillColor(C.white);
      doc.text(`${idx + 1}. ${item.title} (${item.severity})`);
      addKeyValue(doc, "Problem", item.problem, 9);
      addKeyValue(doc, "Impact", item.impact, 9);
      addKeyValue(doc, "Fix", item.fix, 9);
      doc.moveDown(0.3);
    });
  } else if (reportData.legacyAnalysis?.summary) {
    addSubSectionTitle(doc, "Summary");
    addBodyText(doc, reportData.legacyAnalysis.summary);
  }
}

function renderToolExecutionSection(doc, reportData) {
  if (!reportData.toolExecutionSummary) return;

  ensureSpace(doc, 80);
  doc.addPage();
  resetCursor(doc);
  addSectionTitle(doc, "TOOL EXECUTION SUMMARY", 14);

  const tes = reportData.toolExecutionSummary;
  addKeyValue(doc, "Scan Type", tes.scanType);
  addKeyValue(doc, "Target URL", tes.targetUrl);
  doc.moveDown(0.3);

  addSubSectionTitle(doc, "Scanner Status");
  if (tes.tools && Array.isArray(tes.tools)) {
    tes.tools.forEach((tool) => {
      const statusColor = 
        tool.status === "completed" ? C.green :
        tool.status === "skipped" ? C.yellow :
        tool.status === "failed" ? C.red : C.muted;
      
      doc.font("Helvetica-Bold").fontSize(9).fillColor(statusColor);
      doc.text(`${tool.name}: ${tool.status.toUpperCase()}`);
      
      doc.font("Helvetica").fontSize(8).fillColor(C.muted);
      if (tool.duration) doc.text(`  Duration: ${tool.duration}s`);
      if (tool.message) doc.text(`  Message: ${tool.message}`);
      doc.moveDown(0.15);
    });
  }

  doc.moveDown(0.3);
  addSubSectionTitle(doc, "Discoveries");
  if (tes.nmapPorts > 0) addKeyValue(doc, "Open Ports Found", tes.nmapPorts);
  if (tes.gobusterDirectories > 0) addKeyValue(doc, "Directories Found", tes.gobusterDirectories);
  if (tes.gobusterFiles > 0) addKeyValue(doc, "Files Found", tes.gobusterFiles);
}


function renderRiskScoringSection(doc, reportData) {
  ensureSpace(doc, 120);
  doc.addPage();
  resetCursor(doc);
  addSectionTitle(doc, "RISK SCORE METHODOLOGY", 14);
  const rb = reportData.riskScoring;
  addKeyValue(doc, "Overall Risk Score", `${rb.finalScore}/100`);
  addKeyValue(doc, "Classification", rb.classification);
  doc.moveDown(0.25);
  addSubSectionTitle(doc, "Calculation");
  addKeyValue(doc, "Critical Findings", rb.counts.critical);
  addKeyValue(doc, "High Findings", rb.counts.high);
  addKeyValue(doc, "Medium Findings", rb.counts.medium);
  addKeyValue(doc, "Low Findings", rb.counts.low);
  addKeyValue(doc, "Exposure Level", rb.exposureLevel);
  addKeyValue(doc, "Exposure Weight", rb.exposureWeight);
  addKeyValue(doc, "Severity Contribution", rb.severityContribution);
  addKeyValue(doc, "Finding Count Multiplier", rb.findingCountMultiplier);
  addKeyValue(doc, "Final Score", rb.finalScore);
  doc.moveDown(0.25);
  addBodyText(doc, rb.formula, 8);
  addSubSectionTitle(doc, "Reason");
  addBulletList(doc, rb.reasons, 9);
}

function renderTechnicalSectionB(doc, reportData) {
  doc.addPage();
  resetCursor(doc);
  addSectionTitle(doc, "SECTION B — DETAILED TECHNICAL ASSESSMENT", 16);
  addBodyText(
    doc,
    "Evidence-based findings with CVSS scores, detection sources, and interview-ready explanations."
  );

  const findings = reportData.findings || [];
  if (!findings.length) {
    addBodyText(doc, "No evidence-based findings. See legacy scan summary if present.");
    if (reportData.legacyAnalysis?.potential_issues?.length) {
      addSubSectionTitle(doc, "Legacy Scan Issues");
      reportData.legacyAnalysis.potential_issues.forEach((issue, i) => {
        doc.font("Helvetica-Bold").fontSize(10).fillColor(C.white);
        doc.text(`${i + 1}. ${issue.title || "Issue"} (${issue.severity || "Medium"})`);
        addBodyText(doc, issue.description || "", 9);
      });
    }
    return;
  }

  findings.forEach((finding, index) => {
    const f = formatFindingForReport(finding);
    drawFindingCard(doc, f, index);
    ensureSpace(doc, 60);
    if (f.remediationSteps?.length) {
      doc.font("Helvetica-Bold").fontSize(8).fillColor(C.green);
      doc.text("Remediation:");
      addBulletList(doc, f.remediationSteps, 8);
    }
    if (f.interviewExplanation) {
      doc.font("Helvetica-Bold").fontSize(8).fillColor(C.purple);
      doc.text("Why This Finding Exists (Interview Ready):");
      addBodyText(doc, f.interviewExplanation, 7);
    }
    doc.moveDown(0.4);
  });
}

function renderOwaspSection(doc, reportData) {
  ensureSpace(doc, 80);
  addSectionTitle(doc, "OWASP TOP 10 COVERAGE");
  Object.entries(reportData.owaspCoverage || {}).forEach(([code, data]) => {
    const badge =
      data.status === "Failed"
        ? "FAIL"
        : data.status === "Passed"
          ? "PASS"
          : data.status === "Manual Review"
            ? "REVIEW"
            : "N/A";
    const count = data.findingsCount > 0 ? ` (${data.findingsCount})` : "";
    doc.font("Helvetica").fontSize(9).fillColor(C.white);
    doc.text(`${code} ${data.name} — ${data.status} [${badge}]${count}`);
  });
}

function renderSansSection(doc, reportData) {
  ensureSpace(doc, 80);
  addSectionTitle(doc, "SANS TOP 25 WEAKNESS COVERAGE");
  let shown = 0;
  Object.entries(reportData.sansCoverage || {}).forEach(([cwe, data]) => {
    if (shown >= 15) return;
    doc.font("Helvetica").fontSize(8).fillColor(C.muted);
    doc.text(`${cwe}: ${data.name} — ${data.status}`);
    shown += 1;
  });
}

function renderSecretsSection(doc, reportData) {
  ensureSpace(doc, 80);
  addSectionTitle(doc, "SECRETS SCAN RESULTS");
  const summary = reportData.secretsSummary || {};
  const counts = summary.counts || {
    AWS_KEYS: 0,
    GITHUB_TOKENS: 0,
    OPENAI_KEYS: 0,
    JWT_SECRETS: 0,
    PASSWORDS: 0,
    OTHER: 0,
  };
  const items = summary.items || [];
  const total = summary.total ?? 0;
  addKeyValue(doc, "AWS Keys Found", counts.AWS_KEYS);
  addKeyValue(doc, "GitHub Tokens Found", counts.GITHUB_TOKENS);
  addKeyValue(doc, "OpenAI Keys Found", counts.OPENAI_KEYS);
  addKeyValue(doc, "JWT Secrets Found", counts.JWT_SECRETS);
  addKeyValue(doc, "Passwords Found", counts.PASSWORDS);
  addKeyValue(doc, "Other Secrets Found", counts.OTHER);
  addKeyValue(doc, "Total", total);
  doc.moveDown(0.25);

  if (items?.length) {
    addSubSectionTitle(doc, "Detected Items");
    items.forEach((secret, index) => {
      doc.font("Helvetica-Bold").fontSize(10).fillColor(C.amber);
      doc.text(`${index + 1}. ${secret.type}`);
      addKeyValue(doc, "File", secret.filePath, 9);
      if (secret.lineNumber) addKeyValue(doc, "Line", secret.lineNumber, 9);
      addKeyValue(doc, "Confidence", `${secret.confidence}%`, 9);
      addKeyValue(doc, "Status", secret.status, 9);
      doc.moveDown(0.15);
    });
  } else {
    addBodyText(doc, "No secrets detected in scanned files.");
  }
}

function renderArchitectureSection(doc, reportData) {
  ensureSpace(doc, 80);
  addSectionTitle(doc, "ARCHITECTURE (Verified Data Only)");
  const arch = reportData.architecture;

  if (arch.frameworksDetected?.length) {
    addSubSectionTitle(doc, "Frameworks Detected");
    addBulletList(doc, arch.frameworksDetected, 9);
  }
  if (arch.mainEntry) addKeyValue(doc, "Main Entry", arch.mainEntry, 9);
  if (arch.apiEndpoints?.length) {
    addSubSectionTitle(doc, "API Endpoint Inventory");
    addBulletList(doc, arch.apiEndpoints, 9);
  } else {
    doc.font("Helvetica-Oblique").fontSize(9).fillColor(C.muted);
    doc.text("API endpoint inventory: not proven by static analysis.");
    doc.fillColor(C.white);
  }
  if (arch.dataFlowSummary) {
    addSubSectionTitle(doc, "Data Flow Summary");
    addBodyText(doc, arch.dataFlowSummary);
  }
  if (arch.externalDependencies?.length) {
    addSubSectionTitle(doc, "External Dependencies (sample)");
    addBulletList(doc, arch.externalDependencies, 8);
  }
}

async function renderFlowchartsSection(doc, reportData) {
  doc.addPage();
  resetCursor(doc);
  addSectionTitle(doc, "SECURITY FLOWCHARTS");

  const { flowcharts } = reportData;
  const charts = [
    {
      label: "Workflow Summary Flowchart",
      source: flowcharts.summary,
      mmd: flowcharts.summaryMmd || flowcharts.legacy,
    },
    {
      label: "Technical / Remediation Flowchart",
      source: flowcharts.technical,
      mmd: flowcharts.technicalMmd,
    },
  ];

  for (const chart of charts) {
    addSubSectionTitle(doc, chart.label);
    const source = chart.source || chart.mmd;
    if (!source) {
      doc.font("Helvetica-Oblique").fontSize(9).fillColor(C.amber);
      doc.text("No flowchart data available for this section.");
      doc.fillColor(C.white);
      doc.moveDown(0.4);
      continue;
    }

    const added = await addFlowchartImage(doc, source, chart.label);
    if (!added) {
      doc.font("Helvetica-Bold").fontSize(9).fillColor(C.red);
      doc.text("WARNING: Flowchart rendering failed. Mermaid diagram could not be embedded.");
      doc.fillColor(C.white);
      addBodyText(doc, "Verify @mermaid-js/mermaid-cli (mmdc) is installed.", 8);
    }
    doc.moveDown(0.6);
  }
}

function renderDisclaimerPage(doc, reportData) {
  doc.addPage();
  resetCursor(doc);
  addSectionTitle(doc, "ASSESSMENT METHODOLOGY & DISCLAIMER", 14);
  addBodyText(
    doc,
    "This security assessment was conducted using the AaaS Labs automated orchestration platform with static analysis, dependency scanning, and evidence-based reporting."
  );
  addBodyText(
    doc,
    "IMPORTANT: All findings must be validated through manual verification by qualified security personnel prior to remediation. Automated indicators are not confirmed exploits."
  );
  doc.moveDown(0.5);
  doc.save();
  doc.rect(PAGE_MARGIN, doc.y, doc.page.width - PAGE_MARGIN * 2, 50).fill(C.card);
  doc.strokeColor(C.border).rect(PAGE_MARGIN, doc.y, doc.page.width - PAGE_MARGIN * 2, 50).stroke();
  doc.restore();
  const boxY = doc.y + 12;
  doc.font("Helvetica-Bold").fontSize(10).fillColor(C.cyan);
  doc.text("AaaS Labs — Automated Attack & Security Labs", PAGE_MARGIN + 10, boxY, {
    width: doc.page.width - PAGE_MARGIN * 2 - 20,
    align: "center",
  });
  doc.font("Helvetica").fontSize(8).fillColor(C.muted);
  doc.text("Intelligent Cybersecurity Orchestration Platform", PAGE_MARGIN + 10, boxY + 14, {
    width: doc.page.width - PAGE_MARGIN * 2 - 20,
    align: "center",
  });
  doc.text(
    `Report generated: ${new Date().toLocaleString()} | Report ID: ${reportData.reportId}`,
    PAGE_MARGIN + 10,
    boxY + 26,
    { width: doc.page.width - PAGE_MARGIN * 2 - 20, align: "center" }
  );
  doc.fillColor(C.white);
}

/**
 * Generate PDF from unified reportData (single pipeline — dark theme).
 */
async function generatePdfFromReportData(reportData) {
  await ensureReportsDir();

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const fileName = `${reportData.workflow.id}-${timestamp}.pdf`;
  const absolutePath = path.join(REPORTS_DIR, fileName);

  const doc = new PDFDocument({
    margin: PAGE_MARGIN,
    size: "A4",
    autoFirstPage: false,
    margins: {
      top: PAGE_MARGIN,
      left: PAGE_MARGIN,
      right: PAGE_MARGIN,
      bottom: PAGE_MARGIN + FOOTER_HEIGHT,
    },
  });
  const output = fs.createWriteStream(absolutePath);
  doc.pipe(output);

  installThemedPages(doc);

  doc.addPage();
  resetCursor(doc);
  renderCoverPage(doc, reportData);

  doc.addPage();
  resetCursor(doc);
  renderExecutiveSectionA(doc, reportData);

  renderToolExecutionSection(doc, reportData);
  renderRiskScoringSection(doc, reportData);
  renderTechnicalSectionB(doc, reportData);
  renderOwaspSection(doc, reportData);
  renderSansSection(doc, reportData);
  renderSecretsSection(doc, reportData);
  renderArchitectureSection(doc, reportData);

  await renderFlowchartsSection(doc, reportData);
  renderDisclaimerPage(doc, reportData);

  const pageRange = doc.bufferedPageRange();
  console.log(`[Report] PDF page count: ${pageRange.count}`);

  doc.end();

  await new Promise((resolve, reject) => {
    output.on("finish", resolve);
    output.on("error", reject);
  });

  const stats = await fs.promises.stat(absolutePath);

  console.log(`[Report] Generated PDF size: ${stats.size} bytes (${pageRange.count} pages)`);

  return {
    fileName,
    absolutePath: path.normalize(absolutePath),
    relativePath: path.join("reports", fileName).replace(/\\/g, "/"),
    fileSize: stats.size,
    reportId: reportData.reportId,
  };
}

module.exports = {
  generatePdfFromReportData,
  logPdfAudit,
};
