const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const deps = process.argv[2] || '/tmp/yomu-design-tools/node_modules';
const Ajv = require(path.join(deps, 'ajv'));
// The published schema uses legacy regex syntax for Sketch point strings.
const ajv = new Ajv({ strict: false, allErrors: true, unicodeRegExp: false });
const target = path.join(__dirname, 'Yomu-design.sketch');
const names = execFileSync('unzip', ['-Z1', target], { encoding: 'utf8' }).trim().split('\n');
let checked = 0;
const ids = new Set();
let textCount = 0;
function inspect(node) {
  if (node.do_objectID) {
    if (ids.has(node.do_objectID)) throw new Error('Duplicate ID: ' + node.do_objectID);
    ids.add(node.do_objectID);
  }
  if (node._class === 'text') textCount++;
  if (node.frame && (node.frame.width < 0 || node.frame.height < 0)) throw new Error('Invalid frame');
  for (const child of node.layers || []) inspect(child);
}
for (const name of names.filter(n => n.endsWith('.json'))) {
  const type = name.startsWith('pages/') ? 'page' : name.split('.')[0];
  const schema = JSON.parse(fs.readFileSync(path.join(deps, '@sketch-hq/sketch-file-format/dist', type + '.schema.json')));
  const validate = ajv.getSchema(schema.$id) || ajv.compile(schema);
  const data = JSON.parse(execFileSync('unzip', ['-p', target, name], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }));
  if (!validate(data)) throw new Error(name + ': ' + JSON.stringify(validate.errors));
  if (type === 'page') inspect(data);
  if (type === 'document') for (const page of data.pages) {
    if (!names.includes(page._ref + '.json')) throw new Error('Missing page: ' + page._ref);
  }
  checked++;
}
execFileSync('unzip', ['-t', target]);
console.log(`PASS: ${checked} schema-valid JSON entries, ${textCount} editable text layers, unique layer IDs, valid page references, ZIP integrity.`);
