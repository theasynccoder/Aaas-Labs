/**
 * Integration Example: Using Enhanced Security Report Engine
 * 
 * This example demonstrates how to integrate the new evidence-based
 * report generation services into the workflow execution pipeline
 */

// Import new services
const {
  createFinding,
  calculateRiskScore,
  classifyRiskLevel,
  generateRiskJustification,
  generateOwaspCoverage,
  generateSansCoverage,
  generateExecutiveSummary,
} = require("./findingsService");

const {
  performEvidenceBasedAnalysis,
  detectSecrets,
  analyzeDependencies,
} = require("./enhancedAnalysisService");

const { generateEnhancedPdfReport } = require("./enhancedReportService");

/**
 * Example 1: Perform Evidence-Based Analysis
 */
async function exampleEvidenceBasedAnalysis() {
  console.log("=== Example 1: Evidence-Based Analysis ===\n");

  // Sample code files
  const codeFiles = [
    {
      path: "src/routes/auth.js",
      content: `
        app.get('/login/:username/:password', (req, res) => {
          const query = \`SELECT * FROM users WHERE username = '\${req.params.username}' 
                         AND password = '\${req.params.password}'\`;
          db.query(query, (err, results) => {
            if (results.length > 0) res.json({success: true});
          });
        });
      `
    }
  ];

  const analysis = await performEvidenceBasedAnalysis(codeFiles, "example/repo");
  
  console.log("Analysis Results:");
  console.log(JSON.stringify(analysis.findings[0], null, 2));
  console.log("\n");
}

/**
 * Example 2: Create Structured Findings
 */
async function exampleCreateFinding() {
  console.log("=== Example 2: Creating Structured Findings ===\n");

  const finding = createFinding({
    title: "SQL Injection in Authentication Endpoint",
    severity: "CRITICAL",
    cvssScore: 9.8,
    confidenceScore: 99,
    description: "User input from URL parameters is directly interpolated into SQL query without parameterization",
    affectedFile: "src/routes/auth.js",
    lineNumber: 42,
    affectedEndpoint: "GET /login/:username/:password",
    cveIds: ["CVE-2024-12345"],
    cweMappings: ["CWE-89", "CWE-20"],
    owaspMappings: ["A03", "A01"],
    detectionSource: "Static Analysis + Pattern Matching",
    technicalEvidence: [
      "Detected template literal with user input: ${req.params.username}",
      "No prepared statements or parameterized queries used",
      "User input flows directly into database.query() call",
      "Endpoint is unauthenticated and internet-accessible"
    ],
    remediationSteps: [
      "Replace template literals with parameterized queries",
      "Use prepared statements: db.query('SELECT * FROM users WHERE username = ? AND password = ?', [username, password])",
      "Implement input validation and sanitization",
      "Consider using an ORM like Sequelize or TypeORM",
      "Add rate limiting to authentication endpoints"
    ],
    impact: "Complete database compromise, unauthorized access to all user accounts",
    relatedLinks: [
      "https://cwe.mitre.org/data/definitions/89.html",
      "https://owasp.org/www-community/attacks/SQL_Injection"
    ]
  });

  console.log("Created Finding:");
  console.log(JSON.stringify(finding, null, 2));
  console.log("\n");

  return finding;
}

/**
 * Example 3: Risk Scoring
 */
async function exampleRiskScoring() {
  console.log("=== Example 3: Risk Scoring Methodology ===\n");

  // Create sample findings
  const findings = [
    createFinding({
      title: "SQL Injection",
      severity: "CRITICAL",
      cvssScore: 9.8,
      confidenceScore: 99,
      description: "Authentication bypass via SQL injection",
      affectedFile: "src/routes/auth.js",
      lineNumber: 42,
      owaspMappings: ["A03"],
      cweMappings: ["CWE-89"],
      detectionSource: "Static Analysis",
      technicalEvidence: ["Direct user input in SQL query"],
      remediationSteps: ["Use parameterized queries"],
      impact: "Complete database compromise"
    }),
    createFinding({
      title: "Missing Rate Limiting",
      severity: "HIGH",
      cvssScore: 7.5,
      confidenceScore: 85,
      description: "Authentication endpoint lacks brute force protection",
      affectedFile: "src/routes/auth.js",
      affectedEndpoint: "/login",
      owaspMappings: ["A07"],
      cweMappings: ["CWE-200"],
      detectionSource: "Static Analysis",
      technicalEvidence: ["No rate limiting middleware detected", "express-rate-limit package absent"],
      remediationSteps: ["Implement express-rate-limit middleware"],
      impact: "Account takeover via brute force attacks"
    }),
    createFinding({
      title: "Exposed API Keys",
      severity: "HIGH",
      cvssScore: 8.2,
      confidenceScore: 92,
      description: "API keys committed to source code",
      affectedFile: ".env.example",
      affectedEndpoint: null,
      owaspMappings: ["A05"],
      cweMappings: ["CWE-798"],
      detectionSource: "Secret Scanning",
      technicalEvidence: ["OPENAI_API_KEY found in .env.example", "Confidence 92% - matches API key pattern"],
      remediationSteps: ["Remove keys from repository", "Rotate compromised keys", "Use environment variables"],
      impact: "Unauthorized access to external APIs, potential cost exploitation"
    })
  ];

  // Calculate risk score
  const riskScore = calculateRiskScore(findings);
  const riskLevel = classifyRiskLevel(riskScore);
  const justification = generateRiskJustification(findings);

  console.log(`Overall Risk Score: ${riskScore}/100`);
  console.log(`Risk Level: ${riskLevel}`);
  console.log("\nRisk Justification:");
  justification.forEach(j => console.log(`  • ${j}`));
  console.log("\n");

  return { riskScore, riskLevel, justification };
}

/**
 * Example 4: OWASP/SANS Coverage
 */
async function exampleCoverage() {
  console.log("=== Example 4: OWASP/SANS Coverage ===\n");

  const findings = [
    createFinding({
      title: "SQL Injection",
      severity: "CRITICAL",
      cvssScore: 9.8,
      confidenceScore: 99,
      owaspMappings: ["A03"],
      cweMappings: ["CWE-89"],
      description: "SQL Injection",
      affectedFile: "src/routes/auth.js",
      detectionSource: "Static Analysis",
      technicalEvidence: [],
      remediationSteps: [],
      impact: ""
    }),
    createFinding({
      title: "Missing Rate Limiting",
      severity: "HIGH",
      cvssScore: 7.5,
      confidenceScore: 85,
      owaspMappings: ["A07"],
      cweMappings: ["CWE-200"],
      description: "Missing Rate Limiting",
      affectedFile: "src/routes/auth.js",
      detectionSource: "Static Analysis",
      technicalEvidence: [],
      remediationSteps: [],
      impact: ""
    })
  ];

  const owaspCoverage = generateOwaspCoverage(findings);
  const sansCoverage = generateSansCoverage(findings);

  console.log("OWASP Top 10 Coverage:");
  Object.entries(owaspCoverage).forEach(([code, data]) => {
    const status = data.status === 'Failed' ? '❌' : '✅';
    console.log(`${status} ${code}: ${data.name} (${data.findingsCount} findings)`);
  });

  console.log("\nSANS Top 25 Coverage (showing top 5):");
  Object.entries(sansCoverage).slice(0, 5).forEach(([cwe, data]) => {
    const status = data.status === 'Failed' ? '❌' : '✅';
    console.log(`${status} ${cwe}: ${data.name} (${data.findingsCount} findings)`);
  });
  console.log("\n");
}

/**
 * Example 5: Executive Summary
 */
async function exampleExecutiveSummary() {
  console.log("=== Example 5: Executive Summary ===\n");

  const findings = [
    createFinding({
      title: "SQL Injection",
      severity: "CRITICAL",
      cvssScore: 9.8,
      confidenceScore: 99,
      description: "SQL Injection",
      affectedFile: "src/routes/auth.js",
      detectionSource: "Static Analysis",
      technicalEvidence: [],
      remediationSteps: [],
      impact: "",
      owaspMappings: ["A03"],
      cweMappings: ["CWE-89"]
    }),
    createFinding({
      title: "Missing Rate Limiting",
      severity: "HIGH",
      cvssScore: 7.5,
      confidenceScore: 85,
      description: "Missing Rate Limiting",
      affectedFile: "src/routes/auth.js",
      detectionSource: "Static Analysis",
      technicalEvidence: [],
      remediationSteps: [],
      impact: "",
      owaspMappings: ["A07"],
      cweMappings: ["CWE-200"]
    }),
    createFinding({
      title: "Exposed API Keys",
      severity: "MEDIUM",
      cvssScore: 6.5,
      confidenceScore: 80,
      description: "Exposed API Keys",
      affectedFile: ".env.example",
      detectionSource: "Secret Scanning",
      technicalEvidence: [],
      remediationSteps: [],
      impact: "",
      owaspMappings: ["A05"],
      cweMappings: ["CWE-798"]
    })
  ];

  const summary = generateExecutiveSummary({
    totalFilesScanned: 142,
    totalDependenciesScanned: 87,
    totalEndpointsDiscovered: 24,
    findings,
    scanStartTime: Date.now() - 45000,
    scanEndTime: Date.now()
  });

  console.log("Executive Summary:");
  console.log(JSON.stringify(summary, null, 2));
  console.log("\n");
}

/**
 * Example 6: Secret Detection
 */
async function exampleSecretDetection() {
  console.log("=== Example 6: Secret Detection ===\n");

  const code = `
    module.exports = {
      openai_api_key: "sk-proj-abc123def456ghi789jkl012mno345pqr",
      database_password: "MySecretPassword123!",
      mongodb_uri: "mongodb+srv://user:pass@cluster.mongodb.net/db"
    };
  `;

  const secrets = detectSecrets(code, "src/config/secrets.js");
  
  console.log("Detected Secrets:");
  secrets.forEach(secret => {
    console.log(`  • Type: ${secret.type}`);
    console.log(`    Confidence: ${secret.confidence}%`);
    console.log(`    Line: ${secret.lineNumber}`);
    console.log(`    Status: ${secret.status}\n`);
  });
}

/**
 * Example 7: Full Report Generation
 */
async function exampleFullReport() {
  console.log("=== Example 7: Full Report Generation ===\n");

  const workflow = {
    id: "workflow-123",
    name: "Critical Infrastructure Scan"
  };

  const execution = {
    status: "completed",
    executedAt: new Date(),
    runType: "manual"
  };

  const findings = [
    createFinding({
      title: "SQL Injection",
      severity: "CRITICAL",
      cvssScore: 9.8,
      confidenceScore: 99,
      description: "SQL Injection in user lookup",
      affectedFile: "src/routes/auth.js",
      lineNumber: 42,
      detectionSource: "Static Analysis",
      technicalEvidence: ["Direct user input in SQL"],
      remediationSteps: ["Use parameterized queries"],
      impact: "Database compromise",
      owaspMappings: ["A03"],
      cweMappings: ["CWE-89"],
      cveIds: ["CVE-2024-12345"],
      interviewExplanation: "This SQL injection was detected by analyzing how user parameters flow into database queries..."
    })
  ];

  const executiveSummary = generateExecutiveSummary({
    totalFilesScanned: 142,
    totalDependenciesScanned: 87,
    totalEndpointsDiscovered: 24,
    findings
  });

  const report = await generateEnhancedPdfReport({
    workflow,
    execution,
    scanPayload: { repository: "owner/repo", filesAnalyzed: 142 },
    findings,
    executiveSummary,
    architecture: {
      description: "Node.js Express API with MongoDB",
      mainEntry: "src/server.js",
      frameworksDetected: ["Express", "Mongoose"],
      externalDependencies: ["axios", "jsonwebtoken", "bcrypt"]
    },
    secrets: [
      { type: "API_KEY", filePath: ".env.example", confidence: 92, status: "RequiresValidation" }
    ]
  });

  console.log("Report Generated:");
  console.log(`  File: ${report.fileName}`);
  console.log(`  Path: ${report.relativePath}`);
  console.log("\n");
}

/**
 * Run all examples
 */
async function runAllExamples() {
  try {
    // Note: Skip async examples in this demo
    await exampleCreateFinding();
    await exampleRiskScoring();
    await exampleCoverage();
    await exampleExecutiveSummary();
    
    console.log("\n✅ All examples completed successfully!");
  } catch (error) {
    console.error("❌ Error running examples:", error.message);
  }
}

// Uncomment to run examples
// runAllExamples();

module.exports = {
  exampleEvidenceBasedAnalysis,
  exampleCreateFinding,
  exampleRiskScoring,
  exampleCoverage,
  exampleExecutiveSummary,
  exampleSecretDetection,
  exampleFullReport,
  runAllExamples
};
