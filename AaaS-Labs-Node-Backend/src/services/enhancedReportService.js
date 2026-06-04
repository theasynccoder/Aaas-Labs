/**
 * Enhanced Report Generator
 * Generates interview-ready, evidence-based security reports with OWASP/SANS coverage,
 * risk scoring methodology, and technical credibility
 */

const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const {
  calculateRiskScore,
  classifyRiskLevel,
  generateRiskJustification,
  generateOwaspCoverage,
  generateSansCoverage,
  generateExecutiveSummary,
  formatFindingForReport,
  OWASP_TOP_10,
  SANS_TOP_25,
} = require("./findingsService");
const { renderMermaidToImage, convertSvgToPng } = require("../lib/mermaidRenderer");

const REPORTS_DIR = path.join(process.cwd(), "reports");

const ensureReportsDir = async () => {
  await fs.promises.mkdir(REPORTS_DIR, { recursive: true });
};

const addSectionTitle = (doc, title, fontSize = 14) => {
  doc.moveDown(0.8);
  doc.font("Helvetica-Bold").fontSize(fontSize).text(title);
  doc.moveDown(0.3);
  doc.strokeColor("#cccccc").lineWidth(0.5).moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).stroke();
  doc.moveDown(0.3);
};

const addSubSectionTitle = (doc, title) => {
  doc.moveDown(0.5);
  doc.font("Helvetica-Bold").fontSize(12).text(title);
  doc.moveDown(0.2);
};

const addKeyValue = (doc, key, value, fontSize = 10) => {
  doc.font("Helvetica-Bold").fontSize(fontSize).text(key, { continued: true });
  doc.font("Helvetica").fontSize(fontSize).text(`: ${value}`);
};

const addBulletList = (doc, items = [], fontSize = 10) => {
  if (!items || items.length === 0) {
    doc.font("Helvetica-Oblique").fontSize(fontSize).text("None");
    return;
  }
  items.forEach(item => {
    const content = typeof item === "string" ? item : JSON.stringify(item);
    doc.font("Helvetica").fontSize(fontSize).text(`• ${content}`);
  });
};

const addTableHeader = (doc, columns, fontSize = 10) => {
  doc.font("Helvetica-Bold").fontSize(fontSize);
  columns.forEach(col => {
    doc.text(col.title, col.x, doc.y, { width: col.width, continued: true });
  });
  doc.moveDown(0.5);
  doc.strokeColor("#666666").lineWidth(1).moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).stroke();
  doc.moveDown(0.3);
};

/**
 * Generate Executive Summary Section
 */
const generateExecutiveSummarySection = (doc, executiveSummary) => {
  addSectionTitle(doc, "📊 EXECUTIVE SUMMARY", 16);

  const { metrics, findings, riskAssessment } = executiveSummary;

  // Metrics
  addSubSectionTitle(doc, "Scan Metrics");
  addKeyValue(doc, "Files Scanned", metrics.filesScanned);
  addKeyValue(doc, "Dependencies Analyzed", metrics.dependenciesAnalyzed);
  addKeyValue(doc, "Endpoints Discovered", metrics.endpointsIdentified);
  addKeyValue(doc, "Total Findings", metrics.totalFindingsCount);
  doc.moveDown(0.5);

  // Findings Summary
  addSubSectionTitle(doc, "Findings by Severity");
  addKeyValue(doc, "🔴 Critical", findings.critical);
  addKeyValue(doc, "🟠 High", findings.high);
  addKeyValue(doc, "🟡 Medium", findings.medium);
  addKeyValue(doc, "🔵 Low", findings.low);
  doc.moveDown(0.5);

  // Risk Assessment
  addSubSectionTitle(doc, "Risk Assessment");
  addKeyValue(doc, "Overall Risk Score", `${riskAssessment.overallRiskScore}/100`);
  addKeyValue(doc, "Risk Level", riskAssessment.riskLevel);
  
  if (riskAssessment.riskJustification.length > 0) {
    doc.moveDown(0.3);
    doc.font("Helvetica-Bold").fontSize(10).text("Risk Justification:");
    addBulletList(doc, riskAssessment.riskJustification, 9);
  }
  
  doc.moveDown(0.5);
  addKeyValue(doc, "Average Confidence Score", `${riskAssessment.technicalDetails.averageConfidenceScore}%`, 10);
};

/**
 * Generate Risk Scoring Methodology Section
 */
const generateRiskScoringSection = (doc, findings) => {
  addSectionTitle(doc, "📈 RISK SCORING METHODOLOGY");

  doc.font("Helvetica").fontSize(10);
  doc.text("The overall risk score (0-100) is calculated using the following methodology:", { align: "left" });
  
  doc.moveDown(0.3);
  addSubSectionTitle(doc, "Calculation Formula");
  doc.text("Risk Score = (Σ(Severity Weight × CVSS Score) / Number of Findings) × Exposure Factor", { size: 9 });
  
  doc.moveDown(0.3);
  addSubSectionTitle(doc, "Severity Weights");
  doc.text("• CRITICAL: 5.0x weight", { size: 9 });
  doc.text("• HIGH: 4.0x weight", { size: 9 });
  doc.text("• MEDIUM: 2.0x weight", { size: 9 });
  doc.text("• LOW: 1.0x weight", { size: 9 });
  
  doc.moveDown(0.3);
  addSubSectionTitle(doc, "Classification Thresholds");
  doc.text("• 80-100: CRITICAL RISK - Immediate remediation required", { size: 9 });
  doc.text("• 60-79: HIGH RISK - Plan remediation within days", { size: 9 });
  doc.text("• 40-59: MEDIUM RISK - Schedule for upcoming sprint", { size: 9 });
  doc.text("• 20-39: LOW RISK - Document and monitor", { size: 9 });
  doc.text("• 0-19: MINIMAL RISK - No immediate action needed", { size: 9 });
};

/**
 * Generate Evidence-Based Findings Section
 */
const generateFindingsSection = (doc, findings) => {
  if (!findings || findings.length === 0) {
    addSectionTitle(doc, "🔍 FINDINGS");
    doc.font("Helvetica-Oblique").fontSize(10).text("No findings detected during this scan.");
    return;
  }

  addSectionTitle(doc, "🔍 EVIDENCE-BASED FINDINGS", 16);

  findings.forEach((finding, index) => {
    if (doc.y > 700) doc.addPage();

    const formatted = formatFindingForReport(finding);
    
    // Finding Header
    doc.font("Helvetica-Bold").fontSize(12);
    const severityColor = {
      CRITICAL: '#FF0000',
      HIGH: '#FF6600',
      MEDIUM: '#FFAA00',
      LOW: '#0066FF',
    };
    doc.fillColor(severityColor[formatted.severity] || '#000000');
    doc.text(`${index + 1}. ${formatted.title} [${formatted.severity}]`);
    doc.fillColor("#000000");
    
    doc.moveDown(0.2);

    // Core Information
    addKeyValue(doc, "Category", formatted.category, 9);
    addKeyValue(doc, "CVSS Score", `${formatted.cvssScore}/10 (${formatted.cvssDescription})`, 9);
    addKeyValue(doc, "Confidence", `${formatted.confidenceScore}% (${formatted.confidenceDescription})`, 9);
    
    if (formatted.affectedFile) {
      addKeyValue(doc, "Affected File", formatted.affectedFile, 9);
    }
    
    if (formatted.lineNumber) {
      addKeyValue(doc, "Line Number", formatted.lineNumber, 9);
    }
    
    if (formatted.affectedEndpoint) {
      addKeyValue(doc, "Affected Endpoint", formatted.affectedEndpoint, 9);
    }

    doc.moveDown(0.3);

    // Description and Impact
    doc.font("Helvetica-Bold").fontSize(9).text("Description:");
    doc.font("Helvetica").fontSize(9).text(formatted.description);
    doc.moveDown(0.2);

    doc.font("Helvetica-Bold").fontSize(9).text("Impact:");
    doc.font("Helvetica").fontSize(9).text(formatted.impact);
    doc.moveDown(0.2);

    // Detection Source
    doc.font("Helvetica-Bold").fontSize(9).text("Detection Method:");
    doc.font("Helvetica").fontSize(9).text(formatted.detectionSource);
    doc.moveDown(0.2);

    // Technical Evidence
    if (formatted.technicalEvidence && formatted.technicalEvidence.length > 0) {
      doc.font("Helvetica-Bold").fontSize(9).text("Technical Evidence:");
      addBulletList(doc, formatted.technicalEvidence, 9);
      doc.moveDown(0.2);
    }

    // Package Information (for dependency vulnerabilities)
    if (formatted.vulnerablePackage) {
      doc.font("Helvetica-Bold").fontSize(9).text("Vulnerable Package:");
      addKeyValue(doc, "Package", formatted.vulnerablePackage, 8);
      addKeyValue(doc, "Current Version", formatted.currentVersion, 8);
      addKeyValue(doc, "Recommended Version", formatted.recommendedVersion, 8);
      doc.moveDown(0.2);
    }

    // Classifications
    if (formatted.formattedCVEMappings !== 'N/A') {
      doc.font("Helvetica-Bold").fontSize(9).text("CVE IDs:");
      doc.font("Helvetica").fontSize(8).text(formatted.cveIds.join(', '));
      doc.moveDown(0.1);
    }

    if (formatted.formattedCWEMappings !== 'N/A') {
      doc.font("Helvetica-Bold").fontSize(9).text("CWE Mappings:");
      doc.font("Helvetica").fontSize(8).text(formatted.formattedCWEMappings);
      doc.moveDown(0.1);
    }

    if (formatted.formattedOWASPMappings !== 'N/A') {
      doc.font("Helvetica-Bold").fontSize(9).text("OWASP Categories:");
      doc.font("Helvetica").fontSize(8).text(formatted.formattedOWASPMappings);
      doc.moveDown(0.2);
    }

    // Remediation
    if (formatted.remediationSteps && formatted.remediationSteps.length > 0) {
      doc.font("Helvetica-Bold").fontSize(9).text("Remediation Steps:");
      addBulletList(doc, formatted.remediationSteps, 8);
      doc.moveDown(0.2);
    }

    // Interview-Ready Explanation
    if (formatted.interviewExplanation) {
      doc.font("Helvetica-Bold").fontSize(9).text("Why This Finding Exists (Interview Ready):");
      doc.font("Helvetica-Oblique").fontSize(8).text(formatted.interviewExplanation);
      doc.moveDown(0.3);
    }

    doc.strokeColor("#EEEEEE").lineWidth(0.5).moveTo(40, doc.y).lineTo(doc.page.width - 40, doc.y).stroke();
    doc.moveDown(0.3);
  });
};

/**
 * Generate OWASP Top 10 Coverage Section
 */
const generateOwaspCoverageSection = (doc, findings) => {
  addSectionTitle(doc, "🔒 OWASP TOP 10 COVERAGE");

  const coverage = generateOwaspCoverage(findings);
  
  Object.entries(coverage).forEach(([code, data]) => {
    const status = data.status === 'Failed' ? '❌' : '✅';
    const count = data.findingsCount > 0 ? ` (${data.findingsCount} finding${data.findingsCount !== 1 ? 's' : ''})` : '';
    doc.font("Helvetica").fontSize(9);
    doc.text(`${status} ${code}: ${data.name}${count}`);
  });
};

/**
 * Generate SANS Top 25 Coverage Section
 */
const generateSansCoverageSection = (doc, findings) => {
  if (doc.y > 700) doc.addPage();
  
  addSectionTitle(doc, "⚠️  SANS TOP 25 WEAKNESS COVERAGE");

  const coverage = generateSansCoverage(findings);
  
  let displayedCount = 0;
  Object.entries(coverage).forEach(([cwe, data]) => {
    if (displayedCount >= 10) return; // Limit to top 10 for readability
    
    const status = data.status === 'Failed' ? '❌' : '✅';
    const count = data.findingsCount > 0 ? ` (${data.findingsCount})` : '';
    doc.font("Helvetica").fontSize(8);
    doc.text(`${status} ${cwe}: ${data.name}${count}`);
    displayedCount++;
  });

  const uncheckedCount = Object.values(coverage).filter(c => c.status === 'Not Detected').length;
  if (uncheckedCount > 10) {
    doc.font("Helvetica-Oblique").fontSize(8);
    doc.text(`... and ${uncheckedCount - 10} more not detected`);
  }
};

/**
 * Generate Secrets Detection Section
 */
const generateSecretsSection = (doc, secrets = []) => {
  if (!secrets || secrets.length === 0) {
    addSectionTitle(doc, "🔐 SECRETS DETECTION");
    doc.font("Helvetica").fontSize(10).text("No secrets detected in the codebase.");
    return;
  }

  if (doc.y > 700) doc.addPage();

  addSectionTitle(doc, "🔐 SECRETS DETECTION", 14);

  secrets.forEach((secret, index) => {
    doc.font("Helvetica-Bold").fontSize(10).text(`${index + 1}. ${secret.type}`);
    addKeyValue(doc, "File", secret.filePath, 9);
    addKeyValue(doc, "Confidence", `${secret.confidence}%`, 9);
    addKeyValue(doc, "Status", secret.status, 9);
    doc.moveDown(0.2);
  });
};

/**
 * Generate Architecture Analysis Section
 */
const generateArchitectureSection = (doc, architecture = {}) => {
  if (doc.y > 700) doc.addPage();

  addSectionTitle(doc, "🏗️  APPLICATION ARCHITECTURE", 14);

  if (architecture.description) {
    doc.font("Helvetica-Bold").fontSize(9).text("Architecture Description:");
    doc.font("Helvetica").fontSize(9).text(architecture.description);
    doc.moveDown(0.2);
  }

  if (architecture.mainEntry) {
    addKeyValue(doc, "Main Entry Point", architecture.mainEntry, 9);
    doc.moveDown(0.1);
  }

  if (architecture.frameworksDetected && architecture.frameworksDetected.length > 0) {
    doc.font("Helvetica-Bold").fontSize(9).text("Frameworks Detected:");
    addBulletList(doc, architecture.frameworksDetected, 9);
    doc.moveDown(0.2);
  }

  if (architecture.externalDependencies && architecture.externalDependencies.length > 0) {
    doc.font("Helvetica-Bold").fontSize(9).text("External Dependencies:");
    addBulletList(doc, architecture.externalDependencies.slice(0, 10), 8);
    if (architecture.externalDependencies.length > 10) {
      doc.font("Helvetica-Oblique").fontSize(8).text(`... and ${architecture.externalDependencies.length - 10} more`);
    }
    doc.moveDown(0.2);
  }
};

/**
 * Enhanced report generation
 */
/**
 * @deprecated Use reportBuilderService.generateCompleteReport — single PDF per execution.
 */
const generateEnhancedPdfReport = async (params) => {
  console.warn(
    "[enhancedReportService] generateEnhancedPdfReport is deprecated — use reportBuilderService"
  );
  const { generateCompleteReport } = require("./reportBuilderService");
  const { pdfMeta } = await generateCompleteReport({
    workflow: params.workflow,
    execution: params.execution,
    scanPayload: {
      ...params.scanPayload,
      findings: params.findings ?? params.scanPayload?.findings,
      executiveSummary: params.executiveSummary ?? params.scanPayload?.executiveSummary,
      architecture: params.architecture ?? params.scanPayload?.architecture,
      secrets: params.secrets ?? params.scanPayload?.secrets,
      summaryFlowchart: params.flowcharts?.summary ?? params.scanPayload?.summaryFlowchart,
      technicalFlowchart: params.flowcharts?.technical ?? params.scanPayload?.technicalFlowchart,
    },
  });
  return pdfMeta;
};

module.exports = {
  generateEnhancedPdfReport,
  generateExecutiveSummarySection,
  generateRiskScoringSection,
  generateFindingsSection,
  generateOwaspCoverageSection,
  generateSansCoverageSection,
  generateSecretsSection,
  generateArchitectureSection,
};
