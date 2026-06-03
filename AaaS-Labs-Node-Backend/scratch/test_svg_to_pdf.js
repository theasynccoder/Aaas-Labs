const PDFDocument = require('pdfkit');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

async function testSvgToPdf() {
  const svgContent = `
<svg width="200" height="200" xmlns="http://www.w3.org/2000/svg">
  <rect width="100%" height="100%" fill="blue" />
  <circle cx="100" cy="100" r="80" fill="red" />
  <text x="100" y="100" font-family="Arial" font-size="20" fill="white" text-anchor="middle">Test</text>
</svg>
  `;
  const svgPath = path.join(__dirname, 'test.svg');
  fs.writeFileSync(svgPath, svgContent);

  const doc = new PDFDocument();
  const pdfPath = path.join(__dirname, 'test-svg-output.pdf');
  const stream = fs.createWriteStream(pdfPath);
  doc.pipe(stream);

  try {
    console.log('Converting SVG to PNG...');
    const pngBuffer = await sharp(Buffer.from(svgContent))
      .png()
      .toBuffer();

    console.log('PNG Buffer length:', pngBuffer.length);
    doc.text('Testing SVG -> PNG -> PDF');
    doc.image(pngBuffer, { width: 200 });
    doc.end();

    stream.on('finish', () => {
      console.log('PDF created successfully at', pdfPath);
    });
  } catch (err) {
    console.error('Error:', err);
  }
}

testSvgToPdf();
