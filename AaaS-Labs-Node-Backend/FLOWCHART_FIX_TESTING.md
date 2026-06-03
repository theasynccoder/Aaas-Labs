# Flowchart Rendering Fix - Testing Guide

## Implementation Complete ✓

The flowchart rendering system has been completely refactored to:
1. Generate both summary and technical flowcharts
2. Render Mermaid diagrams to SVG format
3. Save rendered files to proper directory structure
4. Embed rendered images in PDF reports

---

## Testing Workflow

### Step 1: Verify Installation
```bash
# Check if mermaid-cli is installed
npx mmdc --version

# Should output something like:
# @mermaid-js/mermaid-cli/11.12.0
```

### Step 2: Run a GitHub Workflow
1. Navigate to Dashboard → Workflows
2. Create or execute a workflow with:
   - GitHub trigger (repository URL)
   - Flow-chart node enabled
   - PDF generation enabled

### Step 3: Monitor Console Output
Look for these log messages:
```
[MermaidRenderer] Rendering SVG with command: npx mmdc -i "..." -o "..." -t dark -b "#1a1a2e" -s 2
[MermaidRenderer] SVG created: true
[MermaidRenderer] Saved flowchart to: reports/flowchart/[workflow_name]/summary_flowchart.svg
[MermaidRenderer] Saved flowchart to: reports/flowchart/[workflow_name]/technical_flowchart.svg
✓ Embedded Summary Flowchart from: reports/flowchart/[workflow_name]/summary_flowchart.svg
✓ Embedded Technical Flowchart from: reports/flowchart/[workflow_name]/technical_flowchart.svg
```

### Step 4: Verify Directory Structure
Navigate to the project root and check:
```
reports/
├── flowchart/
│   └── [workflow_name]/
│       ├── summary_flowchart.svg
│       └── technical_flowchart.svg
└── [workflow-id]-[timestamp].pdf
```

### Step 5: Inspect Generated PDF
1. Download the PDF from the workflow report
2. Open in PDF viewer
3. Should contain:
   - Workflow metadata
   - Analysis summary
   - Key features
   - Potential issues
   - **BOTH** rendered flowchart diagrams (not text!)
   - Best practices

---

## Expected Flowchart Types

### Summary Flowchart (User Perspective)
```
User Initiates Scan → Select Target → Configure Modules →
Execute Analysis → Collect Findings → AI Analysis →
Generate Report → Report Available
```

### Technical Flowchart (Implementation Detail)
```
Workflow Trigger → GitHub Auth → Repository Clone →
Static Analysis → Decision Point → Security Scanning →
Vulnerability Detection → AI Recommendations →
Report Generation → Notification Service → GitHub/Email/Slack
```

---

## Troubleshooting

### Issue: SVG files not created
**Solution:**
1. Verify `@mermaid-js/mermaid-cli` is installed
   ```bash
   npm install @mermaid-js/mermaid-cli
   ```
2. Check if `npx mmdc` works:
   ```bash
   npx mmdc --version
   ```
3. Check temp directory has write permissions

### Issue: PDF shows "No flowchart available"
**Possible Causes:**
- Flow-chart node not enabled in workflow
- Flowchart rendering failed (check console logs)
- Invalid Mermaid syntax generated

**Solution:**
1. Re-run workflow with flow-chart node enabled
2. Check browser console and server logs for errors
3. Verify Gemini API is accessible

### Issue: Directory remains empty
**Possible Causes:**
- Workflow execution failed
- Rendering process crashed
- File write permissions issue

**Solution:**
1. Check Node.js process has write permissions to `reports/` directory
2. Verify disk space available
3. Check `/reports/flowchart/` directory exists or create manually:
   ```bash
   mkdir -p reports/flowchart
   ```

---

## Verification Checklist

- [ ] `reports/flowchart/` directory created
- [ ] Subdirectory with workflow name created
- [ ] `summary_flowchart.svg` file exists (non-empty)
- [ ] `technical_flowchart.svg` file exists (non-empty)
- [ ] PDF file contains embedded SVG images
- [ ] Flowcharts use dark theme with visible nodes/edges
- [ ] No plain Mermaid text in PDF (only rendered images)
- [ ] All error logs are handled gracefully

---

## Performance Notes

- **First render**: May take 5-15 seconds (Mermaid CLI startup)
- **Subsequent renders**: 3-8 seconds (cached dependencies)
- **SVG file size**: Typically 50-200 KB per flowchart
- **Total workflow time**: Add ~10-20 seconds for flowchart generation

---

## Next Steps After Verification

1. **Customize Theme** (optional):
   - Edit theme colors in `mermaidRenderer.js` line ~18-25
   - Modify flowchart generation prompts in `flowChartService.js`

2. **Add More Flowchart Types** (optional):
   - Add `generateErrorFlowchart()` function
   - Add `generateComplianceFlowchart()` function
   - Update `renderAndSaveFlowcharts()` to handle multiple types

3. **Monitor Performance**:
   - Log rendering times
   - Alert if rendering exceeds threshold
   - Implement caching for identical analysis

---

## Success Criteria

✓ SVG files are created in correct directory
✓ PDF displays embedded flowchart images
✓ Both summary and technical flowcharts are visible
✓ Flowcharts use professional dark theme
✓ No errors in console logs
✓ Workflow completes successfully with flowchart generation
