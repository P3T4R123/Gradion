const fs = require('fs');
const path = require('path');

const sourceDir = path.join(process.cwd(), 'node_modules', 'pdfkit', 'js', 'data');
const targetDir = path.join(process.cwd(), '.next', 'server', 'chunks', 'data');

if (!fs.existsSync(sourceDir)) {
  console.warn(`[copy-pdfkit-data] Source missing: ${sourceDir}`);
  process.exit(0);
}

fs.mkdirSync(targetDir, { recursive: true });

for (const entry of fs.readdirSync(sourceDir)) {
  const src = path.join(sourceDir, entry);
  const dst = path.join(targetDir, entry);
  fs.copyFileSync(src, dst);
}

console.log(`[copy-pdfkit-data] Copied pdfkit data files to ${targetDir}`);
