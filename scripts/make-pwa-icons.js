// Renders assets/icon-foreground.svg into the PWA icons (icons/*.png).
// Usage: node scripts/make-pwa-icons.js
const sharp = require('sharp');
const fs = require('fs');
const BG = '#E2672F';
const svg = fs.readFileSync('assets/icon-foreground.svg');
fs.mkdirSync('icons', { recursive: true });
(async () => {
  for (const size of [192, 512]) {
    await sharp(svg).flatten({ background: BG }).resize(size, size).png().toFile(`icons/icon-${size}.png`);
  }
  // maskable: the artwork already sits inside the adaptive-icon safe zone, so the OS can crop it to any shape
  await sharp(svg).flatten({ background: BG }).resize(512, 512).png().toFile('icons/maskable-512.png');
  console.log('done');
})();
