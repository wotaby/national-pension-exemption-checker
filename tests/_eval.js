// reads JSON array of inputs from argv[2] file, prints JSON results
const fs = require('fs'); const path = require('path');
const C = require(path.join(__dirname, '..', 'calc.js'));
const inputs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
console.log(JSON.stringify(inputs.map(C.calc)));
