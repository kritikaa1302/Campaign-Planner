const fs = require('fs');
const path = require('path');

// JSON file store: load once, write atomically after every change.
function createStore(file) {
  const data = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { campaigns: [], audit: [] };
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    fs.renameSync(file + '.tmp', file);
  };
  return { data, save };
}
module.exports = { createStore };
