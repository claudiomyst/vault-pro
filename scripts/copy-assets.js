const fs = require('fs');
const path = require('path');

const srcRenderer = path.join(__dirname, '..', 'src', 'renderer');
const distRenderer = path.join(__dirname, '..', 'dist', 'renderer');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (!entry.name.endsWith('.ts')) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

copyDir(srcRenderer, distRenderer);

const buildIcon = path.join(__dirname, '..', 'build', 'icon.png');
const distAssets = path.join(__dirname, '..', 'dist', 'assets');
if (fs.existsSync(buildIcon)) {
  fs.mkdirSync(distAssets, { recursive: true });
  fs.copyFileSync(buildIcon, path.join(distAssets, 'icon.png'));
}
