const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'public');
const names = fs.readdirSync(path.join(root, 'emoji-art')).filter(name => /^[a-f0-9-]+\.svg$/.test(name)).map(name => name.slice(0, -4)).sort();
fs.writeFileSync(path.join(root, 'emoji-art-data.js'), '// Twemoji 15.1.0 graphics, CC BY 4.0. See emoji-art/LICENSE-GRAPHICS.\nvar emojiArtNames = ' + JSON.stringify(names) + ";\nif (typeof module !== 'undefined' && module.exports) module.exports = emojiArtNames;\n");
