// Copies the web app files into www/ (Capacitor's webDir, and also what you would upload to a web host for the PWA).
const fs = require('fs');
const version = JSON.parse(fs.readFileSync('version.json', 'utf8')).versionName;
fs.rmSync('www', { recursive: true, force: true });
fs.mkdirSync('www/icons', { recursive: true });
for (const f of ['index.html', 'app.js', 'storage.js', 'style.css', 'manifest.webmanifest']) fs.copyFileSync(f, 'www/' + f);
for (const f of fs.readdirSync('icons')) fs.copyFileSync('icons/' + f, 'www/icons/' + f);
// stamp the version into the service worker so a new release replaces the old offline cache
fs.writeFileSync('www/sw.js', fs.readFileSync('sw.js', 'utf8').replace('const VERSION = "__VERSION__"', 'const VERSION = ' + JSON.stringify(version)));
