// Renders assets/icon-foreground.svg into the Android launcher icons.
// Usage: node scripts/make-icons.js
const sharp = require('sharp');
const fs = require('fs');
const BG = '#E2672F';
const res = 'android/app/src/main/res';
const svg = fs.readFileSync('assets/icon-foreground.svg');
const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

(async () => {
  for (const [d, s] of Object.entries(dens)) {
    const dir = `${res}/mipmap-${d}`;
    const fg = Math.round(108 * s), full = Math.round(48 * s);
    await sharp(svg).resize(fg, fg).png().toFile(`${dir}/ic_launcher_foreground.png`);
    const fgBuf = await sharp(svg).resize(Math.round(full * 1.5), Math.round(full * 1.5)).png().toBuffer();
    // legacy icons: crop the adaptive 108dp canvas down to its visible 72dp area
    const crop = Math.round(full * 1.5 * 72 / 108);
    const off = Math.round((full * 1.5 - crop) / 2);
    const art = await sharp(fgBuf).extract({ left: off, top: off, width: crop, height: crop }).resize(full, full).png().toBuffer();
    const base = () => sharp({ create: { width: full, height: full, channels: 4, background: BG } });
    await base().composite([{ input: art }]).png().toFile(`${dir}/ic_launcher.png`);
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${full}" height="${full}"><circle cx="${full/2}" cy="${full/2}" r="${full/2}"/></svg>`);
    await base().composite([{ input: art }, { input: mask, blend: 'dest-in' }]).png().toFile(`${dir}/ic_launcher_round.png`);
  }
  fs.writeFileSync(`${res}/values/ic_launcher_background.xml`,
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`);
  await sharp(svg).flatten({ background: BG }).resize(512, 512).png().toFile('assets/icon-preview.png');
  console.log('done');
})();
