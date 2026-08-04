const fs = require('fs');
const path = require('path');

const candidates = [
  'E:\\GFASORCL\\FORMS\\sorder.scx',
  'E:\\GFASORCL\\FORMS\\sorder.sct',
  'E:\\GFASORCL\\FORMS\\sorder.SCX',
  'E:\\GFASORCL\\FORMS\\sorder.SCT',
  'E:\\GFASORCL\\FORMS\\porder.scx',
  'E:\\GFASORCL\\FORMS\\porder.sct',
  'E:\\GFASORCL\\FORMS\\porder.SCT',
  'E:\\GFASORCL\\forms\\sorder.scx',
  'E:\\GFASORCL\\forms\\sorder.sct',
];

for (const p of candidates) {
  try {
    const st = fs.statSync(p);
    console.log('EXISTS', p, st.size, st.mtime.toISOString());
  } catch {
    console.log('MISSING', p);
  }
}

const formsDir = 'E:\\GFASORCL\\FORMS';
try {
  const names = fs.readdirSync(formsDir).filter((n) => /so|order|porder/i.test(n));
  console.log('MATCHES', names.join('\n'));
} catch (e) {
  console.log('READDIR_ERR', e.message);
}
