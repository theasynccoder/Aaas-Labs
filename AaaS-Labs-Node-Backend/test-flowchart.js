require('dotenv').config();
const flowChartService = require('./src/services/flowChartService');

const testText = `function add(a, b) {
  return a + b;
}`;

flowChartService.generateFlowChart(testText)
  .then(mermaid => {
    console.log('=== MERMAID OUTPUT ===');
    console.log(mermaid);
    console.log('=== END ===');
    console.log('Length:', mermaid?.length || 0);
  })
  .catch(err => {
    console.error('ERROR:', err.message);
    console.error(err.stack);
  });