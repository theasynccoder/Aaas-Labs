const { exec } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const execAsync = promisify(exec);
const RENDER_DIR = path.join(process.cwd(), 'temp');
const DEFAULT_MERMAID = 'flowchart TD\nA[Start] --> B[End]';

const ensureRenderDir = async () => {
  await fs.promises.mkdir(RENDER_DIR, { recursive: true });
};

const escapeMermaidLabel = (label = '') => {
  if (!label) return '';
  // Escape special characters that can break Mermaid syntax
  // When using quoted labels ["label"], we mostly just need to escape the quotes
  return label
    .replace(/"/g, "'")        // Replace double quotes with single quotes
    .replace(/\//g, ' slash ')  // Replace slashes with word
    .replace(/&/g, 'and')       // Replace ampersands
    .replace(/\|/g, 'or')       // Replace pipes
    .replace(/</g, 'lt')        // Replace less than
    .replace(/>/g, 'gt');       // Replace greater than
};

const cleanMermaid = (code = '') => {
  let cleaned = code
    .replace(/```mermaid/g, '')
    .replace(/```/g, '')
    .replace(/;/g, '\n')
    .trim();

  if (!cleaned) {
    return DEFAULT_MERMAID;
  }

  // Ensure it starts with flowchart TD if it doesn't have a header
  if (!/^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram|erDiagram|journey|gantt|pie|requirementDiagram)\s+/i.test(cleaned)) {
    cleaned = `flowchart TD\n${cleaned}`;
  }

  return cleaned;
};

/**
 * Convert SVG file to PNG buffer
 * @param {string} svgFilePath - Path to SVG file
 * @param {object} options - Options for conversion
 * @returns {Promise<Buffer>} PNG buffer
 */
const convertSvgToPng = async (svgFilePath, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff' } = options;

  try {
    if (!fs.existsSync(svgFilePath)) {
      throw new Error(`SVG file not found for conversion: ${svgFilePath}`);
    }

    const svgBuffer = await fs.promises.readFile(svgFilePath);
    
    // Convert SVG to PNG using sharp
    // We use flatten() to ensure we have a solid background if needed
    // and .png({ compressionLevel: 9, adaptiveFiltering: true }) for compatibility
    let pngBuffer = await sharp(svgBuffer, { density: 300 })
      .flatten({ background: backgroundColor })
      .resize(width, null, { fit: 'contain', background: backgroundColor })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();

    console.log(`[MermaidRenderer] SVG converted to PNG (${svgFilePath}), buffer size: ${pngBuffer.length}`);
    return pngBuffer;
  } catch (error) {
    console.error('[MermaidRenderer] SVG to PNG conversion error:', error);
    throw error;
  }
};

/**
 * Render Mermaid diagram to SVG file and return PNG buffer
 * @param {string} mermaidCode - Mermaid diagram code
 * @param {object} options - Rendering options
 * @returns {Promise<Buffer>} PNG buffer of rendered diagram
 */
const renderMermaidToImage = async (mermaidCode, options = {}) => {
  const { width = 1200, backgroundColor = '#ffffff', theme = 'dark' } = options;

  await ensureRenderDir();

  const timestamp = Date.now();
  const inputFile = path.join(RENDER_DIR, `diagram-${timestamp}.mmd`);
  const svgFile = path.join(RENDER_DIR, `diagram-${timestamp}.svg`);
  const cleanedMermaid = cleanMermaid(mermaidCode);

  try {
    await fs.promises.writeFile(inputFile, cleanedMermaid, 'utf-8');

    // Render to SVG first using mmdc
    const cmd = `npx mmdc -i "${inputFile}" -o "${svgFile}" -t ${theme} -b "${backgroundColor}" -s 2`;
    console.log('[MermaidRenderer] executing command:', cmd);
    const { stdout, stderr } = await execAsync(cmd);
    
    if (stdout) console.log('[MermaidRenderer] mmdc stdout:', stdout);
    if (stderr) console.warn('[MermaidRenderer] mmdc stderr:', stderr);

    if (!fs.existsSync(svgFile)) {
      throw new Error(`Mermaid CLI completed but SVG was not generated at ${svgFile}`);
    }

    // Convert SVG to PNG
    const pngBuffer = await convertSvgToPng(svgFile, { width, backgroundColor: '#f8f9fa' });
    return pngBuffer;

  } catch (error) {
    console.error('[MermaidRenderer] Mermaid rendering error:', error);
    throw error;
  } finally {
    // Clean up temporary files
    await fs.promises.unlink(inputFile).catch(() => {});
    await fs.promises.unlink(svgFile).catch(() => {});
  }
};

/**
 * Render Mermaid and save SVG and PNG to a persistent location
 * @param {string} mermaidCode - Mermaid diagram code
 * @param {string} outputPath - Path where SVG should be saved
 * @param {object} options - Rendering options
 * @returns {Promise<object>} Object with paths and status
 */
const renderAndSaveMermaid = async (mermaidCode, outputPath, options = {}) => {
  const { theme = 'neutral', backgroundColor = '#f8f9fa' } = options;

  await ensureRenderDir();

  const timestamp = Date.now();
  const inputFile = path.join(RENDER_DIR, `diagram-${timestamp}.mmd`);
  const cleanedMermaid = cleanMermaid(mermaidCode);
  const pngPath = outputPath.replace('.svg', '.png');

  try {
    // Ensure output directory exists
    const outputDir = path.dirname(outputPath);
    await fs.promises.mkdir(outputDir, { recursive: true });

    await fs.promises.writeFile(inputFile, cleanedMermaid, 'utf-8');

    // Render to SVG - using neutral theme for professional look
    const cmd = `npx mmdc -i "${inputFile}" -o "${outputPath}" -t ${theme} -b "${backgroundColor}" -s 2`;
    console.log(`[MermaidRenderer] Rendering SVG with command: ${cmd}`);
    const { stdout, stderr } = await execAsync(cmd);
    
    if (stdout) console.log('[MermaidRenderer] mmdc stdout:', stdout);
    if (stderr) console.warn('[MermaidRenderer] mmdc stderr:', stderr);

    const svgCreated = fs.existsSync(outputPath);
    if (!svgCreated) {
      throw new Error(`SVG was not generated at ${outputPath}`);
    }

    // Also generate and save PNG with matching background
    console.log(`[MermaidRenderer] Generating companion PNG at ${pngPath}`);
    const pngBuffer = await convertSvgToPng(outputPath, { width: 1200, backgroundColor });
    await fs.promises.writeFile(pngPath, pngBuffer);

    return {
      success: true,
      svgPath: outputPath,
      pngPath: pngPath,
      mermaidCode: cleanedMermaid,
    };
  } catch (error) {
    console.error('[MermaidRenderer] Rendering and saving error:', error);
    throw error;
  } finally {
    await fs.promises.unlink(inputFile).catch(() => {});
  }
};

module.exports = { 
  renderMermaidToImage,
  renderAndSaveMermaid,
  convertSvgToPng,
  cleanMermaid,
  escapeMermaidLabel,
};
