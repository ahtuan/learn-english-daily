const fs = require('fs');
const path = require('path');
function loadData(file, name) {
  const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const prefix = `window.${name} = `;
  return JSON.parse(text.trim().slice(prefix.length).replace(/;$/, ''));
}
module.exports = { loadData };
