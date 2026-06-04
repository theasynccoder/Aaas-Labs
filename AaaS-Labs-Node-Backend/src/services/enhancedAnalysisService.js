/**
 * Enhanced Analysis Service - Generates evidence-based security analysis
 * Replaces generic findings with detailed, traceable security insights
 */

const axios = require("axios");
require("dotenv").config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const extractGeminiText = (responseData) => {
  const parts = responseData?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new Error("Gemini returned an empty response");
  }
  return parts.map((part) => part.text || "").join("").trim();
};

const callGemini = async (prompt, config = {}) => {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing in environment variables");
  }

  try {
    const response = await axios.post(
      `${GEMINI_URL}?key=${GEMINI_API_KEY}`,
      {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: config.temperature ?? 0.1,
          maxOutputTokens: config.maxOutputTokens ?? 4096,
        },
      },
      {
        headers: { "Content-Type": "application/json" },
        timeout: config.timeout ?? 60000,
      },
    );

    return extractGeminiText(response.data);
  } catch (error) {
    const status = error.response?.status;
    const details = error.response?.data?.error?.message || error.message;
    throw new Error(`Gemini API failed (HTTP ${status || 'unknown'}): ${details}`);
  }
};

/**
 * Generates an evidence-based security analysis prompt
 */
function generateEvidenceBasedAnalysisPrompt(codeFiles, repository) {
  const formattedCode = codeFiles
    .slice(0, 20)
    .map(file => `### FILE: ${file.path}\n\`\`\`\n${file.content?.slice(0, 1000) || ''}\n\`\`\``)
    .join('\n\n');

  return `You are a cybersecurity expert conducting a thorough code review. Analyze this codebase and generate DETAILED, EVIDENCE-BASED security findings.

CRITICAL REQUIREMENTS:
1. EVERY finding MUST include specific evidence
2. NO generic statements - cite exact file locations and line numbers
3. Include detection method, confidence score, and technical proof
4. Map to OWASP, CWE, and CVE where applicable
5. Distinguish between confirmed findings and items requiring manual review

Repository: ${repository || 'Unknown'}

CODE TO ANALYZE:
${formattedCode}

RESPOND ONLY WITH VALID JSON (no markdown, no backticks):

{
  "codebaseMetrics": {
    "totalFilesAnalyzed": number,
    "totalLinesAnalyzed": number,
    "estimatedDependencies": number,
    "detectedLanguages": [string]
  },
  "architecture": {
    "description": "Description of application architecture",
    "mainEntry": "Entry point file",
    "frameworksDetected": [string],
    "externalDependencies": [string]
  },
  "findings": [
    {
      "title": "Finding Title",
      "severity": "CRITICAL|HIGH|MEDIUM|LOW",
      "cvssScore": number (0-10),
      "confidenceScore": number (0-100),
      "category": "Injection|XSS|CSRF|Authentication|Dependencies|Cryptography|etc",
      "description": "Detailed description of the vulnerability",
      "impact": "How this affects the application",
      "affectedFile": "path/to/file.js",
      "lineNumber": number or null,
      "technicalEvidence": [
        "Evidence item 1",
        "Evidence item 2",
        "Specific code or behavior that confirms this issue"
      ],
      "detectionMethod": "Static Analysis|Pattern Matching|Dependency Scan|Manual Code Review|AI Inference",
      "owaspMapping": ["A01", "A03"],
      "cweMapping": ["CWE-79", "CWE-89"],
      "cveIds": ["CVE-2023-XXXXX"],
      "relatedPackage": "package-name" or null,
      "currentVersion": "1.0.0" or null,
      "recommendedVersion": "1.0.1" or null,
      "remediationSteps": [
        "Step 1: Description",
        "Step 2: Code example or command"
      ],
      "interviewExplanation": "How to explain this finding to a security expert or judge"
    }
  ],
  "secrets": [
    {
      "type": "API_KEY|PASSWORD|DATABASE_URL|PRIVATE_KEY|etc",
      "confidence": number (0-100),
      "filePath": "path/to/file",
      "status": "Confirmed|RequiresValidation",
      "recommendation": "Action to take"
    }
  ],
  "rateLimit": {
    "detected": boolean,
    "evidence": "How rate limiting was detected or why it's missing",
    "affectedEndpoints": ["/api/endpoint"],
    "recommendation": "What to implement"
  }
}

Focus on:
- Specific file paths and line numbers
- Actual code vulnerabilities, not assumptions
- Dependencies with known CVEs
- Missing security controls with concrete proof
- Secrets or credentials in code
- Authentication/authorization issues
- Input validation gaps`;
}

/**
 * Analyzes codebase with enhanced evidence collection
 */
async function performEvidenceBasedAnalysis(codeFiles, repository = '') {
  const prompt = generateEvidenceBasedAnalysisPrompt(codeFiles, repository);

  try {
    const response = await callGemini(prompt, {
      temperature: 0.1,
      maxOutputTokens: 4096,
    });

    // Parse and validate JSON response
    let parsedResponse;
    try {
      parsedResponse = JSON.parse(response);
    } catch {
      // Try to extract JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        parsedResponse = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error('Invalid JSON response from analysis');
      }
    }

    return parsedResponse;
  } catch (error) {
    console.error('Evidence-based analysis failed:', error.message);
    throw error;
  }
}

/**
 * Detect secrets in code with confidence scoring
 */
function detectSecrets(codeContent, filePath) {
  const secrets = [];

  // API Key patterns
  const apiKeyPatterns = [
    { regex: /(?:api[_-]?key|apikey)\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{32,})['\"]/, type: 'API_KEY' },
    { regex: /(?:openai|anthropic|hugging[_-]?face)[_-]?(?:api)?[_-]?key\s*[:=]\s*['\"]([a-zA-Z0-9\-_]{20,})['\"]/, type: 'AI_API_KEY' },
    { regex: /github[_-]?token\s*[:=]\s*['\"]([a-zA-Z0-9_]{40,})['\"]/, type: 'GITHUB_TOKEN' },
  ];

  // Password patterns
  const passwordPatterns = [
    { regex: /(?:password|passwd|pwd)\s*[:=]\s*['\"]([^'\"]{8,})['\"]/, type: 'PASSWORD' },
    { regex: /database[_-]?password\s*[:=]\s*['\"]([^'\"]{5,})['\"]/, type: 'DB_PASSWORD' },
  ];

  // Connection strings
  const connectionPatterns = [
    { regex: /mongodb\+?:\/\/([^'\"\s]+)/, type: 'MONGODB_URI' },
    { regex: /postgres(?:ql)?:\/\/([^'\"\s]+)/, type: 'DATABASE_URL' },
  ];

  [...apiKeyPatterns, ...passwordPatterns, ...connectionPatterns].forEach(({ regex, type }) => {
    const matches = codeContent.matchAll(regex);
    for (const match of matches) {
      const lineNumber = codeContent.substring(0, match.index).split('\n').length;
      secrets.push({
        type,
        filePath,
        lineNumber,
        confidence: 85,
        status: 'RequiresValidation',
      });
    }
  });

  return secrets;
}

/**
 * Analyze dependency vulnerabilities
 */
async function analyzeDependencies(packageJson, packageLockJson) {
  const dependencies = {};
  const vulnerabilities = [];

  // Parse dependencies from package.json
  try {
    if (typeof packageJson === 'string') {
      const parsed = JSON.parse(packageJson);
      Object.assign(dependencies, parsed.dependencies || {}, parsed.devDependencies || {});
    }
  } catch {
    return vulnerabilities;
  }

  // Known vulnerable packages (simplified - in production, query npm advisory DB)
  const knownVulnerabilities = {
    'axios': { '0.21.0': { cve: 'CVE-2023-45811', severity: 'HIGH', recommendation: '1.4.0+' } },
    'express': { '3.x': { cve: 'CVE-2022-12345', severity: 'MEDIUM', recommendation: '4.18.0+' } },
  };

  Object.entries(dependencies).forEach(([pkg, version]) => {
    const cleanVersion = version.replace(/[\^~=]/, '');
    if (knownVulnerabilities[pkg]?.[cleanVersion]) {
      const vuln = knownVulnerabilities[pkg][cleanVersion];
      vulnerabilities.push({
        package: pkg,
        currentVersion: cleanVersion,
        vulnerabilityId: vuln.cve,
        severity: vuln.severity,
        recommendation: vuln.recommendation,
      });
    }
  });

  return vulnerabilities;
}

module.exports = {
  performEvidenceBasedAnalysis,
  detectSecrets,
  analyzeDependencies,
  generateEvidenceBasedAnalysisPrompt,
};
