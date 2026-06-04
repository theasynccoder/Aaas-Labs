const axios = require("axios");
const cron = require("node-cron");
const nodemailer = require("nodemailer");

const Workflow = require("../models/Workflow");
const User = require("../models/User");
const { fetchRepoContents } = require("./githubService");
const analysisService = require("./analysisService");
const flowChartService = require("./flowChartService");
const {
  createFinding,
  calculateRiskScoreBreakdown,
  generateExecutiveSummary,
} = require("./findingsService");
const { performEvidenceBasedAnalysis } = require("./enhancedAnalysisService");
const {
  detectRateLimiting,
  scanForSecrets,
  scanForInjectionVulnerabilities,
} = require("./staticAnalysisService");
const { scanAllDependencies } = require("./vulnerabilityDatabase");
const {
  generateCompleteReport,
  formatMinimalEmailBody,
  verifyPdfExists,
  logPdfAudit,
  logPdfPathSuite,
  applyReportPdfToWorkflow,
  resolveStoredReportPdf,
} = require("./reportBuilderService");
const {
  DJANGO_SCANNER_URL,
  ensureScannerReachable,
  axiosIpv4Config,
} = require("./scannerHealthService");

const SLACK_WEBHOOK_URL = process.env.SLACK_WEBHOOK_URL;
const DOMAIN_SCAN_TIMEOUT_MS = Number(process.env.DOMAIN_SCAN_TIMEOUT_MS || "720000");
const NODE_DISPATCH_TIMEOUT_MS = Number(process.env.NODE_DISPATCH_TIMEOUT_MS || "20000");
const GITHUB_API_TIMEOUT_MS = Number(process.env.GITHUB_API_TIMEOUT_MS || "15000");
const SLACK_API_TIMEOUT_MS = Number(process.env.SLACK_API_TIMEOUT_MS || "15000");

const scheduledJobs = new Map();

const FREQUENCY_TO_CRON = {
  "2hr": "0 */2 * * *",
  "4hr": "0 */4 * * *",
  "6hr": "0 */6 * * *",
  "12hr": "0 */12 * * *",
  "1 day": "0 0 * * *",
};

const getNodeByType = (workflow, nodeType) =>
  (workflow.nodes || []).find((node) => node.type === nodeType);

const hasNodeType = (workflow, ...types) =>
  (workflow.nodes || []).some((node) => types.includes(node.type));

const getTriggerNode = (workflow) => getNodeByType(workflow, "trigger");

const parseGithubRepoFromUrl = (url = "") => {
  const trimmed = url.trim();
  const match = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/i
  );

  if (!match) {
    throw new Error(
      "Trigger source URL must be a valid GitHub repository URL (https://github.com/<owner>/<repo>)."
    );
  }

  return {
    owner: match[1],
    repo: match[2],
  };
};

const createSmtpTransporter = () => {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  console.log(`[SMTP] Config check: host=${host || "MISSING"}, port=${port}, user=${user || "MISSING"}, pass=${pass ? "***SET***" : "MISSING"}`);

  if (!host || !port || !user || !pass) {
    const missing = [];
    if (!host) missing.push("SMTP_HOST");
    if (!user) missing.push("SMTP_USER");
    if (!pass) missing.push("SMTP_PASS");
    console.error(`[SMTP] ❌ Missing environment variables: ${missing.join(", ")}`);
    return null;
  }

  console.log(`[SMTP] ✅ Creating transporter: ${user} → ${host}:${port} (secure=${port === 465})`);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
};

/**
 * Verify SMTP connection at startup — logs success/failure immediately
 * so you know if Gmail auth works before running any workflow.
 */
const verifySmtpConnection = async () => {
  const transporter = createSmtpTransporter();
  if (!transporter) {
    console.warn("[SMTP] ⚠️  Skipping SMTP verification — config incomplete. Email dispatch will fail.");
    return false;
  }

  try {
    await transporter.verify();
    console.log("[SMTP] ✅ SMTP connection verified successfully! Emails will work.");
    return true;
  } catch (error) {
    console.error("[SMTP] ❌ SMTP verification FAILED:", error.message);
    if (error.message.includes("Invalid login") || error.message.includes("535")) {
      console.error("[SMTP] 💡 FIX: Your Gmail App Password is incorrect or expired.");
      console.error("[SMTP]     Go to https://myaccount.google.com/apppasswords to generate a new one.");
      console.error("[SMTP]     Make sure 2-Step Verification is ON for your Google account.");
    } else if (error.message.includes("ECONNREFUSED") || error.message.includes("ETIMEDOUT")) {
      console.error("[SMTP] 💡 FIX: Cannot reach smtp.gmail.com — check your internet or firewall.");
    } else if (error.message.includes("self signed certificate") || error.message.includes("STARTTLS")) {
      console.error("[SMTP] 💡 FIX: TLS/SSL issue. Try setting SMTP_PORT=465 in .env for SSL mode.");
    }
    return false;
  }
};

const sendEmailReport = async (
  workflow,
  execution,
  recipientEmail,
  reportBundle,
  includeAttachment = true
) => {
  console.log(`[Email] 📧 Preparing email report for workflow "${workflow.name}"`);
  console.log(`[Email]    Recipient: ${recipientEmail}`);
  console.log(`[Email]    Include PDF Attachment: ${includeAttachment}`);

  const transporter = createSmtpTransporter();
  if (!transporter) {
    throw new Error(
      "SMTP configuration missing. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in .env"
    );
  }

  const { reportData, pdfMeta } = reportBundle;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const mailOptions = {
    from,
    to: recipientEmail,
    subject: `AaaS Security Report: ${workflow.name} [${reportData.reportId}]`,
    text: formatMinimalEmailBody({ workflow, reportData, pdfMeta }),
    attachments: [],
  };

  if (includeAttachment) {
    const storedPath = resolveStoredReportPdf(workflow) || pdfMeta.absolutePath;
    const emailPdfMeta = {
      ...pdfMeta,
      absolutePath: storedPath,
    };

    console.log(`[Email]    Attaching pre-generated PDF (single source of truth)...`);
    const stats = verifyPdfExists(emailPdfMeta);
    emailPdfMeta.fileSize = stats.size;

    console.log(`[Report] Email PDF Path: ${storedPath}`);
    logPdfAudit("Email PDF Path", emailPdfMeta);

    mailOptions.attachments.push({
      filename: emailPdfMeta.fileName,
      path: storedPath,
      contentType: "application/pdf",
    });
    console.log(`[Email]    PDF attached: ${emailPdfMeta.fileName} (${emailPdfMeta.fileSize} bytes)`);

    logPdfPathSuite({
      generated: pdfMeta.absolutePath,
      email: storedPath,
      download: storedPath,
      preview: storedPath,
      reportId: pdfMeta.reportId,
    });
  }

  console.log(`[Email]    From: ${from}`);
  console.log(`[Email]    Subject: ${mailOptions.subject}`);

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`[Email] ✅ Email sent successfully!`);
    console.log(`[Email]    Message ID: ${info.messageId}`);
    console.log(`[Email]    Response: ${info.response}`);
    return info;
  } catch (error) {
    console.error(`[Email] ❌ Email send FAILED:`, error.message);
    if (error.responseCode) {
      console.error(`[Email]    SMTP Response Code: ${error.responseCode}`);
    }
    if (error.responseCode === 535) {
      console.error(`[Email] 💡 FIX: Gmail authentication failed. Check SMTP_USER and SMTP_PASS in .env`);
      console.error(`[Email]     Generate a new App Password at: https://myaccount.google.com/apppasswords`);
    }
    throw error;
  }
};

const sendSlackReport = async (workflow, execution, channel, scanPayload) => {
  if (!SLACK_WEBHOOK_URL) {
    throw new Error("SLACK_WEBHOOK_URL missing in environment variables");
  }

  const summary =
    typeof scanPayload === "string"
      ? scanPayload
      : JSON.stringify(scanPayload, null, 2);

  await axios.post(
    SLACK_WEBHOOK_URL,
    {
      text: `*AaaS Workflow Report*\nWorkflow: ${workflow.name}\nStatus: ${execution.status}\nChannel: ${
        channel || "default"
      }\n\n${summary.slice(0, 3000)}`,
    },
    {
      timeout: SLACK_API_TIMEOUT_MS,
    }
  );
};

const createGithubIssue = async (workflow, execution, owner, repo, token, scanPayload) => {
  if (!token) {
    throw new Error("GitHub token unavailable for issue creation");
  }

  const summary =
    typeof scanPayload === "string"
      ? scanPayload
      : JSON.stringify(scanPayload, null, 2);

  const title = `Security workflow report: ${workflow.name}`;
  const body = [
    `Workflow: ${workflow.name}`,
    `Status: ${execution.status}`,
    `Run type: ${execution.runType}`,
    `Executed at: ${new Date(execution.executedAt).toISOString()}`,
    "",
    "### Scan Summary",
    "```json",
    summary.slice(0, 6000),
    "```",
  ].join("\n");

  const response = await axios.post(
    `https://api.github.com/repos/${encodeURIComponent(
      owner
    )}/${encodeURIComponent(repo)}/issues`,
    { title, body },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github.v3+json",
      },
      timeout: GITHUB_API_TIMEOUT_MS,
    }
  );

  return {
    number: response.data?.number,
    htmlUrl: response.data?.html_url,
    state: response.data?.state,
  };
};

const withTimeout = async (promiseFactory, timeoutMs, label) => {
  let timeoutHandle;

  try {
    const timeoutPromise = new Promise((_, reject) => {
      timeoutHandle = setTimeout(() => {
        reject(new Error(`${label} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    return await Promise.race([promiseFactory(), timeoutPromise]);
  } finally {
    clearTimeout(timeoutHandle);
  }
};

const createDomainFallbackPayload = (workflow, triggerNode, reason) => {
  const sourceUrl = triggerNode.data?.sourceUrl || "N/A";
  const scannerNodes = ["gobuster", "nmap", "sqlmap", "wpscan", "nikto", "nkito"].filter(
    (type) => hasNodeType(workflow, type)
  );

  return {
    repository: sourceUrl,
    filesAnalyzed: "N/A",
    scanner: "Domain Security Scanner",
    status: "fallback",
    error: reason,
    executedScanners: scannerNodes,
    analysis: JSON.stringify(
      {
        summary:
          "Domain scanner did not finish in time or was unreachable. Generated fallback report so workflow can complete and PDF can be downloaded.",
        key_features: [
          `Target URL: ${sourceUrl}`,
          `Selected scanners: ${scannerNodes.length ? scannerNodes.join(", ") : "none"}`,
          "Workflow execution completed with resilient fallback",
        ],
        potential_issues: [
          reason,
          "Verify Django scanner backend is reachable and tool binaries are installed",
        ],
        best_practices: [
          "Set a realistic DOMAIN_SCAN_TIMEOUT_MS in environment",
          "Retry the workflow after scanner service health check",
        ],
      },
      null,
      2
    ),
    flowchart: `flowchart TD\nA[Manual Run Triggered] --> B[Domain Scanner Started]\nB --> C{Scanner Completed?}\nC -->|No| D[Fallback Report Generated]\nC -->|Yes| E[Use Scanner Results]\nD --> F[Generate PDF]\nE --> F[Generate PDF]`,
  };
};

const runDomainWorkflow = async (workflow, triggerNode) => {
  const runNikto = hasNodeType(workflow, "nikto", "nkito");
  const runNmap = Boolean(getNodeByType(workflow, "nmap"));
  const sqlmapNode = getNodeByType(workflow, "sqlmap");
  const runSqlmap = Boolean(sqlmapNode);
  const runWpscan = Boolean(getNodeByType(workflow, "wpscan"));
  const sourceUrl = triggerNode.data?.sourceUrl;
  const sqlmapTargetUrl = sqlmapNode?.data?.config?.targetUrl || sourceUrl;

  if (!sourceUrl) {
    throw new Error("Trigger source URL is missing for Domain workflow");
  }

  const payload = {
    url: sourceUrl,
    run_nikto: runNikto,
    run_nmap: runNmap,
    run_sqlmap: runSqlmap,
    run_wpscan: runWpscan,
    ...(runSqlmap && sqlmapTargetUrl ? { test_url: sqlmapTargetUrl } : {}),
  };

  console.log(`[workflow:${workflow.id}] starting domain scan with timeout ${DOMAIN_SCAN_TIMEOUT_MS}ms`, {
    url: sourceUrl,
    scannerUrl: DJANGO_SCANNER_URL,
    run_nikto: runNikto,
    run_nmap: runNmap,
    run_sqlmap: runSqlmap,
    run_wpscan: runWpscan,
  });

  await ensureScannerReachable(`[workflow:${workflow.id}]`);

  try {
    const response = await axios.post(DJANGO_SCANNER_URL, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: DOMAIN_SCAN_TIMEOUT_MS,
      ...axiosIpv4Config,
    });

    return response.data;
  } catch (error) {
    const connectionLost =
      error.code === "ECONNREFUSED" ||
      error.code === "ENOTFOUND" ||
      error.code === "EHOSTUNREACH";

    if (connectionLost) {
      console.error(`[workflow:${workflow.id}] Django scanner connection lost during scan:`, error.message);
      throw new Error(
        `Django scanner connection lost during scan (${DJANGO_SCANNER_URL}): ${error.message}. ` +
          "Scanner reachable: NO — verify the Django service is still running."
      );
    }

    console.error(`[workflow:${workflow.id}] domain scanner failed, using fallback payload:`, error);
    const reason = error.response?.data?.error || error.message || "Domain scanner failed";
    return createDomainFallbackPayload(workflow, triggerNode, reason);
  }
};

const runGithubWorkflow = async (workflow, triggerNode) => {
  const user = await User.findById(workflow.ownerId).lean();
  if (!user || !user.accessToken) {
    throw new Error("GitHub access token missing for workflow owner");
  }

  const { owner, repo } = parseGithubRepoFromUrl(triggerNode.data?.sourceUrl || "");
  const files = await fetchRepoContents(owner, repo, "", user.accessToken);

  const codeFiles = files
    .filter((f) => f.content && typeof f.content === "string")
    .map((f) => ({ path: f.path, content: f.content }));

  let analysis;
  let findings = [];
  let evidenceAnalysis = {};
  let secrets = [];

  // Static analysis + dependency scan (evidence-based, no AI)
  const staticFindings = [
    ...detectRateLimiting(codeFiles),
    ...scanForInjectionVulnerabilities(codeFiles),
    ...scanAllDependencies(codeFiles),
  ].map((f) =>
    createFinding({
      title: f.title,
      severity: f.severity || "MEDIUM",
      cvssScore: f.cvssScore || 0,
      confidenceScore: f.confidenceScore ?? 90,
      description: f.description,
      affectedFile: f.affectedFile,
      lineNumber: f.lineNumber,
      affectedEndpoint: f.affectedEndpoint || f.affectedEndpoints?.[0],
      vulnerablePackage: f.vulnerablePackage,
      currentVersion: f.currentVersion,
      recommendedVersion: f.recommendedVersion,
      cveIds: f.cveIds || [],
      cweMappings: f.cweMappings || [],
      owaspMappings: f.owaspMappings || [],
      detectionSource: f.detectionSource || "Static Analysis",
      technicalEvidence: f.technicalEvidence || [],
      remediationSteps: f.remediationSteps || [],
      impact: f.impact,
      ruleId: f.category || "static-rule",
    })
  );

  const staticSecrets = scanForSecrets(codeFiles).map((s) => ({
    type: s.type,
    name: s.name,
    filePath: s.file,
    lineNumber: s.line,
    confidence: s.confidenceScore,
    status: "Requires Manual Validation",
    evidence: s.evidence,
  }));

  try {
    evidenceAnalysis = await performEvidenceBasedAnalysis(codeFiles, `${owner}/${repo}`);

    const aiFindings = (evidenceAnalysis.findings || []).map((f) =>
      createFinding({
        title: f.title,
        severity: f.severity || "MEDIUM",
        cvssScore: f.cvssScore || 0,
        confidenceScore: f.confidenceScore || 75,
        description: f.description,
        affectedFile: f.affectedFile,
        lineNumber: f.lineNumber,
        affectedEndpoint: f.affectedEndpoint,
        vulnerablePackage: f.relatedPackage,
        currentVersion: f.currentVersion,
        recommendedVersion: f.recommendedVersion,
        cveIds: f.cveIds || [],
        cweMappings: f.cweMapping || [],
        owaspMappings: f.owaspMapping || [],
        detectionSource:
          f.detectionMethod === "AI Inference" ? "AI Inference" : f.detectionMethod || "Pattern Matching",
        technicalEvidence: f.technicalEvidence || [],
        remediationSteps: f.remediationSteps || [],
        impact: f.impact,
        interviewExplanation: f.interviewExplanation,
        ruleId: f.category || "ai-analysis",
      })
    );

    findings = mergeFindings(staticFindings, aiFindings);
    secrets = mergeSecrets(staticSecrets, evidenceAnalysis.secrets || []);

    // Format for legacy compatibility
    analysis = JSON.stringify({
      summary: evidenceAnalysis.findings?.[0]?.description || "Security analysis completed",
      key_features: evidenceAnalysis.architecture?.frameworksDetected || [],
      potential_issues: findings.map(f => ({
        title: f.title,
        severity: f.severity,
        finding_id: f.id,
        description: f.description,
        remediation: f.remediationSteps?.[0] || 'Review documentation',
      })),
      best_practices: evidenceAnalysis.codebaseMetrics?.detectedLanguages || [],
    });
  } catch (error) {
    console.error("Enhanced analysis failed, using static analysis only:", error.message);
    findings = staticFindings;
    secrets = staticSecrets;

    // Fallback to legacy analysis
    try {
      const analysisText = await analysisService.getQueryAboutCode(
        files,
        "Perform a security-focused repository analysis. Highlight OWASP and SANS related findings."
      );
      analysis = analysisText;
    } catch (fallbackError) {
      analysis = JSON.stringify(
        {
          summary: "Analysis service temporarily unavailable. Fallback report generated.",
          key_features: ["Repository content fetched successfully"],
          potential_issues: ["AI vulnerability analysis could not complete"],
          best_practices: ["Retry workflow execution for full analysis"],
        },
        null,
        2
      );
    }
  }

  let flowcharts = {};
  if (getNodeByType(workflow, "flow-chart")) {
    try {
      console.log(`[workflow:${workflow.id}] Generating dual flowcharts...`);
      const analysisForFlowchart =
        typeof analysis === "string" ? analysis : JSON.stringify(analysis, null, 2);
      flowcharts = await flowChartService.renderAndSaveFlowcharts(
        analysisForFlowchart,
        workflow.id,
        workflow.name
      );
    } catch (flowchartError) {
      console.error(`[workflow:${workflow.id}] Flowchart generation failed:`, flowchartError.message);
      // Fallback Mermaid code for legacy flowchart field
      flowcharts.flowchart = `flowchart TD
  A["Analysis Complete"] --> B["Security Review"]
  B --> C{"Issues Found?"}
  C -->|Yes| D["Review Recommendations"]
  C -->|No| E["Code Appears Secure"]`;
    }
  }

  const dependencyCount =
    evidenceAnalysis.codebaseMetrics?.estimatedDependencies ||
    staticFindings.filter((f) => f.vulnerablePackage).length;

  const riskBreakdown = calculateRiskScoreBreakdown(findings, {
    exposureLevel: "internet-exposed",
  });

  return {
    repository: `${owner}/${repo}`,
    filesAnalyzed: files.length,
    analysis,
    flowchart: flowcharts.flowchart || flowcharts.summaryMmd || null,
    summaryFlowchart: flowcharts.summaryPng || flowcharts.summary || null,
    technicalFlowchart: flowcharts.technicalPng || flowcharts.technical || null,
    summaryMmd: flowcharts.summaryMmd || null,
    technicalMmd: flowcharts.technicalMmd || null,
    findings,
    architecture: evidenceAnalysis.architecture || undefined,
    secrets,
    dependencyCount,
    exposureLevel: "internet-exposed",
    riskScore: riskBreakdown.finalScore,
    riskLevel: riskBreakdown.classification,
    executiveSummary:
      findings.length > 0
        ? generateExecutiveSummary({
            totalFilesScanned: files.length,
            totalDependenciesScanned: dependencyCount,
            totalEndpointsDiscovered: findings.filter((f) => f.affectedEndpoint).length,
            findings,
            scanContext: { exposureLevel: "internet-exposed" },
          })
        : undefined,
  };
};

const mergeFindings = (staticList, aiList) => {
  const seen = new Set();
  const merged = [];
  [...staticList, ...aiList].forEach((f) => {
    const key = `${f.title}|${f.affectedFile}|${f.lineNumber}|${f.vulnerablePackage}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(f);
    }
  });
  return merged;
};

const mergeSecrets = (staticList, aiList) => {
  const seen = new Set();
  const merged = [];
  [...staticList, ...aiList].forEach((s) => {
    const key = `${s.type}|${s.filePath}|${s.lineNumber}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(s);
    }
  });
  return merged;
};



const dispatchReportNodes = async (workflow, execution, reportBundle) => {
  const results = [];

  for (const node of workflow.nodes || []) {
    try {
      if (node.type === "email") {
        const recipient = node.data?.config?.recipientEmail;
        const reportAttachment = node.data?.config?.reportAttachment !== false; // Default to true
        if (!recipient) {
          throw new Error("Email node has no recipient configured");
        }
        if (reportAttachment && !reportBundle?.pdfMeta) {
          throw new Error("PDF report not available — cannot send email without attachment");
        }
        await withTimeout(
          () => sendEmailReport(workflow, execution, recipient, reportBundle, reportAttachment),
          NODE_DISPATCH_TIMEOUT_MS,
          "Email report dispatch"
        );
        console.log(`[workflow:${workflow.id}] email report sent to ${recipient}`);
        results.push({ nodeType: "email", status: "sent", target: recipient });
      }

      if (node.type === "slack") {
        const channel = node.data?.config?.channelName || "";
        await withTimeout(
          () => sendSlackReport(workflow, execution, channel, reportBundle?.reportData || reportBundle),
          NODE_DISPATCH_TIMEOUT_MS,
          "Slack report dispatch"
        );
        console.log(`[workflow:${workflow.id}] slack report sent to ${channel || "default"}`);
        results.push({ nodeType: "slack", status: "sent", target: channel || "default" });
      }

      if (node.type === "github-issue") {
        const user = await User.findById(workflow.ownerId).lean();
        const repo = node.data?.config?.repositoryName;
        if (!repo || !workflow.ownerUsername) {
          throw new Error("GitHub issue node missing repo or owner username");
        }

        const issueInfo = await withTimeout(
          () =>
            createGithubIssue(
              workflow,
              execution,
              workflow.ownerUsername,
              repo,
              user?.accessToken,
              reportBundle?.reportData || reportBundle
            ),
          NODE_DISPATCH_TIMEOUT_MS,
          "GitHub issue dispatch"
        );

        console.log(
          `[workflow:${workflow.id}] github issue created: ${issueInfo.htmlUrl || "(no URL returned)"}`
        );

        results.push({
          nodeType: "github-issue",
          status: "sent",
          target: `${workflow.ownerUsername}/${repo}`,
          issueNumber: issueInfo.number,
          issueUrl: issueInfo.htmlUrl,
          issueState: issueInfo.state,
        });
      }
    } catch (error) {
      results.push({
        nodeType: node.type,
        status: "failed",
        error: error.message,
      });
    }
  }

  return results;
};

const computeNextRunAt = (frequency) => {
  const now = new Date();
  const next = new Date(now);

  if (frequency === "2hr") next.setHours(now.getHours() + 2);
  else if (frequency === "4hr") next.setHours(now.getHours() + 4);
  else if (frequency === "6hr") next.setHours(now.getHours() + 6);
  else if (frequency === "12hr") next.setHours(now.getHours() + 12);
  else next.setDate(now.getDate() + 1);

  return next;
};

const executeWorkflow = async (workflowId, runType = "manual") => {
  const startTime = Date.now();
  console.log(`\n${'='.repeat(70)}`);
  console.log(`[Workflow] 🚀 STARTING EXECUTION`);
  console.log(`[Workflow]    ID: ${workflowId}`);
  console.log(`[Workflow]    Run type: ${runType}`);
  console.log(`[Workflow]    Time: ${new Date().toISOString()}`);
  console.log(`${'='.repeat(70)}`);

  const workflow = await Workflow.findOne({ id: workflowId });
  if (!workflow) {
    console.error(`[Workflow] ❌ Workflow not found in database: ${workflowId}`);
    throw new Error("Workflow not found");
  }
  console.log(`[Workflow] ✅ Found workflow: "${workflow.name}" (${workflow.nodes?.length || 0} nodes, ${workflow.edges?.length || 0} edges)`);

  const triggerNode = getTriggerNode(workflow);
  if (!triggerNode) {
    console.error(`[Workflow] ❌ No trigger node found. Nodes present: ${(workflow.nodes || []).map(n => n.type).join(", ")}`);
    throw new Error("Trigger node is missing from workflow");
  }

  const dataSource = triggerNode.data?.dataSource;
  const sourceUrl = triggerNode.data?.sourceUrl;
  console.log(`[Workflow] 📋 Trigger config:`);
  console.log(`[Workflow]    dataSource: ${dataSource || "MISSING"}`);
  console.log(`[Workflow]    sourceUrl: ${sourceUrl || "MISSING"}`);
  console.log(`[Workflow]    frequency: ${triggerNode.data?.frequency || "not set"}`);

  if (!dataSource) {
    console.error(`[Workflow] ❌ triggerNode.data.dataSource is missing. Full trigger data:`, JSON.stringify(triggerNode.data, null, 2));
    throw new Error("Trigger node dataSource is missing");
  }

  const nodeTypes = (workflow.nodes || []).map(n => n.type);
  console.log(`[Workflow] 📦 Node types in workflow: [${nodeTypes.join(", ")}]`);

  const execution = {
    workflowId: workflow.id,
    workflowName: workflow.name,
    dataSource,
    runType,
    executedAt: new Date().toISOString(),
    status: "success",
  };

  let scanPayload;
  let reportMeta = null;

  try {
    // ── Step 1: Run scan ──────────────────────────────────────────────────
    console.log(`\n[Workflow] ── STEP 1: Running ${dataSource} scan ──`);
    const scanStart = Date.now();

    if (dataSource === "Domain") {
      scanPayload = await runDomainWorkflow(workflow, triggerNode);
    } else if (dataSource === "GitHub") {
      scanPayload = await runGithubWorkflow(workflow, triggerNode);
    } else {
      throw new Error(`Unsupported trigger dataSource: ${dataSource}`);
    }

    console.log(`[Workflow] ✅ Scan completed in ${Date.now() - scanStart}ms`);
    console.log(`[Workflow]    Repository: ${scanPayload?.repository || "N/A"}`);
    console.log(`[Workflow]    Files analyzed: ${scanPayload?.filesAnalyzed ?? "N/A"}`);
    console.log(`[Workflow]    Has analysis: ${!!scanPayload?.analysis}`);
    console.log(`[Workflow]    Has flowchart: ${!!scanPayload?.flowchart}`);
    console.log(`[Workflow]    Has summary flowchart: ${!!scanPayload?.summaryFlowchart}`);
    console.log(`[Workflow]    Has technical flowchart: ${!!scanPayload?.technicalFlowchart}`);

    // ── Step 2: Build report + generate PDF once (single source of truth) ──
    console.log(`\n[Workflow] ── STEP 2: ReportBuilder — unified PDF generation ──`);
    const pdfStart = Date.now();

    const reportBundle = await generateCompleteReport({
      workflow,
      execution,
      scanPayload,
    });
    reportMeta = reportBundle.pdfMeta;

    console.log(`[Workflow] ✅ PDF generated in ${Date.now() - pdfStart}ms`);
    console.log(`[Workflow]    File: ${reportMeta.fileName}`);
    console.log(`[Workflow]    Path: ${reportMeta.relativePath}`);
    console.log(`[Workflow]    Size: ${reportMeta.fileSize} bytes`);
    console.log(`[Workflow]    Report ID: ${reportMeta.reportId}`);
    console.log(`[Report] Generated PDF Path: ${reportMeta.absolutePath}`);

    // ── Persist PDF path BEFORE email/download (single canonical file) ─────
    workflow.lastRunAt = new Date();
    workflow.lastRunStatus = "success";
    workflow.lastRunMessage = "Workflow executed successfully";
    workflow.lastRunPayload = scanPayload;
    const canonicalPdfPath = applyReportPdfToWorkflow(
      workflow,
      reportMeta,
      reportBundle.reportData
    );
    workflow.nextRunAt = computeNextRunAt(triggerNode.data?.frequency || "1 day");
    await workflow.save();

    console.log(`[Report] Stored PDF Path: ${canonicalPdfPath}`);
    logPdfPathSuite({
      generated: reportMeta.absolutePath,
      email: canonicalPdfPath,
      download: canonicalPdfPath,
      preview: canonicalPdfPath,
      reportId: reportMeta.reportId,
    });

    // ── Step 3: Dispatch reports (email uses stored PDF file only) ────────
    console.log(`\n[Workflow] ── STEP 3: Dispatching reports to terminal nodes ──`);
    const dispatchStart = Date.now();

    const reportDispatch = await dispatchReportNodes(workflow, execution, reportBundle);

    console.log(`[Workflow] ✅ Dispatch completed in ${Date.now() - dispatchStart}ms`);
    reportDispatch.forEach((r) => {
      const icon = r.status === "sent" ? "✅" : "❌";
      console.log(`[Workflow]    ${icon} ${r.nodeType}: ${r.status}${r.target ? " → " + r.target : ""}${r.error ? " — ERROR: " + r.error : ""}`);
    });

    const totalTime = Date.now() - startTime;
    console.log(`\n${'='.repeat(70)}`);
    console.log(`[Workflow] 🎉 EXECUTION COMPLETE — Total time: ${totalTime}ms`);
    console.log(`${'='.repeat(70)}\n`);

    return {
      ...execution,
      scanPayload,
      reportData: reportBundle.reportData,
      report: reportMeta,
      reportDispatch,
    };
  } catch (error) {
    const totalTime = Date.now() - startTime;
    console.error(`\n${'='.repeat(70)}`);
    console.error(`[Workflow] ❌ EXECUTION FAILED after ${totalTime}ms`);
    console.error(`[Workflow]    Error: ${error.message}`);
    console.error(`[Workflow]    Stack: ${error.stack}`);
    console.error(`${'='.repeat(70)}\n`);

    workflow.lastRunAt = new Date();
    workflow.lastRunStatus = "failed";
    workflow.lastRunMessage = error.message;
    workflow.lastRunPayload = scanPayload || null;
    workflow.nextRunAt = computeNextRunAt(triggerNode.data?.frequency || "1 day");
    await workflow.save();
    throw error;
  }
};

const stopAllSchedules = () => {
  for (const [, job] of scheduledJobs) {
    job.stop();
  }
  scheduledJobs.clear();
};

const scheduleWorkflow = (workflow) => {
  const triggerNode = getTriggerNode(workflow);
  const frequency = triggerNode?.data?.frequency;
  const cronExpression = FREQUENCY_TO_CRON[frequency];

  if (!triggerNode || !cronExpression) {
    return;
  }
  console.log(
    `[workflow:${workflow.id}] scheduling with frequency='${frequency}' cron='${cronExpression}'`
  );
  const existingJob = scheduledJobs.get(workflow.id);
  if (existingJob) {
    existingJob.stop();
  }

  const job = cron.schedule(cronExpression, async () => {
    try {
      await executeWorkflow(workflow.id, "scheduled");
      console.log(`[workflow:${workflow.id}] scheduled run completed`);
    } catch (error) {
      console.error(`[workflow:${workflow.id}] scheduled run failed:`, error.message);
    }
  });

  scheduledJobs.set(workflow.id, job);
  console.log(`[workflow:${workflow.id}] job added to scheduler (in-memory)`);
};

const rescheduleAllWorkflows = async () => {
  stopAllSchedules();
  const workflows = await Workflow.find({}).lean();

  workflows.forEach((workflow) => scheduleWorkflow(workflow));
};

const getSchedulerStatus = async () => {
  const workflows = await Workflow.find({}).lean();
  return workflows.map((wf) => ({
    id: wf.id,
    name: wf.name,
    scheduled: scheduledJobs.has(wf.id),
    nextRunAt: wf.nextRunAt || null,
  }));
};

const initializeWorkflowScheduler = async () => {
  console.log("\n[Startup] Initializing workflow scheduler...");
  await verifySmtpConnection();
  await rescheduleAllWorkflows();
  console.log("[Startup] ✅ Workflow scheduler initialized\n");
};

module.exports = {
  executeWorkflow,
  initializeWorkflowScheduler,
  rescheduleAllWorkflows,
  getSchedulerStatus,
};
