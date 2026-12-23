// Copies the web app files into www/ (Capacitor's webDir).
const fs = require('fs');
fs.rmSync('www', { recursive: true, force: true });
fs.mkdirSync('www');
for (const f of ['index.html', 'app.js', 'style.css']) fs.copyFileSync(f, 'www/' + f);
