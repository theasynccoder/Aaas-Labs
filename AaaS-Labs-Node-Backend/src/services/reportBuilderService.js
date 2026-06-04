/**
 * Report Builder — single source of truth for security reports.
 * Flow: scanPayload → reportData → PDF (once) → email + dashboard use same file.
 */

const fs = require("fs");
const path = require("path");
const {
  createFinding,
  calculateRiskScoreBreakdown,
  generateExecutiveSummary,
  generateOwaspCoverage,
  generateSansCoverage,
  generateSecretsSummary,
  generatePlainLanguageFinding,
  generateInterviewReadyBlock,
} = require("./findingsService");
const { generatePdfFromReportData, logPdfAudit } = require("./unifiedPdfReportGenerator");

const REPORTS_ROOT = path.resolve(process.cwd(), "reports");

const stripCodeFence = (text = "") => {
  const trimmed = String(text).trim();
  return trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
};

const parseLegacyAnalysis = (analysisText) => {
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
      potential_issues: Array.isArray(parsed.potential_issues) ? parsed.potential_issues : [],
      best_practices: Array.isArray(parsed.best_practices) ? parsed.best_practices : [],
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

const normalizeFinding = (raw) => {
  // CRITICAL: Handle already-structured findings from findingsService
  if (raw.id && raw.detectionSource) {
    return {
      ...raw,
      plainLanguage: raw.plainLanguage || generatePlainLanguageFinding(raw),
      interviewReady: raw.interviewReady || generateInterviewReadyBlock(raw),
      ruleId: raw.ruleId || raw.category,
    };
  }

  // CRITICAL: Handle Django scanner format (tool, finding, evidence, severity, etc)
  // Support multiple field name variations from different tools
  const title =
    raw.title ||
    raw.name ||
    raw.finding ||
    raw.message ||
    raw.description?.substring(0, 100) ||
    `${raw.tool || "Scanner"} Finding`;

  const description =
    raw.description ||
    raw.evidence ||
    raw.message ||
    raw.finding ||
    JSON.stringify(raw, null, 2);

  // Validate we have safe strings (never undefined)
  if (!title || !description) {
    console.error(
      "❌ CRITICAL: normalizeFinding created with unsafe title/description",
      { title, description, raw }
    );
  }

  return createFinding({
    title: String(title || "Unknown Finding"),
    severity: (raw.severity || "MEDIUM").toUpperCase(),
    cvssScore: raw.cvssScore || 0,
    confidenceScore: raw.confidenceScore ?? 75,
    description: String(description || "No description available"),
    affectedFile: raw.affectedFile || raw.file || null,
    lineNumber: raw.lineNumber || raw.line || null,
    affectedEndpoint: raw.affectedEndpoint || raw.affectedEndpoints?.[0] || raw.port || null,
    vulnerablePackage: raw.vulnerablePackage || raw.relatedPackage || raw.package || null,
    currentVersion: raw.currentVersion || raw.version || null,
    recommendedVersion: raw.recommendedVersion || null,
    cveIds: raw.cveIds || raw.cve_ids || [],
    cweMappings: raw.cweMappings || raw.cweMapping || raw.cwe_mappings || [],
    owaspMappings: raw.owaspMappings || raw.owaspMapping || raw.owasp_mappings || [],
    detectionSource:
      raw.detectionSource ||
      raw.detectionMethod ||
      raw.tool ||
      raw.scanner ||
      "Scanner Analysis",
    technicalEvidence: raw.technicalEvidence || raw.technical_evidence || [],
    remediationSteps:
      raw.remediationSteps ||
      raw.remediation_steps ||
      raw.recommendation ||
      [],
    impact: raw.impact,
    interviewExplanation: raw.interviewExplanation,
    ruleId: raw.ruleId || raw.category || raw.type || null,
  });
};

const normalizeSecret = (s) => ({
  type: s.type || s.name || "UNKNOWN",
  name: s.name || s.type,
  filePath: s.filePath || s.file,
  lineNumber: s.line || s.lineNumber,
  confidence: s.confidence ?? s.confidenceScore ?? 0,
  status: s.status || "Requires Manual Validation",
  evidence: s.evidence,
});

/**
 * Extract findings from domain scanner results (nmap, gobuster, etc)
 * Converts tool-specific data into standardized findings
 */
function extractDomainScanFindings(scanPayload) {
  const domainFindings = [];

  if (!scanPayload) return domainFindings;

  // --- Tool Status Findings ---
  if (scanPayload.tool_results) {
    Object.entries(scanPayload.tool_results).forEach(([toolName, toolStatus]) => {
      if (toolStatus.status === "skipped") {
        domainFindings.push({
          tool: toolName.charAt(0).toUpperCase() + toolName.slice(1),
          finding: `${toolName} Skipped: ${toolStatus.message || "Tool not applicable for target"}`,
          evidence: toolStatus.message || "Skipped",
          severity: "INFO",
          detectionSource: "Tool Status",
        });
      } else if (toolStatus.status === "failed") {
        domainFindings.push({
          tool: toolName.charAt(0).toUpperCase() + toolName.slice(1),
          finding: `${toolName} Failed: ${toolStatus.message || "Tool execution failed"}`,
          evidence: toolStatus.message || "Failed",
          severity: "INFO",
          detectionSource: "Tool Status",
        });
      }
    });
  }

  // --- Extract Nmap findings ---
  if (scanPayload.nmap_scan?.open_ports) {
    scanPayload.nmap_scan.open_ports.forEach((port) => {
      domainFindings.push({
        tool: "Nmap",
        finding: `Open Port Detected: ${port.port}/${port.protocol} (${port.service || "unknown"})`,
        evidence: `Port ${port.port} is open and running ${port.service || "unknown service"}`,
        severity: "INFO",
        port: port.port,
        service: port.service,
        state: port.state,
      });
    });
  }

  // Handle nmap findings array if present
  if (scanPayload.nmap_scan?.findings) {
    domainFindings.push(...scanPayload.nmap_scan.findings);
  }

  // --- Extract Gobuster findings ---
  if (scanPayload.directories_found && Array.isArray(scanPayload.directories_found)) {
    scanPayload.directories_found.forEach((dir) => {
      domainFindings.push({
        tool: "Gobuster",
        finding: `Directory Discovered: ${dir.path || dir} (HTTP ${dir.status || "unknown"})`,
        evidence: `Path found: ${dir.path || dir}`,
        severity: "INFO",
      });
    });
  }

  if (scanPayload.files_found && Array.isArray(scanPayload.files_found)) {
    scanPayload.files_found.forEach((file) => {
      domainFindings.push({
        tool: "Gobuster",
        finding: `File Discovered: ${file.path || file} (HTTP ${file.status || "unknown"})`,
        evidence: `File found: ${file.path || file}`,
        severity: "INFO",
      });
    });
  }

  // Handle gobuster findings array if present
  if (scanPayload.gobuster_results?.findings) {
    domainFindings.push(...scanPayload.gobuster_results.findings);
  }

  // --- Extract Nikto findings ---
  if (scanPayload.nikto_scan?.findings) {
    domainFindings.push(...scanPayload.nikto_scan.findings);
  }

  // --- Extract SQLMap findings ---
  if (scanPayload.sqlmap_scan?.findings) {
    domainFindings.push(...scanPayload.sqlmap_scan.findings);
  }

  // --- Extract WPScan findings ---
  if (scanPayload.wpscan_results?.findings) {
    domainFindings.push(...scanPayload.wpscan_results.findings);
  }

  return domainFindings;
}

const extractEndpointsFromFindings = (findings = []) => {
  const endpoints = new Set();
  findings.forEach((f) => {
    if (f.affectedEndpoint) endpoints.add(f.affectedEndpoint);
    (f.affectedEndpoints || []).forEach((ep) => endpoints.add(ep));
  });
  return Array.from(endpoints);
};

/**
 * Build unified reportData object from workflow execution output.
 */
function buildReportData({ workflow, execution, scanPayload }) {
  // CRITICAL: Log raw scanner response for debugging
  console.log(
    "[RAW SCANNER RESPONSE]",
    JSON.stringify(
      {
        repository: scanPayload?.repository,
        filesAnalyzed: scanPayload?.filesAnalyzed,
        hasFindings: !!scanPayload?.findings,
        findingsCount: (scanPayload?.findings || []).length,
        findingsSample: (scanPayload?.findings || []).slice(0, 2),
        toolResults: scanPayload?.tool_results,
        hasDomainScanData: {
          hasNmapScan: !!scanPayload?.nmap_scan,
          hasGobusterScan: !!scanPayload?.gobuster_status,
          hasNiktoScan: !!scanPayload?.nikto_scan,
          hasSqlmapScan: !!scanPayload?.sqlmap_scan,
          hasWpscanResults: !!scanPayload?.wpscan_results,
        },
      },
      null,
      2
    )
  );

  const reportId = `${workflow.id}-${Date.now()}`;
  const repository = scanPayload?.repository || "N/A";
  const filesAnalyzed = scanPayload?.filesAnalyzed ?? 0;
  
  // CRITICAL: Log findings before normalization
  const rawFindings = scanPayload?.findings || [];
  console.log(
    `[FINDINGS PROCESSING] Processing ${rawFindings.length} raw findings...`
  );
  if (rawFindings.length > 0) {
    console.log(
      "[SAMPLE RAW FINDING]",
      JSON.stringify(rawFindings[0], null, 2)
    );
  }

  // CRITICAL: Extract findings from domain scanner tools
  const domainScanFindings = extractDomainScanFindings(scanPayload);
  console.log(
    `[DOMAIN SCAN FINDINGS] Extracted ${domainScanFindings.length} findings from domain scanners`
  );

  // Combine findings from different sources
  const allRawFindings = [...rawFindings, ...domainScanFindings];
  console.log(
    `[TOTAL FINDINGS] Combined ${allRawFindings.length} findings (${rawFindings.length} from findings array + ${domainScanFindings.length} from domain tools)`
  );

  const findings = allRawFindings.map(normalizeFinding);
  
  console.log(
    `[FINDINGS PROCESSED] ${findings.length} findings normalized successfully`
  );

  const secrets = (scanPayload?.secrets || []).map(normalizeSecret);
  const exposureLevel = scanPayload?.exposureLevel || "internet-exposed";

  const riskBreakdown = calculateRiskScoreBreakdown(findings, { exposureLevel });
  const executiveSummary = scanPayload?.executiveSummary ||
    generateExecutiveSummary({
      totalFilesScanned: filesAnalyzed,
      totalDependenciesScanned:
        scanPayload?.dependencyCount ??
        scanPayload?.codebaseMetrics?.estimatedDependencies ??
        0,
      totalEndpointsDiscovered:
        scanPayload?.endpointCount ?? extractEndpointsFromFindings(findings).length,
      findings,
      scanContext: { exposureLevel },
    });

  if (!executiveSummary.riskAssessment.riskBreakdown) {
    executiveSummary.riskAssessment.riskBreakdown = riskBreakdown;
    executiveSummary.riskAssessment.overallRiskScore = riskBreakdown.finalScore;
    executiveSummary.riskAssessment.riskLevel = riskBreakdown.classification;
  }

  const architecture = scanPayload?.architecture || {};
  const provenEndpoints = extractEndpointsFromFindings(findings);
  const architectureSection = {
    frameworksDetected: architecture.frameworksDetected || [],
    mainEntry: architecture.mainEntry || null,
    externalDependencies: (architecture.externalDependencies || []).slice(0, 20),
    apiEndpoints: provenEndpoints.length > 0 ? provenEndpoints : null,
    routeMapping: provenEndpoints.length > 0
      ? provenEndpoints.map((ep) => ({ route: ep, source: "Static route detection" }))
      : null,
    authenticationFlow: architecture.authenticationFlow || null,
    dataFlowSummary:
      provenEndpoints.length > 0
        ? `${provenEndpoints.length} HTTP route(s) detected via static analysis. Full data-flow tracing was not performed.`
        : null,
    description: architecture.description || null,
    provenOnly: true,
  };

  // Tool Execution Summary for Domain Scans
  const toolExecutionSummary = scanPayload?.tool_results
    ? {
        scanType: "Domain Scan",
        targetUrl: scanPayload?.target_url || scanPayload?.repository,
        tools: Object.entries(scanPayload.tool_results).map(([name, status]) => ({
          name: name.charAt(0).toUpperCase() + name.slice(1),
          status: status.status,
          duration: status.duration_seconds || 0,
          message: status.message || "",
          completedAt: status.completed_at || "",
        })),
        nmapPorts: scanPayload?.nmap_scan?.open_ports?.length || 0,
        gobusterDirectories: scanPayload?.directories_found?.length || 0,
        gobusterFiles: scanPayload?.files_found?.length || 0,
      }
    : null;

  return {
    reportId,
    workflow: { id: workflow.id, name: workflow.name },
    execution: {
      runType: execution?.runType || "manual",
      executedAt: execution?.executedAt || new Date().toISOString(),
      status: execution?.status || "success",
    },
    repository,
    filesAnalyzed,
    findings,
    secrets,
    secretsSummary: generateSecretsSummary(secrets),
    executiveSummary,
    plainLanguageFindings: findings.map((f) => ({
      id: f.id,
      title: f.title,
      severity: f.severity,
      ...generatePlainLanguageFinding(f),
    })),
    riskScoring: riskBreakdown,
    owaspCoverage: generateOwaspCoverage(findings, {
      checkedCategories: scanPayload?.checkedOwaspCategories,
    }),
    sansCoverage: generateSansCoverage(findings),
    architecture: architectureSection,
    toolExecutionSummary,
    flowcharts: {
      summary: scanPayload?.summaryFlowchart || null,
      technical: scanPayload?.technicalFlowchart || null,
      legacy: scanPayload?.flowchart || null,
      summaryMmd: scanPayload?.summaryMmd || null,
      technicalMmd: scanPayload?.technicalMmd || null,
    },
    legacyAnalysis: parseLegacyAnalysis(scanPayload?.analysis),
    hasEnhancedFindings: findings.length > 0,
    downloadBaseUrl: process.env.REPORT_DOWNLOAD_BASE_URL || "",
  };
}

/**
 * Generate reportData + PDF once. All consumers must use returned pdfMeta.
 */
async function generateCompleteReport({ workflow, execution, scanPayload }) {
  const reportData = buildReportData({ workflow, execution, scanPayload });

  const pdfMeta = await generatePdfFromReportData(reportData);

  const stats = await fs.promises.stat(pdfMeta.absolutePath).catch(() => null);
  pdfMeta.fileSize = stats?.size ?? 0;
  pdfMeta.reportId = reportData.reportId;

  logPdfAudit("Generated PDF Path", pdfMeta);

  const canonicalPath = path.normalize(pdfMeta.absolutePath);
  logPdfPathSuite({
    generated: canonicalPath,
    email: canonicalPath,
    download: canonicalPath,
    preview: canonicalPath,
    reportId: pdfMeta.reportId,
  });

  return { reportData, pdfMeta };
}

/**
 * Resolve the single canonical PDF file for a workflow (no regeneration).
 */
function resolveStoredReportPdf(workflow) {
  if (!workflow) return null;

  const candidates = [
    workflow.lastReportPdfAbsolutePath,
    workflow.lastRunPayload?.reportMeta?.absolutePath,
    workflow.lastReportPdfPath
      ? path.resolve(process.cwd(), String(workflow.lastReportPdfPath).replace(/^\/+/, ""))
      : null,
  ].filter(Boolean);

  for (const candidate of candidates) {
    const absolutePath = path.normalize(path.resolve(candidate));
    if (!absolutePath.startsWith(REPORTS_ROOT)) {
      continue;
    }
    if (fs.existsSync(absolutePath)) {
      return absolutePath;
    }
  }

  return null;
}

/**
 * Persist PDF location on workflow before email/download (single source of truth).
 */
function applyReportPdfToWorkflow(workflow, pdfMeta, reportData) {
  const absolutePath = path.normalize(pdfMeta.absolutePath);
  workflow.lastReportPdfPath = pdfMeta.relativePath;
  workflow.lastReportPdfAbsolutePath = absolutePath;
  workflow.lastReportId = pdfMeta.reportId || reportData?.reportId;
  workflow.lastRunPayload = {
    ...(workflow.lastRunPayload || {}),
    reportId: reportData?.reportId,
    reportMeta: {
      reportId: pdfMeta.reportId,
      fileName: pdfMeta.fileName,
      relativePath: pdfMeta.relativePath,
      absolutePath,
      fileSize: pdfMeta.fileSize,
    },
  };
  return absolutePath;
}

function logPdfPathSuite({ generated, email, download, preview, reportId }) {
  console.log("[Report] ═══ PDF PATH CONSISTENCY CHECK ═══");
  console.log(`[Report] Report ID:          ${reportId || "N/A"}`);
  console.log(`[Report] Generated PDF Path: ${generated || "MISSING"}`);
  console.log(`[Report] Email PDF Path:     ${email || "MISSING"}`);
  console.log(`[Report] Download PDF Path:  ${download || "MISSING"}`);
  console.log(`[Report] Preview PDF Path:   ${preview || "MISSING"}`);

  const paths = [generated, email, download, preview].filter(Boolean);
  const unique = new Set(paths);
  const identical = paths.length >= 2 && unique.size === 1;
  console.log(`[Report] All paths identical: ${identical ? "YES ✓" : "NO ✗ MISMATCH"}`);
  if (!identical && unique.size > 1) {
    console.error("[Report] CRITICAL: Multiple PDF paths detected — must use one file only.");
  }
}

function formatMinimalEmailBody({ workflow, reportData, pdfMeta }) {
  const risk = reportData.executiveSummary?.riskAssessment || {};
  const metrics = reportData.executiveSummary?.metrics || {};
  const downloadHint = reportData.downloadBaseUrl
    ? `${reportData.downloadBaseUrl}/workflows/${workflow.id}/report/download`
    : `(Use dashboard download for workflow "${workflow.name}")`;

  return [
    "AaaS Labs Security Report",
    "",
    `Report ID: ${reportData.reportId}`,
    `Scan Target: ${reportData.repository}`,
    `Risk Rating: ${risk.riskLevel || "N/A"} (${risk.overallRiskScore ?? 0}/100)`,
    "",
    `Files Scanned: ${metrics.filesScanned ?? "N/A"}`,
    `Dependencies Analyzed: ${metrics.dependenciesAnalyzed ?? "N/A"}`,
    `Endpoints Identified: ${metrics.endpointsIdentified ?? "N/A"}`,
    "",
    `Download Link: ${downloadHint}`,
    "",
    "The full security assessment PDF is attached to this email.",
    "",
    `Attachment: ${pdfMeta.fileName} (${pdfMeta.fileSize} bytes)`,
  ].join("\n");
}

function verifyPdfExists(pdfMeta) {
  if (!pdfMeta?.absolutePath) {
    throw new Error("PDF metadata missing absolute path");
  }
  if (!fs.existsSync(pdfMeta.absolutePath)) {
    throw new Error(`PDF file not found at ${pdfMeta.absolutePath}`);
  }
  const stats = fs.statSync(pdfMeta.absolutePath);
  if (stats.size === 0) {
    throw new Error("PDF file is empty");
  }
  return stats;
}

module.exports = {
  buildReportData,
  generateCompleteReport,
  formatMinimalEmailBody,
  verifyPdfExists,
  logPdfAudit,
  logPdfPathSuite,
  resolveStoredReportPdf,
  applyReportPdfToWorkflow,
  REPORTS_ROOT,
};
