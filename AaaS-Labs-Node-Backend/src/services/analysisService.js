const axios = require("axios");
require("dotenv").config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const MAX_FILES_FOR_ANALYSIS = 30;
const MAX_CHARS_PER_FILE = 3500;
const MAX_TOTAL_CHARS = 45000;

const extractGeminiText = (responseData) => {
  const parts = responseData?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new Error("Gemini returned an empty response");
  }
  return parts.map((part) => part.text || "").join("").trim();
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getRetryDelayMs = (message = "") => {
  const match = message.match(/Please retry in\s+([0-9.]+)s/i);
  if (!match) return null;

  const seconds = Number(match[1]);
  if (Number.isNaN(seconds) || seconds <= 0) return null;
  return Math.ceil(seconds * 1000);
};

const shouldSkipFile = (file = {}) => {
  if (file.isBinary) return true;

  const path = (file.path || "").toLowerCase();
  const blockedSuffixes = [
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".ico",
    ".pdf",
    ".zip",
    ".tar",
    ".gz",
    ".lock",
    ".min.js",
    ".map",
  ];

  return blockedSuffixes.some((suffix) => path.endsWith(suffix));
};

const callGemini = async (prompt, config = {}) => {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing in environment variables");
  }

  const maxRetries = config.maxRetries ?? 1;
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      const response = await axios.post(
        `${GEMINI_URL}?key=${GEMINI_API_KEY}`,
        {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: config.temperature ?? 0.2,
            maxOutputTokens: config.maxOutputTokens ?? 2048,
          },
        },
        {
          headers: {
            "Content-Type": "application/json",
          },
          timeout: config.timeout ?? 45000,
        },
      );

      return extractGeminiText(response.data);
    } catch (error) {
      const status = error.response?.status;
      const details = error.response?.data?.error?.message || error.message;

      if ((status === 429 || status === 503) && attempt < maxRetries) {
        const retryDelayMs = getRetryDelayMs(details) || 30000;
        await sleep(retryDelayMs);
        attempt += 1;
        continue;
      }

      const wrappedError = new Error(
        `Gemini request failed${status ? ` (HTTP ${status})` : ""}: ${details}`
      );
      wrappedError.status = status || 500;
      throw wrappedError;
    }
  }
};

/**
 * Generates a prompt for code security analysis.
 * @param {string} codeSnippet - The code to analyze.
 * @param {string} language - The programming language of the code (optional).
 * @returns {string} The formatted prompt.
 */
function generateCodeAnalysisPrompt(codeSnippet, language = "") {
  return `
You are a security analysis expert. Analyze the following code and provide top 10 OWASP potential security vulnerabilities in JSON format. Each vulnerability should have a severity level (HIGH, MEDIUM, LOW).

Return the response in this exact JSON structure:
{
  "vulnerabilities": [
    {
      "title": "string",
      "severity": "string",
      "description": "string",
      "impact": "string",
      "remediation": "string"
    }
  ]
}

Code to analyze:
\`\`\`${language || "text"}
${codeSnippet}
\`\`\`

Provide your response as a valid JSON object only, with no additional text or explanations.`;
}

/**
 * Analyzes a given code snippet for security vulnerabilities.
 * @param {string} codeSnippet - The code to analyze.
 * @param {string} language - The programming language of the code (optional).
 * @returns {Promise<string>} The security analysis report.
 */
async function analyzeCode(codeSnippet, language = "") {
  const prompt = generateCodeAnalysisPrompt(codeSnippet, language);

  try {
    return await callGemini(prompt, {
      temperature: 0.1,
      maxOutputTokens: 3072,
    });
  } catch (error) {
    console.error("Error in analysisService:", error);
    throw error;
  }
}

/**
 * Detects programming language based on file extension.
 * @param {string} filePath - The file path.
 * @returns {string} - Detected language.
 */
function detectLanguage(filePath) {
  const extensionMap = {
    js: "JavaScript",
    json: "JSON",
    py: "Python",
    ts: "TypeScript",
    java: "Java",
    cpp: "C++",
    cs: "C#",
    go: "Go",
    php: "PHP",
    rb: "Ruby",
  };

  const ext = filePath.split(".").pop();
  return extensionMap[ext] || "Unknown";
}

/**
 * Generates a dynamic prompt for AI analysis.
 * @param {Array} codeFiles - List of code files (path + content).
 * @param {string} question - User's question.
 * @returns {string} - The formatted prompt.
 */
function generateAnswerCodeQueriesPrompt(codeFiles, question = "") {
  let formattedCode = codeFiles
    .map((file) => {
      const language = detectLanguage(file.path);
      return `### File: ${file.path} (${language})\n\`\`\`${language}\n${file.content}\n\`\`\`\n`;
    })
    .join("\n");

  // TODO: Improvise the prompt
  return `
You are a software analysis expert. Analyze the following codebase consisting of multiple files.

${
  question
    ? `User's question: ${question}`
    : "Provide an overview of what this code does."
}

Codebase:
${formattedCode}

Respond in structured JSON format:
{
  "summary": "Brief summary of the entire codebase",
  "key_features": ["Feature 1", "Feature 2", "Feature 3"],
  "potential_issues": ["Issue 1", "Issue 2"],
  "best_practices": ["Suggestion 1", "Suggestion 2"]
}
If security concerns are relevant, include them under "potential_issues". If the user asks a specific question, answer it concisely.
  `;
}

function shrinkCodeFilesForPrompt(codeFiles = []) {
  const filtered = codeFiles.filter((file) => {
    if (!file || typeof file.path !== "string") return false;
    if (typeof file.content !== "string") return false;
    return !shouldSkipFile(file);
  });

  const selected = filtered.slice(0, MAX_FILES_FOR_ANALYSIS);
  const truncated = [];
  let totalChars = 0;

  for (const file of selected) {
    if (totalChars >= MAX_TOTAL_CHARS) break;

    const remaining = MAX_TOTAL_CHARS - totalChars;
    const contentLimit = Math.min(MAX_CHARS_PER_FILE, remaining);
    const originalContent = file.content || "";
    const trimmedContent = originalContent.slice(0, contentLimit);

    truncated.push({
      path: file.path,
      content:
        originalContent.length > trimmedContent.length
          ? `${trimmedContent}\n/* [content truncated for quota safety] */`
          : trimmedContent,
      isBinary: Boolean(file.isBinary),
    });

    totalChars += trimmedContent.length;
  }

  return {
    files: truncated,
    meta: {
      received: codeFiles.length,
      consideredTextFiles: filtered.length,
      sentToModel: truncated.length,
      skipped: codeFiles.length - filtered.length,
      totalChars,
    },
  };
}

/**
 * Analyzes multiple code files using Gemini API.
 * @param {Array} codeFiles - List of code files.
 * @param {string} question - User's question.
 * @returns {Promise<string>} - The analysis report.
 */
async function getQueryAboutCode(codeFiles, question = "") {
  const { files, meta } = shrinkCodeFilesForPrompt(codeFiles);

  if (!files.length) {
    throw new Error(
      "No text files were available for analysis after filtering binary/unsupported files."
    );
  }

  const prompt = `${generateAnswerCodeQueriesPrompt(files, question)}

Analysis context:
- Received files: ${meta.received}
- Text files considered: ${meta.consideredTextFiles}
- Files sent to model: ${meta.sentToModel}
- Approx chars sent: ${meta.totalChars}
`;

  try {
    return await callGemini(prompt, {
      temperature: 0.2,
      maxOutputTokens: 3072,
      maxRetries: 1,
    });
  } catch (error) {
    console.error("Error in analysisService:", error);
    throw error;
  }
}

module.exports = { analyzeCode, getQueryAboutCode };
