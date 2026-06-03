const analysisService = require("../services/analysisService");

const parseJsonIfPossible = (value) => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

exports.analyzeCode = async (req, res) => {
  try {
    const { code, language } = req.body;
    if (!code) {
      return res.status(400).json({ error: "Code is required" });
    }

    console.log("[code/security] Analysis request received");
    const analysisReport = await analysisService.analyzeCode(code, language);
    const parsed = parseJsonIfPossible(analysisReport);
    res.json({ analysis: parsed || analysisReport });
  } catch (error) {
    console.error("Error analyzing code:", error);
    res
      .status(error.status || 500)
      .json({ error: error.message || "Failed to analyze code" });
  }
};

exports.getQueryAboutCode = async (req, res) => {
  try {
    const { code, question } = req.body;

    if (!Array.isArray(code) || code.length === 0) {
      return res
        .status(400)
        .json({ error: "Code files are required in an array." });
    }

    console.log(
      `[code/query] Request received with ${code.length} files and question length ${
        (question || "").length
      }`
    );

    const analysisReport = await analysisService.getQueryAboutCode(code, question);
    const parsed = parseJsonIfPossible(analysisReport);

    if (parsed && typeof parsed === "object") {
      return res.json({ response: parsed });
    }

    return res.json({
      response: {
        summary: typeof analysisReport === "string" ? analysisReport : "No summary returned.",
        key_features: [],
        potential_issues: [],
        best_practices: [],
      },
    });
  } catch (error) {
    console.error("Error answering code queries:", error);
    res
      .status(error.status || 500)
      .json({ error: error.message || "Failed to answer code queries" });
  }
};
