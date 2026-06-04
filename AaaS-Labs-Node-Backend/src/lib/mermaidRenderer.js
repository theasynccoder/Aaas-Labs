const { exec } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const execAsync = promisify(exec);

const RENDER_DIR = path.join(process.cwd(), 'temp');
const FAILED_MERMAID_DIR = path.join(RENDER_DIR, 'failed-mermaid');
const DEBUG_SVG_DIR = path.join(RENDER_DIR, 'debug-svg');
const MERMAID_CONFIG_PATH = path.join(__dirname, 'mermaid.config.json');
const DEFAULT_MERMAID = 'flowchart TD\nA[Start] --> B[End]';

const DIAGRAM_DECLARATION_LINE =
  /^\s*(flowchart\s+(?:TD|TB|BT|RL|LR)|graph\s+(?:TD|TB|BT|RL|LR)|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|requirementDiagram|gitGraph|C4Context)\s*.*$/i;

const INIT_DIRECTIVE_LINE = /^\s*%%\{/;

const STANDARD_INIT_DIRECTIVE = `%%{init: {"theme":"neutral","themeVariables":{"primaryTextColor":"#000000","secondaryTextColor":"#000000","tertiaryTextColor":"#000000","textColor":"#000000","fontFamily":"Arial, Helvetica, sans-serif","primaryColor":"#e8f4fc","primaryBorderColor":"#333333","lineColor":"#006699","mainBkg":"#ffffff","nodeBorder":"#333333","titleColor":"#000000","edgeLabelBackground":"#ffffff"},"flowchart":{"htmlLabels":false},"fontFamily":"Arial, Helvetica, sans-serif"}}%%`;

const ensureRenderDir = async () => {
  await fs.promises.mkdir(RENDER_DIR, { recursive: true });
  await fs.promises.mkdir(DEBUG_SVG_DIR, { recursive: true });
};

const escapeMermaidLabel = (label = '') => {
  if (!label) return '';
  return label
    .replace(/"/g, "'")
    .replace(/\//g, ' slash ')
    .replace(/&/g, 'and')
    .replace(/\|/g, 'or')
    .replace(/</g, 'lt')
    .replace(/>/g, 'gt');
};

const stripMarkdownFences = (code = '') =>
  String(code)
    .replace(/```mermaid\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();

/**
 * Strip custom %%{init}%% blocks — mmdc uses mermaid.config.json for theme/htmlLabels.
 */
const stripInitDirectives = (code) => {
  const lines = code.split('\n');
  return lines.filter((line) => !INIT_DIRECTIVE_LINE.test(line.trim())).join('\n').trim();
};

const sanitizeMermaid = (code = '', options = {}) => {
  const { log = true, label = 'diagram' } = options;
  const original = String(code ?? '');

  let working = stripMarkdownFences(original);
  working = stripInitDirectives(working);

  if (!working) {
    if (log) {
      console.log(`[MermaidRenderer] (${label}) Original Mermaid:\n(empty)`);
      console.log(`[MermaidRenderer] (${label}) Sanitized Mermaid:\n${DEFAULT_MERMAID}`);
    }
    return DEFAULT_MERMAID;
  }

  working = working.replace(/;\s*(?=[A-Za-z0-9_])/g, '\n');

  const rawLines = working.split('\n');
  const bodyLines = [];
  let primaryDeclaration = null;
  let duplicateDeclarationsRemoved = 0;

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (DIAGRAM_DECLARATION_LINE.test(trimmed)) {
      if (!primaryDeclaration) {
        primaryDeclaration = trimmed.replace(/\s+/g, ' ');
      } else {
        duplicateDeclarationsRemoved += 1;
      }
      continue;
    }

    bodyLines.push(line.replace(/\s+$/, ''));
  }

  if (!primaryDeclaration) {
    primaryDeclaration = 'flowchart TD';
  }

  const sanitized = [primaryDeclaration, ...bodyLines].join('\n').trim();

  if (log) {
    console.log(`[MermaidRenderer] (${label}) Original Mermaid:\n${original}`);
    console.log(`[MermaidRenderer] (${label}) Sanitized Mermaid:\n${sanitized}`);
    if (duplicateDeclarationsRemoved > 0) {
      console.warn(
        `[MermaidRenderer] (${label}) Removed ${duplicateDeclarationsRemoved} duplicate diagram declaration(s)`
      );
    }
  }

  return sanitized || DEFAULT_MERMAID;
};

const cleanMermaid = (code = '') => sanitizeMermaid(code, { label: 'cleanMermaid' });

/**
 * Analyze SVG structure for text rendering diagnostics.
 */
const analyzeSvgContent = (svgContent = '') => {
  const textTags = (svgContent.match(/<text[\s/>]/gi) || []).length;
  const tspanTags = (svgContent.match(/<tspan[\s/>]/gi) || []).length;
  const foreignObjectTags = (svgContent.match(/<foreignObject[\s/>]/gi) || []).length;
  const visibleForeignObjects = (
    svgContent.match(/<foreignObject[^>]*width="(?!0")[^"]+"[^>]*height="(?!0")/gi) || []
  ).length;
  const nodeLabels = (svgContent.match(/class="nodeLabel"/gi) || []).length;
  const edgeLabels = (svgContent.match(/class="edgeLabel"/gi) || []).length;
  const clusterLabels = (svgContent.match(/class="cluster-label"/gi) || []).length;

  const fontFamilies = [
    ...new Set(
      [...svgContent.matchAll(/font-family:\s*([^;}"']+)/gi)].map((m) => m[1].trim())
    ),
  ];

  const usesHtmlLabels = visibleForeignObjects > 0 && nodeLabels > 0;

  return {
    textTags,
    tspanTags,
    foreignObjectTags,
    visibleForeignObjects,
    nodeLabels,
    edgeLabels,
    clusterLabels,
    fontFamilies,
    usesHtmlLabels,
    estimatedLabels: Math.max(nodeLabels + edgeLabels + clusterLabels, textTags),
  };
};

const logSvgDiagnostics = (label, analysis, phase) => {
  console.log(`[MermaidRenderer] (${label}) SVG diagnostics [${phase}]:`);
  console.log(`[MermaidRenderer]    <text> elements: ${analysis.textTags}`);
  console.log(`[MermaidRenderer]    <tspan> elements: ${analysis.tspanTags}`);
  console.log(`[MermaidRenderer]    <foreignObject> elements: ${analysis.foreignObjectTags} (${analysis.visibleForeignObjects} with size)`);
  console.log(`[MermaidRenderer]    nodeLabel markers: ${analysis.nodeLabels}`);
  console.log(`[MermaidRenderer]    edgeLabel markers: ${analysis.edgeLabels}`);
  console.log(`[MermaidRenderer]    estimated labels: ${analysis.estimatedLabels}`);
  console.log(`[MermaidRenderer]    font-family declarations: ${analysis.fontFamilies.join(' | ') || '(none)'}`);
  console.log(`[MermaidRenderer]    uses HTML labels (foreignObject): ${analysis.usesHtmlLabels}`);
};

/**
 * Post-process SVG: enforce readable text colors and Arial font for native SVG text.
 */
const postProcessSvgForRasterization = (svgContent) => {
  let svg = svgContent;

  if (!/font-family/i.test(svg)) {
    svg = svg.replace(
      /<svg([^>]*)>/i,
      '<svg$1><style>text,tspan{font-family:Arial,Helvetica,sans-serif;fill:#000000;}</style>'
    );
  }

  svg = svg.replace(/fill:\s*#f8f9fa/gi, 'fill:#ffffff');
  svg = svg.replace(/fill:\s*#fff(?![0-9a-f])/gi, 'fill:#000000');

  return svg;
};

const saveRawSvgCopy = async (svgContent, label) => {
  await ensureRenderDir();
  const stamp = `${Date.now()}-${label.replace(/[^a-z0-9]/gi, '_')}`;
  const debugPath = path.join(DEBUG_SVG_DIR, `${stamp}-raw.svg`);
  await fs.promises.writeFile(debugPath, svgContent, 'utf-8');
  console.log(`[MermaidRenderer] Raw SVG saved: ${debugPath}`);
  return debugPath;
};

const logInvalidMermaidSource = async (original, sanitized, error, label = 'diagram') => {
  await fs.promises.mkdir(FAILED_MERMAID_DIR, { recursive: true });
  const stamp = `${Date.now()}-${label.replace(/[^a-z0-9]/gi, '_')}`;
  const debugPath = path.join(FAILED_MERMAID_DIR, `${stamp}.mmd`);
  const debugContent = [
    `// Render failed: ${error?.message || 'unknown error'}`,
    `// Timestamp: ${new Date().toISOString()}`,
    '',
    '// ========== ORIGINAL ==========',
    original || '(empty)',
    '',
    '// ========== SANITIZED ==========',
    sanitized || '(empty)',
    '',
  ].join('\n');

  await fs.promises.writeFile(debugPath, debugContent, 'utf-8');
  console.error(`[MermaidRenderer] Invalid Mermaid source saved: ${debugPath}`);
};

/**
 * Rasterize SVG with Puppeteer (preserves foreignObject / HTML labels).
 */
const convertSvgToPngWithPuppeteer = async (svgContent, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff', label = 'diagram' } = options;
  const puppeteer = require('puppeteer');

  const analysis = analyzeSvgContent(svgContent);
  const viewportWidth = Math.min(Math.max(width, 800), 2400);
  const viewportHeight = Math.min(Math.max(Math.round(viewportWidth * 1.4), 600), 3200);

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      background: ${backgroundColor};
      font-family: Arial, Helvetica, sans-serif;
      padding: 16px;
    }
    svg {
      max-width: 100%;
      height: auto;
      display: block;
    }
    .nodeLabel, .edgeLabel, .label, span, p {
      color: #000000 !important;
      fill: #000000 !important;
    }
  </style>
</head>
<body>${svgContent}</body>
</html>`;

  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--font-render-hinting=none'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({
      width: viewportWidth,
      height: viewportHeight,
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });

    const svgHandle = await page.$('svg');
    if (!svgHandle) {
      throw new Error('No SVG element found in Puppeteer page');
    }

    const pngBuffer = await svgHandle.screenshot({
      type: 'png',
      omitBackground: false,
    });

    const renderedLabelEstimate = await page.evaluate(() => {
      const nodes = document.querySelectorAll('.nodeLabel, .edgeLabel, .cluster-label p, .label span');
      let count = 0;
      nodes.forEach((el) => {
        if ((el.textContent || '').trim()) count += 1;
      });
      return count;
    });

    console.log(`[MermaidRenderer] (${label}) Puppeteer PNG: ${pngBuffer.length} bytes`);
    console.log(
      `[MermaidRenderer] (${label}) PNG render estimate: ${renderedLabelEstimate} visible text labels (SVG had ~${analysis.estimatedLabels})`
    );

    return { pngBuffer: Buffer.from(pngBuffer), renderedLabelEstimate, method: "puppeteer" };
  } finally {
    await browser.close();
  }
};

/**
 * Rasterize with Sharp (works when labels are native SVG <text>, not foreignObject).
 */
const convertSvgToPngWithSharp = async (svgContent, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff', label = 'diagram' } = options;

  const processed = postProcessSvgForRasterization(svgContent);
  const pngBuffer = await sharp(Buffer.from(processed), { density: 300 })
    .flatten({ background: backgroundColor })
    .resize(width, null, { fit: 'contain', background: backgroundColor })
    .png({ compressionLevel: 9 })
    .toBuffer();

  console.log(`[MermaidRenderer] (${label}) Sharp PNG: ${pngBuffer.length} bytes`);
  return { pngBuffer: Buffer.from(pngBuffer), renderedLabelEstimate: null, method: "sharp" };
};

/**
 * Convert SVG file → PNG with diagnostics and Puppeteer fallback for HTML labels.
 */
const convertSvgToPng = async (svgFilePath, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff', label = path.basename(svgFilePath, '.svg') } =
    options;

  if (!fs.existsSync(svgFilePath)) {
    throw new Error(`SVG file not found for conversion: ${svgFilePath}`);
  }

  let svgContent = await fs.promises.readFile(svgFilePath, 'utf-8');
  await saveRawSvgCopy(svgContent, label);

  const analysis = analyzeSvgContent(svgContent);
  logSvgDiagnostics(label, analysis, 'before conversion');

  const preferPuppeteer = analysis.usesHtmlLabels || analysis.visibleForeignObjects > 2;

  let result;
  if (preferPuppeteer) {
    console.log(
      `[MermaidRenderer] (${label}) Using Puppeteer (HTML/foreignObject labels detected — Sharp cannot render them)`
    );
    result = await convertSvgToPngWithPuppeteer(svgContent, { width, backgroundColor, label });
  } else {
    try {
      result = await convertSvgToPngWithSharp(svgContent, { width, backgroundColor, label });
      if (analysis.estimatedLabels > 0 && analysis.textTags === 0) {
        throw new Error('Sharp path: no SVG text elements but labels expected');
      }
    } catch (sharpErr) {
      console.warn(`[MermaidRenderer] (${label}) Sharp failed, falling back to Puppeteer:`, sharpErr.message);
      result = await convertSvgToPngWithPuppeteer(svgContent, { width, backgroundColor, label });
    }
  }

  const pngDebugPath = path.join(DEBUG_SVG_DIR, `${Date.now()}-${label}-output.png`);
  await fs.promises.writeFile(pngDebugPath, result.pngBuffer);
  console.log(`[MermaidRenderer] (${label}) PNG saved for manual verification: ${pngDebugPath}`);

  return Buffer.from(result.pngBuffer);
};

const runMmdc = async (inputFile, outputSvg, options = {}) => {
  const { theme = 'neutral', backgroundColor = '#ffffff', label } = options;
  const configArg = fs.existsSync(MERMAID_CONFIG_PATH)
    ? `-c "${MERMAID_CONFIG_PATH}"`
    : '';

  const cmd = `npx mmdc -i "${inputFile}" -o "${outputSvg}" ${configArg} -t ${theme} -b "${backgroundColor}" -s 2`.replace(
    /\s+/g,
    ' '
  );

  console.log(`[MermaidRenderer] (${label}) mmdc command: ${cmd}`);
  const { stdout, stderr } = await execAsync(cmd, { maxBuffer: 10 * 1024 * 1024 });
  if (stdout) console.log('[MermaidRenderer] mmdc stdout:', stdout);
  if (stderr) console.warn('[MermaidRenderer] mmdc stderr:', stderr);
};

const renderMermaidToImage = async (mermaidCode, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff', theme = 'neutral', label = 'inline' } = options;
  const original = String(mermaidCode ?? '');

  await ensureRenderDir();

  const timestamp = Date.now();
  const inputFile = path.join(RENDER_DIR, `diagram-${timestamp}.mmd`);
  const svgFile = path.join(RENDER_DIR, `diagram-${timestamp}.svg`);
  const sanitized = sanitizeMermaid(original, { label });

  try {
    await fs.promises.writeFile(inputFile, sanitized, 'utf-8');
    await runMmdc(inputFile, svgFile, { theme, backgroundColor, label });

    if (!fs.existsSync(svgFile)) {
      throw new Error(`Mermaid CLI completed but SVG was not generated at ${svgFile}`);
    }

    let svgContent = await fs.promises.readFile(svgFile, 'utf-8');
    const postAnalysis = analyzeSvgContent(svgContent);
    logSvgDiagnostics(label, postAnalysis, 'after mmdc');

    if (postAnalysis.usesHtmlLabels) {
      console.warn(
        `[MermaidRenderer] (${label}) mmdc still produced HTML labels — Puppeteer will be used for PNG`
      );
    }

    return await convertSvgToPng(svgFile, { width, backgroundColor, label });
  } catch (error) {
    await logInvalidMermaidSource(original, sanitized, error, label);
    throw error;
  } finally {
    await fs.promises.unlink(inputFile).catch(() => {});
  }
};

const renderAndSaveMermaid = async (mermaidCode, outputPath, options = {}) => {
  const { theme = 'neutral', backgroundColor = '#f8f9fa', label = path.basename(outputPath, '.svg') } =
    options;
  const original = String(mermaidCode ?? '');

  await ensureRenderDir();

  const timestamp = Date.now();
  const inputFile = path.join(RENDER_DIR, `diagram-${timestamp}.mmd`);
  const sanitized = sanitizeMermaid(original, { label });
  const pngPath = outputPath.replace('.svg', '.png');

  try {
    const outputDir = path.dirname(outputPath);
    await fs.promises.mkdir(outputDir, { recursive: true });

    await fs.promises.writeFile(inputFile, sanitized, 'utf-8');
    await runMmdc(inputFile, outputPath, { theme, backgroundColor, label });

    if (!fs.existsSync(outputPath)) {
      throw new Error(`SVG was not generated at ${outputPath}`);
    }

    let svgContent = await fs.promises.readFile(outputPath, 'utf-8');
    svgContent = postProcessSvgForRasterization(svgContent);
    await fs.promises.writeFile(outputPath, svgContent, 'utf-8');
    await saveRawSvgCopy(svgContent, `${label}-processed`);

    const postAnalysis = analyzeSvgContent(svgContent);
    logSvgDiagnostics(label, postAnalysis, 'after mmdc');

    console.log(`[MermaidRenderer] Generating PNG at ${pngPath}`);
    const pngBuffer = await convertSvgToPng(outputPath, {
      width: 1200,
      backgroundColor,
      label,
    });
    await fs.promises.writeFile(pngPath, pngBuffer);

    return {
      success: true,
      svgPath: outputPath,
      pngPath,
      mermaidCode: sanitized,
      svgDiagnostics: postAnalysis,
    };
  } catch (error) {
    await logInvalidMermaidSource(original, sanitized, error, label);
    throw error;
  } finally {
    await fs.promises.unlink(inputFile).catch(() => {});
  }
};

/**
 * Load best raster image for PDF: prefer verified PNG, fall back to SVG conversion.
 */
const getFlowchartRasterBuffer = async (filePath, options = {}) => {
  let absolutePath = filePath;
  if (filePath.startsWith('/reports/')) {
    absolutePath = path.join(process.cwd(), filePath);
  }

  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Flowchart file not found: ${absolutePath}`);
  }

  const ext = path.extname(absolutePath).toLowerCase();
  const label = options.label || path.basename(absolutePath);

  if (ext === '.png') {
    const pngBuffer = await fs.promises.readFile(absolutePath);
    console.log(`[MermaidRenderer] (${label}) Using existing PNG (${pngBuffer.length} bytes)`);
    return pngBuffer;
  }

  if (ext === '.svg') {
    return convertSvgToPng(absolutePath, { ...options, label });
  }

  return fs.promises.readFile(absolutePath);
};

module.exports = {
  renderMermaidToImage,
  renderAndSaveMermaid,
  convertSvgToPng,
  getFlowchartRasterBuffer,
  sanitizeMermaid,
  cleanMermaid,
  escapeMermaidLabel,
  analyzeSvgContent,
  logInvalidMermaidSource,
  MERMAID_CONFIG_PATH,
  DEFAULT_MERMAID,
};
