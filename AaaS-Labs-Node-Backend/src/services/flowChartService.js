const axios = require("axios");
const { cleanMermaid, escapeMermaidLabel, renderAndSaveMermaid } = require("../lib/mermaidRenderer");
const path = require("path");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const extractMermaid = (rawText = "") => {
  const cleaned = cleanMermaid(rawText);
  // Escape special characters in all node labels
  return escapeSpecialCharactersInMermaid(cleaned);
};

const escapeSpecialCharactersInMermaid = (mermaidCode = '') => {
  // This function wraps all node labels in double quotes and escapes special characters
  // to prevent syntax errors when rendering.
  // It looks for patterns like A[label], B(label), C{label}
  return mermaidCode.replace(/([A-Z0-9_]+)\[([^\]]*)\]/gi, (match, id, label) => {
    return `${id}["${escapeMermaidLabel(label)}"]`;
  }).replace(/([A-Z0-9_]+)\(([^)]*)\)/gi, (match, id, label) => {
    return `${id}("${escapeMermaidLabel(label)}")`;
  }).replace(/([A-Z0-9_]+){([^}]*)}/gi, (match, id, label) => {
    return `${id}{"${escapeMermaidLabel(label)}"}`;
  });
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createFallbackMermaid = (text = "", type = "summary") => {
  const label = text && text.length > 60 ? `${text.slice(0, 57)}...` : text;
  const escapedLabel = escapeMermaidLabel(label);

  if (type === "technical") {
    return cleanMermaid(`flowchart TD
      A["Trigger: ${escapedLabel || "Scan"}"] --> B["1. GitHub Auth"]
      B --> C["2. Repo Clone"]
      C --> D["3. Static Analysis"]
      D --> E{"4. Issues Found?"}
      E -- Yes --> F["5. Generate Findings"]
      E -- No --> G["5. Mark as Clean"]
      F --> H["6. Finalize Report"]
      G --> H`);
  }

  return cleanMermaid(`flowchart TD
    A["User Request"] --> B["1. Analyze Project"]
    B --> C["2. Security Scan"]
    C --> D{"3. Review Findings"}
    D -- Alert --> E["4. Recommendation"]
    D -- Pass --> F["4. Secure State"]
    E --> G["5. PDF Report"]
    F --> G`);
};

const callGeminiForMermaid = async (prompt) => {
  const maxRetries = 3;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await axios.post(
        `${GEMINI_URL}?key=${GEMINI_API_KEY}`,
        {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 1000,
          },
        },
        {
          headers: { "Content-Type": "application/json" },
          timeout: 45000,
        }
      );

      const generatedText = response.data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim();

      if (!generatedText) {
        throw new Error("Gemini returned an empty response");
      }

      return extractMermaid(generatedText);
    } catch (error) {
      const status = error.response?.status;
      const isRetriable = status === 429 || status === 503;

      if (isRetriable && attempt < maxRetries) {
        const backoffMs = 2000 * (attempt + 1);
        await sleep(backoffMs);
        continue;
      }
      throw error;
    }
  }
};

/**
 * Generate a summary flowchart (high level)
 */
exports.generateSummaryFlowChart = async (analysisText) => {
  if (!GEMINI_API_KEY) return createFallbackMermaid(analysisText, "summary");

  const prompt = `Generate a high-level summary flowchart (Mermaid.js) for this security analysis:
${analysisText}

Requirements:
1. Use "flowchart TD".
2. Use simple alphanumeric IDs for nodes (e.g., A, B, C).
3. Number the steps in the labels (e.g., A[1. Start Scan]).
4. Keep it to 5-8 major steps.
5. Return ONLY the Mermaid code. No markdown fences or explanation.`;

  try {
    return await callGeminiForMermaid(prompt);
  } catch (error) {
    console.warn("Summary flowchart generation failed, using fallback:", error.message);
    return createFallbackMermaid(analysisText, "summary");
  }
};

/**
 * Generate a technical flowchart (deep dive)
 */
exports.generateTechnicalFlowChart = async (analysisText) => {
  if (!GEMINI_API_KEY) return createFallbackMermaid(analysisText, "technical");

  const prompt = `Generate a detailed technical workflow flowchart (Mermaid.js) based on this security analysis:
${analysisText}

Requirements:
1. Use "flowchart TD".
2. Use simple alphanumeric IDs for nodes (e.g., S1, S2, D1).
3. Show technical components (e.g., API, Auth, Database, Static Analysis).
4. Include at least one decision node {?}.
5. Return ONLY the Mermaid code. No markdown fences or explanation.`;

  try {
    return await callGeminiForMermaid(prompt);
  } catch (error) {
    console.warn("Technical flowchart generation failed, using fallback:", error.message);
    return createFallbackMermaid(analysisText, "technical");
  }
};


/**
 * Render and save both flowcharts for a specific workflow run
 */
exports.renderAndSaveFlowcharts = async (analysisText, workflowId, workflowName) => {
  const summaryMmd = await exports.generateSummaryFlowChart(analysisText);
  const technicalMmd = await exports.generateTechnicalFlowChart(analysisText);

  // Professional styling configuration
  const styling = `
    %%{init: {'theme': 'neutral', 'themeVariables': { 'primaryColor': '#00d4ff', 'primaryTextColor': '#333', 'primaryBorderColor': '#00d4ff', 'lineColor': '#00d4ff', 'secondaryColor': '#006699', 'tertiaryColor': '#f8f9fa' }}}%%
  `;

  const finalSummaryMmd = styling + summaryMmd;
  const finalTechnicalMmd = styling + technicalMmd;

  // Use sanitized workflow name for folder as requested
  const safeName = (workflowName || workflowId || "workflow").replace(/[^a-z0-9]/gi, "_");
  const baseDir = path.join(process.cwd(), "reports", "flowchart", safeName);

  const summaryPath = path.join(baseDir, "summary_flowchart.svg");
  const technicalPath = path.join(baseDir, "technical_flowchart.svg");

  console.log(`[MermaidRenderer] Rendering flowcharts for workflow ${safeName}...`);
  const summaryResult = await renderAndSaveMermaid(finalSummaryMmd, summaryPath, { theme: 'neutral', backgroundColor: '#f8f9fa' });
  
  let technicalResult;
  try {
    technicalResult = await renderAndSaveMermaid(finalTechnicalMmd, technicalPath, { theme: 'neutral', backgroundColor: '#f8f9fa' });
  } catch (err) {
    console.error("[MermaidRenderer] Technical flowchart failed, trying fallback...", err.message);
    const technicalFallbackMmd = styling + createFallbackMermaid(analysisText, "technical");
    technicalResult = await renderAndSaveMermaid(technicalFallbackMmd, technicalPath.replace('.svg', '-fallback.svg'), { theme: 'neutral', backgroundColor: '#f8f9fa' });
  }

  // Return relative URLs for the frontend
  const baseUrl = `/reports/flowchart/${safeName}`;
  return {
    summary: summaryResult.svgPath,
    technical: technicalResult?.svgPath || null,
    summaryPng: `${baseUrl}/summary_flowchart.png`,
    technicalPng: `${baseUrl}/technical_flowchart.png`,
    summaryMmd: finalSummaryMmd,
    technicalMmd: technicalResult ? finalTechnicalMmd : null
  };
};

// Legacy support
exports.generateFlowChart = exports.generateSummaryFlowChart;

