const fs = require('fs');
const path = require('path');

function extractText(buf) {
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) out += '\n';
    else if (b >= 32 && b < 127) out += String.fromCharCode(b);
    else if (b === 9 || b === 10 || b === 13) out += String.fromCharCode(b);
  }
  return out;
}

function dumpProcedures(text, outPath) {
  const lines = text.split(/\r?\n/);
  const procs = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^\s*PROCEDURE\s+(\S+)/i);
    const m2 = line.match(/^\s*FUNCTION\s+(\S+)/i);
    if (m || m2) {
      if (cur) procs.push(cur);
      cur = { name: (m || m2)[1], lines: [line] };
    } else if (cur) {
      cur.lines.push(line);
      if (/^\s*ENDPROC\s*$/i.test(line) || /^\s*ENDFUNC\s*$/i.test(line)) {
        procs.push(cur);
        cur = null;
      }
    }
  }
  if (cur) procs.push(cur);
  let report = `PROCEDURE_COUNT ${procs.length}\n\n`;
  for (const p of procs) {
    report += `===== ${p.name} (${p.lines.length} lines) =====\n`;
    report += p.lines.join('\n') + '\n\n';
  }
  fs.writeFileSync(outPath, report, 'utf8');
  return procs.map((p) => p.name);
}

const outDir = 'E:\\WINDAL\\APPTEST';
const root = 'E:\\GFASORCL';

// Discover candidate files
const dirs = ['FORMS', 'forms', 'REPORTS', 'reports', 'PRG', 'prg', 'SOURCE'];
const needles = [
  'dcadd', 'dcchk', 'dcpnd', 'dcpnt', 'dcreg', 'dchalan', 'dcnote',
  'gatepnt', 'gatelist', 'gate', 'truck', 'outward', 'inward',
  'g_disp', 'disp'
];

const found = [];
for (const d of dirs) {
  const dir = path.join(root, d);
  if (!fs.existsSync(dir)) continue;
  for (const name of fs.readdirSync(dir)) {
    const low = name.toLowerCase();
    if (needles.some((n) => low.includes(n))) {
      const full = path.join(dir, name);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) found.push({ full, size: st.size, name });
      } catch (_) {}
    }
  }
}

fs.writeFileSync(
  path.join(outDir, '_tmp_dc_files_found.txt'),
  found.map((f) => `${f.size}\t${f.full}`).join('\n') + '\n',
  'utf8'
);
console.log('FOUND', found.length);
found.forEach((f) => console.log(f.size, f.full));

const extractTargets = found.filter((f) =>
  /\.(sct|scx|frx|frt|prg|mpr|txt)$/i.test(f.name)
);

for (const f of extractTargets) {
  const buf = fs.readFileSync(f.full);
  const text = extractText(buf);
  const base = path.basename(f.name).replace(/\./g, '_');
  const rawOut = path.join(outDir, `_tmp_dc_${base}_raw.txt`);
  fs.writeFileSync(rawOut, text, 'utf8');
  console.log('WROTE', rawOut, 'chars', text.length);
  if (/\.(sct|prg)$/i.test(f.name) || text.includes('PROCEDURE ')) {
    const procOut = path.join(outDir, `_tmp_dc_${base}_procs.txt`);
    const names = dumpProcedures(text, procOut);
    console.log('  procs', names.length, names.slice(0, 40).join(', '));
  }
}

// Also scan MENU for DC-related lines into a summary
const menu = fs.readFileSync(path.join(root, 'MENU', 'BW_MENU.MPR'), 'utf8');
const menuHits = menu
  .split(/\r?\n/)
  .map((l, i) => ({ i: i + 1, l }))
  .filter(({ l }) => /dcadd|dcchk|dcpnd|dcpnt|dchalan|dispatch|gatepass|gatepnt|truck|gatelist|empty.?truck|challan/i.test(l));
fs.writeFileSync(
  path.join(outDir, '_tmp_dc_menu_hits.txt'),
  menuHits.map(({ i, l }) => `${i}:${l}`).join('\n') + '\n',
  'utf8'
);
console.log('MENU HITS', menuHits.length);
