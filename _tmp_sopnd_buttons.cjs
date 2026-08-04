const fs = require('fs');

function et(p) {
  const buf = fs.readFileSync(p);
  let t = '';
  for (const b of buf) {
    if (b === 0) t += '\n';
    else if ((b >= 32 && b < 127) || b === 9 || b === 10 || b === 13) t += String.fromCharCode(b);
  }
  return t;
}

const t = et('E:\\GFASORCL\\FORMS\\sopnd.SCT');

// Find button click procedures by Name = "excel" etc
function extractNamedProc(ctrlName) {
  const re = new RegExp(`Name = "${ctrlName}"[\\s\\S]{0,400}?PROCEDURE (Click|KeyPress|LostFocus|GotFocus)([\\s\\S]*?)ENDPROC`, 'i');
  const m = t.match(re);
  if (!m) {
    // try reverse - procedure then nearby name
    console.log('NOT FOUND named', ctrlName);
    return;
  }
  console.log(`\n######## ${ctrlName}.${m[1]} ########`);
  console.log(m[0].slice(0, 1500));
}

for (const n of ['proceed', 'quit', 'excel', 'btnscr', 'cdhlp', 'ihlp', 'bhlp', 'godhlp', 'scode', 'icode', 'bcode', 'godcode', 'sono', 'msc', 'qnty_ignore', 'm_rake_truck', 'd_e', 'sdt', 'edt', 'type']) {
  extractNamedProc(n);
}

// Also search xls assignments
let idx = -1;
while ((idx = t.indexOf('xls', idx + 1)) >= 0) {
  const slice = t.slice(Math.max(0, idx - 150), idx + 200);
  if (/thisform\.xls\s*=/i.test(slice) || /\.xls\s*=\s*'/i.test(slice)) {
    console.log('\n-- xls assign --\n', slice.replace(/\n+/g, '\n'));
  }
}
