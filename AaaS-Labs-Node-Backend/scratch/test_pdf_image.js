const PDFDocument = require('pdfkit');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

async function testPdfImage() {
  const doc = new PDFDocument();
  const outputPath = path.join(__dirname, 'test-output.pdf');
  const stream = fs.createWriteStream(outputPath);
  doc.pipe(stream);

  try {
    // Create a simple PNG buffer using sharp
    const pngBuffer = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 }
      }
    })
    .png()
    .toBuffer();

    console.log('PNG Buffer length:', pngBuffer.length);
    console.log('Buffer magic bytes:', pngBuffer.slice(0, 8).toString('hex'));

    doc.text('Testing PNG buffer embedding');
    doc.image(pngBuffer, { width: 100 });
    
    doc.end();
    
    stream.on('finish', () => {
      console.log('PDF created successfully at', outputPath);
    });
  } catch (err) {
    console.error('Error in test:', err);
  }
}

testPdfImage();
