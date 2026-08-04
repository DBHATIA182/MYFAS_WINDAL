const fs = require('fs');
const raw = fs.readFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_dcadd_SCT_raw.txt', 'utf8');
// Find F11 / DCHALAN in user form
const userPaths = [
  'E:\\GFASORCL\\FORMS\\user.SCT',
  'E:\\GFASORCL\\FORMS\\USER.SCT',
  'E:\\GFASORCL\\FORMS\\user.scx',
];
for (const p of userPaths) {
  if (!fs.existsSync(p)) { console.log('missing', p); continue; }
  const buf = fs.readFileSync(p);
  let t = '';
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) t += '\n';
    else if (b >= 32 && b < 127) t += String.fromCharCode(b);
  }
  const hits = [];
  const re = /F11|Dispatch|Challan|DCHALAN|Gate|Inward|F12/gi;
  let m;
  while ((m = re.exec(t)) && hits.length < 80) {
    hits.push(t.slice(Math.max(0, m.index - 40), m.index + 80).replace(/\n+/g, ' | '));
  }
  fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_rights_hits.txt', hits.join('\n') + '\n');
  console.log(p, 'hits', hits.length);
}

// Find G_DISP assignment in famenu / compsel / default
const searchFiles = [
  'E:\\GFASORCL\\PRG\\famenu.prg',
  'E:\\GFASORCL\\PRG\\compsel.prg',
  'E:\\GFASORCL\\PRG\\ORADATA.prg',
  'E:\\GFASORCL\\PRG\\setdata.prg',
  'E:\\GFASORCL\\PRG\\setdata4.prg',
  'E:\\GFASORCL\\PRG\\setdata5.prg',
  'E:\\GFASORCL\\PRG\\setdata6.prg',
];
let out = '';
for (const p of searchFiles) {
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  const lines = t.split(/\r?\n/);
  lines.forEach((l, i) => {
    if (/DISP_CHALLAN|DISP_CHLN|G_DISP|G_SORDER_TYPE|G_AUDIT_TRAIL|G_WGTKQ|G_SO_RATE|G_SORDER_QW|G_KANTA/i.test(l)) {
      out += `${p}:${i + 1}:${l}\n`;
    }
  });
}
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_globals_hits.txt', out);
console.log('globals lines', out.split('\n').length);

// Gatepass vs DC summary from inward/outward Init
for (const form of ['inward', 'outward', 'gatepass', 'gatepnt']) {
  const p = `E:\\WINDAL\\APPTEST\\_tmp_dc_${form}_SCT_raw.txt`;
  if (!fs.existsSync(p)) continue;
  const t = fs.readFileSync(p, 'utf8');
  const caps = [...new Set([...t.matchAll(/Caption\s*=\s*"([^"]*)"/gi)].map(m => m[1]))];
  const init = t.match(/PROCEDURE Init[\s\S]{0,800}/i);
  fs.writeFileSync(`E:\\WINDAL\\APPTEST\\_tmp_dc_${form}_brief.txt`,
    `CAPS:\n${caps.join('\n')}\n\nINIT:\n${init ? init[0] : ''}\n`);
}
console.log('done');
