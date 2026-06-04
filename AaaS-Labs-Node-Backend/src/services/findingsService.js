/**
 * Findings Service - Generates evidence-based security findings
 * Provides structured findings with OWASP, CWE, CVSS mapping and detection evidence
 */

const OWASP_TOP_10 = {
  'A01': 'Broken Access Control',
  'A02': 'Cryptographic Failures',
  'A03': 'Injection',
  'A04': 'Insecure Design',
  'A05': 'Security Misconfiguration',
  'A06': 'Vulnerable Components',
  'A07': 'Authentication Failures',
  'A08': 'Data Integrity Failures',
  'A09': 'Logging & Monitoring Failures',
  'A10': 'SSRF'
};

const SANS_TOP_25 = {
  'CWE-79': 'Improper Neutralization of Input During Web Page Generation (Cross-site Scripting)',
  'CWE-89': 'Improper Neutralization of Special Elements used in an SQL Command (SQL Injection)',
  'CWE-20': 'Improper Input Validation',
  'CWE-200': 'Exposure of Sensitive Information to an Unauthorized Actor',
  'CWE-125': 'Out-of-bounds Read',
  'CWE-119': 'Improper Restriction of Operations within the Bounds of a Memory Buffer',
  'CWE-362': 'Concurrent Execution using Shared Resource with Improper Synchronization',
  'CWE-94': 'Improper Control of Generation of Code (Code Injection)',
  'CWE-278': 'Insecure Direct Object References',
  'CWE-434': 'Unrestricted Upload of File with Dangerous Type',
};

const CVSS_SEVERITY_MAP = {
  'CRITICAL': { score: 9.0, color: 'critical', weight: 5 },
  'HIGH': { score: 7.0, color: 'high', weight: 4 },
  'MEDIUM': { score: 5.0, color: 'medium', weight: 2 },
  'LOW': { score: 3.0, color: 'low', weight: 1 },
  'INFO': { score: 1.0, color: 'info', weight: 0 },
};

/**
 * Creates a structured finding with full evidence
 */
function createFinding({
  title,
  severity = 'MEDIUM',
  cvssScore = 0,
  confidenceScore = 75,
  description,
  affectedFile,
  lineNumber = null,
  affectedEndpoint = null,
  vulnerablePackage = null,
  currentVersion = null,
  recommendedVersion = null,
  cveIds = [],
  cweMappings = [],
  owaspMappings = [],
  detectionSource = 'AI Analysis',
  technicalEvidence = [],
  remediationSteps = [],
  impact,
  relatedLinks = [],
}) {
  // CRITICAL: Validate finding input to prevent malformed data from crashing report generation
  if (!title && !description && !vulnerablePackage) {
    console.error('❌ CRITICAL: Finding created with no title, description, or package. Using placeholder.');
    console.log('Finding input:', { title, description, vulnerablePackage, severity });
  }
  
  const safeTitle = title || description?.substring(0, 50) || vulnerablePackage || 'Unclassified Finding';
  
  let category = 'Informational';
  try {
    category = determineFindingCategory(safeTitle, cweMappings);
  } catch (err) {
    console.error('⚠️ Error determining finding category:', err.message);
    console.log('Finding data:', { safeTitle, cweMappings });
    category = 'Informational';
  }
  
  return {
    // Core Information
    id: `finding-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    title: safeTitle,
    description,
    severity,
    cvssScore,
    confidenceScore,
    
    // Location Information
    affectedFile,
    lineNumber,
    affectedEndpoint,
    
    // Vulnerability Details
    vulnerablePackage,
    currentVersion,
    recommendedVersion,
    
    // Classifications
    cveIds,
    cweMappings,
    owaspMappings,
    
    // Evidence
    detectionSource, // 'Static Analysis', 'Dependency Analysis', 'Pattern Matching', 'AI Inference', 'Tool Output'
    technicalEvidence, // Array of evidence items
    
    // Remediation
    remediationSteps,
    impact,
    
    // References
    relatedLinks,
    
    // Metadata
    timestamp: new Date().toISOString(),
    category,
  };
}

function determineFindingCategory(title, cweMappings = []) {
  // CRITICAL: Add null-safe handling to prevent "Cannot read properties of undefined"
  // Validate and normalize title - never call toLowerCase() on undefined
  const normalizedTitle = String(title || '').trim();
  
  if (!normalizedTitle) {
    console.warn('⚠️ MALFORMED FINDING: determineFindingCategory() received undefined/null title. Defaulting to "Informational".');
    console.log('Finding data:', { title, cweMappings });
    return 'Informational';
  }
  
  const titleLower = normalizedTitle.toLowerCase();
  
  // Domain scanner findings
  if (titleLower.includes('open port') || titleLower.includes('port detected')) return 'Open Ports/Services';
  if (titleLower.includes('service detected') || titleLower.includes('service running')) return 'Open Ports/Services';
  if (titleLower.includes('directory discovered') || titleLower.includes('path discovered')) return 'Directory Enumeration';
  if (titleLower.includes('file discovered')) return 'File Enumeration';
  if (titleLower.includes('wordpress') || titleLower.includes('wp-')) return 'WordPress/CMS';
  if (titleLower.includes('sql injection') || titleLower.includes('sqli')) return 'SQL Injection';
  
  // Traditional OWASP findings
  if (titleLower.includes('injection')) return 'Injection';
  if (titleLower.includes('xss') || titleLower.includes('cross-site')) return 'XSS';
  if (titleLower.includes('csrf')) return 'CSRF';
  if (titleLower.includes('auth') || titleLower.includes('access')) return 'Authentication/Authorization';
  if (titleLower.includes('dependency') || titleLower.includes('component')) return 'Dependencies';
  if (titleLower.includes('crypt') || titleLower.includes('encrypt')) return 'Cryptography';
  if (titleLower.includes('rate') || titleLower.includes('limit')) return 'Rate Limiting';
  if (titleLower.includes('validation') || titleLower.includes('input')) return 'Input Validation';
  if (titleLower.includes('secret') || titleLower.includes('credential') || titleLower.includes('key')) return 'Secrets Management';
  if (titleLower.includes('logging') || titleLower.includes('monitoring')) return 'Logging/Monitoring';
  if (titleLower.includes('error') || titleLower.includes('exception')) return 'Error Handling';
  
  return 'Other';
}

/**
 * Calculate overall risk score based on findings
 */
function calculateRiskScore(findings = []) {
  // CRITICAL: Validate findings array before processing
  const validFindings = sanitizeFindingsArray(findings);
  return calculateRiskScoreBreakdown(validFindings).finalScore;
}

/**
 * Sanitize findings array - filter out completely malformed entries
 * This ensures one bad finding doesn't crash the entire report
 */
function sanitizeFindingsArray(findings = []) {
  if (!Array.isArray(findings)) {
    console.warn('⚠️ findings parameter is not an array:', typeof findings);
    return [];
  }
  
  return findings.filter((finding, index) => {
    try {
      if (!finding || typeof finding !== 'object') {
        console.warn(`⚠️ Finding at index ${index} is malformed (not an object):`, finding);
        return false;
      }
      if (!finding.severity) {
        console.warn(`⚠️ Finding at index ${index} missing required 'severity':`, finding);
        return false;
      }
      return true;
    } catch (err) {
      console.error(`⚠️ Error validating finding at index ${index}:`, err.message);
      return false;
    }
  });
}

/**
 * Detailed risk score with auditable breakdown
 */
function calculateRiskScoreBreakdown(findings = [], options = {}) {
  // CRITICAL: Sanitize findings before processing
  const validFindings = sanitizeFindingsArray(findings);
  const exposureLevel = options.exposureLevel || 'internet-exposed';
  const exposureWeights = {
    'internet-exposed': 2,
    'internal': 1.2,
    'local-only': 0.8,
  };
  const exposureWeight = exposureWeights[exposureLevel] || 1.5;

  const counts = {
    critical: validFindings.filter((f) => f.severity === 'CRITICAL').length,
    high: validFindings.filter((f) => f.severity === 'HIGH').length,
    medium: validFindings.filter((f) => f.severity === 'MEDIUM').length,
    low: validFindings.filter((f) => f.severity === 'LOW').length,
  };

  if (validFindings.length === 0) {
    return {
      finalScore: 0,
      classification: 'MINIMAL',
      exposureLevel,
      exposureWeight,
      severityContribution: 0,
      findingCountMultiplier: 0,
      counts,
      reasons: ['No vulnerabilities detected during this scan'],
      formula: 'Risk Score = 0 (no findings)',
    };
  }

  let severityContribution = 0;
  validFindings.forEach((finding) => {
    const weight = CVSS_SEVERITY_MAP[finding.severity]?.weight || 1;
    severityContribution += (finding.cvssScore / 10) * weight * 10;
  });
  severityContribution = severityContribution / validFindings.length;

  const findingCountMultiplier = Math.min(1 + validFindings.length * 0.08, 1.5);
  const rawScore = severityContribution * findingCountMultiplier * exposureWeight;
  const finalScore = Math.min(Math.round(rawScore), 100);
  const classification = classifyRiskLevel(finalScore);

  const reasons = generateRiskJustification(validFindings);
  reasons.push(`Exposure level: ${exposureLevel} (weight ×${exposureWeight})`);
  reasons.push(`${validFindings.length} total finding(s) analyzed`);

  return {
    finalScore,
    classification,
    exposureLevel,
    exposureWeight,
    severityContribution: Math.round(severityContribution),
    findingCountMultiplier: Number(findingCountMultiplier.toFixed(2)),
    counts,
    reasons,
    formula:
      'Risk Score = (avg(CVSS × severity weight) × finding multiplier × exposure weight), capped at 100',
  };
}

/**
 * Classify risk level
 */
function classifyRiskLevel(riskScore) {
  if (riskScore >= 80) return 'CRITICAL';
  if (riskScore >= 60) return 'HIGH';
  if (riskScore >= 40) return 'MEDIUM';
  if (riskScore >= 20) return 'LOW';
  return 'MINIMAL';
}

/**
 * Generate risk scoring justification
 */
function generateRiskJustification(findings = []) {
  const criticalCount = findings.filter(f => f.severity === 'CRITICAL').length;
  const highCount = findings.filter(f => f.severity === 'HIGH').length;
  const mediumCount = findings.filter(f => f.severity === 'MEDIUM').length;
  const lowCount = findings.filter(f => f.severity === 'LOW').length;
  
  const justifications = [];
  if (criticalCount > 0) justifications.push(`${criticalCount} Critical severity ${criticalCount === 1 ? 'issue' : 'issues'}`);
  if (highCount > 0) justifications.push(`${highCount} High severity ${highCount === 1 ? 'issue' : 'issues'}`);
  if (mediumCount > 0) justifications.push(`${mediumCount} Medium severity ${mediumCount === 1 ? 'issue' : 'issues'}`);
  if (lowCount > 0) justifications.push(`${lowCount} Low severity ${lowCount === 1 ? 'issue' : 'issues'}`);
  
  return justifications;
}

const OWASP_CHECK_RULES = {
  A01: ['access', 'authorization', 'authz', 'permission', 'rbac'],
  A02: ['crypt', 'encrypt', 'hash', 'tls', 'ssl', 'secret'],
  A03: ['injection', 'sql', 'xss', 'command'],
  A04: ['design', 'rate', 'limit', 'architecture'],
  A05: ['config', 'misconfig', 'header', 'cors'],
  A06: ['dependency', 'component', 'package', 'cve'],
  A07: ['authentication', 'login', 'session', 'jwt', 'password'],
  A08: ['integrity', 'supply', 'unsigned'],
  A09: ['log', 'monitor', 'audit'],
  A10: ['ssrf', 'url', 'fetch'],
};

/**
 * Generate OWASP coverage report with Pass / Fail / Not Detected / Manual Review
 */
function generateOwaspCoverage(findings = [], scanContext = {}) {
  // CRITICAL: Sanitize findings before processing
  const validFindings = sanitizeFindingsArray(findings);
  
  const coverage = {};
  const checkedCategories = new Set(scanContext.checkedCategories || [
    'A03', 'A04', 'A06', 'A07',
  ]);

  Object.keys(OWASP_TOP_10).forEach((code) => {
    coverage[code] = {
      name: OWASP_TOP_10[code],
      status: checkedCategories.has(code) ? 'Passed' : 'Not Detected',
      findingsCount: 0,
    };
  });

  validFindings.forEach((finding) => {
    try {
      finding.owaspMappings?.forEach((mapping) => {
        if (coverage[mapping]) {
          coverage[mapping].status = 'Failed';
          coverage[mapping].findingsCount += 1;
        }
      });

      const titleLower = (finding.title || '').toLowerCase();
      Object.entries(OWASP_CHECK_RULES).forEach(([code, keywords]) => {
        if (keywords.some((kw) => titleLower.includes(kw)) && coverage[code].status !== 'Failed') {
          checkedCategories.add(code);
          if (finding.detectionSource === 'AI Inference') {
            coverage[code].status = 'Manual Review';
          }
        }
      });
    } catch (err) {
      console.error('⚠️ Error processing finding in generateOwaspCoverage:', err.message);
      console.log('Finding:', finding);
      // Continue with next finding
    }
  });

  checkedCategories.forEach((code) => {
    if (coverage[code] && coverage[code].status === 'Not Detected') {
      coverage[code].status = 'Passed';
    }
  });

  return coverage;
}

const SANS_EXTENDED = {
  ...SANS_TOP_25,
  'CWE-798': 'Use of Hard-coded Credentials',
  'CWE-120': 'Buffer Copy without Checking Size of Input (Buffer Overflow)',
  'CWE-287': 'Improper Authentication',
};

/**
 * Generate SANS coverage report
 */
function generateSansCoverage(findings = []) {
  // CRITICAL: Sanitize findings before processing
  const validFindings = sanitizeFindingsArray(findings);
  
  const coverage = {};

  Object.entries(SANS_EXTENDED).forEach(([cwe, name]) => {
    coverage[cwe] = {
      name,
      status: 'Not Detected',
      findingsCount: 0,
    };
  });

  const checkedCwe = new Set(['CWE-20', 'CWE-79', 'CWE-89', 'CWE-798', 'CWE-287', 'CWE-120']);

  validFindings.forEach((finding) => {
    try {
      finding.cweMappings?.forEach((cwe) => {
        if (coverage[cwe]) {
          coverage[cwe].status = 'Failed';
          coverage[cwe].findingsCount += 1;
        }
      });
      if (finding.detectionSource === 'AI Inference') {
        finding.cweMappings?.forEach((cwe) => {
          if (coverage[cwe] && coverage[cwe].status === 'Failed') {
            coverage[cwe].status = 'Manual Review';
          }
        });
      }
    } catch (err) {
      console.error('⚠️ Error processing finding in generateSansCoverage:', err.message);
      console.log('Finding:', finding);
      // Continue with next finding
    }
  });

  checkedCwe.forEach((cwe) => {
    if (coverage[cwe] && coverage[cwe].status === 'Not Detected') {
      coverage[cwe].status = 'Passed';
    }
  });

  return coverage;
}

/**
 * Plain-language executive summary per finding (non-technical)
 */
function generatePlainLanguageFinding(finding) {
  const pkg = finding.vulnerablePackage;
  if (pkg) {
    return {
      problem: `An outdated or vulnerable software package (${pkg}) was found.`,
      impact: 'Attackers may exploit known security flaws in this package to compromise the application.',
      fix: `Update ${pkg} to version ${finding.recommendedVersion || 'the latest secure version'}.`,
    };
  }
  if ((finding.title || '').toLowerCase().includes('rate limit')) {
    return {
      problem: 'Some API routes do not limit how many requests a user can send.',
      impact: 'Attackers could try many passwords quickly (brute force) or overload the server.',
      fix: 'Add rate limiting on login and sensitive API routes.',
    };
  }
  if ((finding.title || '').toLowerCase().includes('secret')) {
    return {
      problem: 'Possible secret or password-like value found in source files.',
      impact: 'If real credentials are exposed, attackers could access systems or data.',
      fix: 'Move secrets to environment variables and rotate any exposed keys.',
    };
  }
  return {
    problem: finding.description || finding.title,
    impact: finding.impact || 'This weakness could be abused by an attacker.',
    fix: finding.remediationSteps?.[0] || 'Review and fix according to security best practices.',
  };
}

/**
 * Interview-ready block for a finding
 */
function generateInterviewReadyBlock(finding) {
  const ruleId = finding.ruleId || finding.category || 'security-rule';
  return {
    whatWasDetected: finding.title,
    whereDetected: finding.affectedFile
      ? `${finding.affectedFile}${finding.lineNumber ? `:${finding.lineNumber}` : ''}`
      : finding.affectedEndpoint || 'Repository scan',
    howDetected: `${finding.detectionSource || 'Analysis'} — ${finding.detectionMethod || finding.detectionSource || 'automated scan'}`,
    ruleTriggered: ruleId,
    whyItMatters: finding.impact || finding.description,
    confidenceCalculation: `Confidence ${finding.confidenceScore}% based on ${finding.detectionSource === 'AI Inference' ? 'pattern + AI correlation (requires validation)' : 'static rules and manifest parsing'}`,
    howToFix: (finding.remediationSteps || []).join(' '),
  };
}

/**
 * Secrets scan summary with counts by type
 */
function generateSecretsSummary(secrets = []) {
  const counts = {
    AWS_KEYS: 0,
    GITHUB_TOKENS: 0,
    OPENAI_KEYS: 0,
    JWT_SECRETS: 0,
    PASSWORDS: 0,
    OTHER: 0,
  };

  const mapType = (type = '') => {
    const t = type.toUpperCase();
    if (t.includes('AWS')) return 'AWS_KEYS';
    if (t.includes('GITHUB')) return 'GITHUB_TOKENS';
    if (t.includes('OPENAI') || t.includes('AI_API')) return 'OPENAI_KEYS';
    if (t.includes('JWT') || t.includes('SECRET')) return 'JWT_SECRETS';
    if (t.includes('PASSWORD')) return 'PASSWORDS';
    return 'OTHER';
  };

  secrets.forEach((s) => {
    const bucket = mapType(s.type || s.name);
    counts[bucket] += 1;
  });

  return { counts, items: secrets, total: secrets.length };
}

/**
 * Generate executive summary with quantifiable metrics
 */
function generateExecutiveSummary({
  totalFilesScanned = 0,
  totalDependenciesScanned = 0,
  totalEndpointsDiscovered = 0,
  findings = [],
  scanStartTime,
  scanEndTime,
  scanContext = {},
}) {
  // CRITICAL: Sanitize findings before processing
  const validFindings = sanitizeFindingsArray(findings);
  
  const criticalCount = validFindings.filter(f => f.severity === 'CRITICAL').length;
  const highCount = validFindings.filter(f => f.severity === 'HIGH').length;
  const mediumCount = validFindings.filter(f => f.severity === 'MEDIUM').length;
  const lowCount = validFindings.filter(f => f.severity === 'LOW').length;
  
  const riskBreakdown = calculateRiskScoreBreakdown(validFindings, {
    exposureLevel: scanContext?.exposureLevel,
  });
  const riskScore = riskBreakdown.finalScore;
  const riskLevel = riskBreakdown.classification;
  const riskJustification = riskBreakdown.reasons;
  
  const scanDurationMs = scanEndTime ? scanEndTime - (scanStartTime || Date.now()) : 0;
  
  return {
    metrics: {
      filesScanned: totalFilesScanned,
      dependenciesAnalyzed: totalDependenciesScanned,
      endpointsIdentified: totalEndpointsDiscovered,
      totalFindingsCount: validFindings.length,
    },
    findings: {
      critical: criticalCount,
      high: highCount,
      medium: mediumCount,
      low: lowCount,
    },
    riskAssessment: {
      overallRiskScore: riskScore,
      riskLevel,
      riskJustification,
      riskBreakdown,
      scanDurationMs,
    },
    technicalDetails: {
      averageConfidenceScore: Math.round(
        validFindings.reduce((sum, f) => sum + (f.confidenceScore || 75), 0) / (validFindings.length || 1)
      ),
      findingsByCategory: generateFindingsByCategory(validFindings),
      findingsByDetectionSource: generateFindingsByDetectionSource(validFindings),
    },
  };
}

function generateFindingsByCategory(findings = []) {
  const categories = {};
  findings.forEach(finding => {
    try {
      const cat = finding.category || 'Other';
      categories[cat] = (categories[cat] || 0) + 1;
    } catch (err) {
      console.error('⚠️ Error processing finding in generateFindingsByCategory:', err.message);
      categories['Other'] = (categories['Other'] || 0) + 1;
    }
  });
  return categories;
}

function generateFindingsByDetectionSource(findings = []) {
  const sources = {};
  findings.forEach(finding => {
    try {
      const source = finding.detectionSource || 'Unknown';
      sources[source] = (sources[source] || 0) + 1;
    } catch (err) {
      console.error('⚠️ Error processing finding in generateFindingsByDetectionSource:', err.message);
      sources['Unknown'] = (sources['Unknown'] || 0) + 1;
    }
  });
  return sources;
}

/**
 * Format finding for PDF/Report
 */
function formatFindingForReport(finding) {
  try {
    // CRITICAL: Validate finding before formatting
    if (!finding || typeof finding !== 'object') {
      console.error('❌ CRITICAL: formatFindingForReport received invalid finding:', finding);
      return {
        id: 'unknown',
        title: 'Malformed Finding',
        description: 'This finding could not be properly formatted.',
        severity: 'MEDIUM',
        category: 'Informational',
        plainLanguage: {
          problem: 'A security finding was encountered but could not be properly processed.',
          impact: 'Manual review may be required.',
          fix: 'Contact the security team for assistance.',
        },
        interviewReady: {
          whatWasDetected: 'Malformed Finding',
          whereDetected: 'Unknown',
          howDetected: 'Unknown',
          ruleTriggered: 'unknown',
          whyItMatters: 'Unknown',
          confidenceCalculation: 'Unknown',
          howToFix: 'Unknown',
        },
      };
    }

    const interview = finding.interviewReady || generateInterviewReadyBlock(finding);
    const plain = finding.plainLanguage || generatePlainLanguageFinding(finding);

    return {
      ...finding,
      plainLanguage: plain,
      interviewReady: interview,
      interviewExplanation: finding.interviewExplanation || [
        `What: ${interview.whatWasDetected}`,
        `Where: ${interview.whereDetected}`,
        `How: ${interview.howDetected}`,
        `Rule: ${interview.ruleTriggered}`,
        `Why: ${interview.whyItMatters}`,
        `Confidence: ${interview.confidenceCalculation}`,
        `Fix: ${interview.howToFix}`,
      ].join('\n'),
      formattedCVEIds: finding.cveIds?.length ? finding.cveIds.join(', ') : 'N/A',
      formattedCWEMappings:
        finding.cweMappings?.map((cwe) => `${cwe}: ${SANS_EXTENDED[cwe] || SANS_TOP_25[cwe] || 'Unknown'}`).join('\n') ||
        'N/A',
      formattedOWASPMappings:
        finding.owaspMappings?.map((owasp) => `${owasp}: ${OWASP_TOP_10[owasp] || 'Unknown'}`).join('\n') ||
        'N/A',
      cvssDescription: getCVSSDescription(finding.cvssScore),
      confidenceDescription: getConfidenceDescription(finding.confidenceScore),
    };
  } catch (err) {
    console.error('❌ CRITICAL: Error formatting finding for report:', err.message);
    console.log('Finding data:', finding);
    // Return graceful fallback to prevent report generation from crashing
    return {
      id: finding?.id || 'unknown',
      title: finding?.title || 'Malformed Finding',
      description: 'This finding encountered an error during report formatting.',
      severity: finding?.severity || 'MEDIUM',
      category: finding?.category || 'Informational',
      cvssDescription: getCVSSDescription(finding?.cvssScore || 0),
      confidenceDescription: getConfidenceDescription(finding?.confidenceScore || 0),
      plainLanguage: {
        problem: 'A security finding could not be properly formatted for the report.',
        impact: 'Manual review may be required.',
        fix: 'Contact the security team for assistance.',
      },
    };
  }
}

function getCVSSDescription(score) {
  if (score >= 9.0) return 'Critical (9.0-10.0)';
  if (score >= 7.0) return 'High (7.0-8.9)';
  if (score >= 4.0) return 'Medium (4.0-6.9)';
  if (score >= 0.1) return 'Low (0.1-3.9)';
  return 'None (0.0)';
}

function getConfidenceDescription(score) {
  if (score >= 90) return 'Very High';
  if (score >= 75) return 'High';
  if (score >= 50) return 'Medium';
  if (score >= 25) return 'Low';
  return 'Very Low';
}

module.exports = {
  createFinding,
  calculateRiskScore,
  calculateRiskScoreBreakdown,
  classifyRiskLevel,
  generateRiskJustification,
  generateOwaspCoverage,
  generateSansCoverage,
  generateExecutiveSummary,
  generatePlainLanguageFinding,
  generateInterviewReadyBlock,
  generateSecretsSummary,
  formatFindingForReport,
  sanitizeFindingsArray,
  OWASP_TOP_10,
  SANS_TOP_25,
  SANS_EXTENDED,
  CVSS_SEVERITY_MAP,
};
