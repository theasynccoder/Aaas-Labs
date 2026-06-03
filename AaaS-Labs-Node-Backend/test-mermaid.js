const { renderMermaidToImage } = require('./src/lib/mermaidRenderer');

renderMermaidToImage('flowchart TD\n A[Start] --> B[End]')
  .then(buf => {
    require('fs').writeFileSync('test-output.png', buf);
    console.log('SUCCESS - size:', buf.length);
  })
  .catch(err => {
    console.error('FAILED:', err.message);
    console.error(err.stack);
  });