const fs = require('fs');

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

const files = [
  ['FORMS\\sopnd.SCT', '_tmp_sopnd_sct_raw.txt', '_tmp_sopnd_procs.txt'],
  ['FORMS\\sopnd.scx', '_tmp_sopnd_scx_raw.txt', null],
  ['FORMS\\sopnddet_screen.SCT', '_tmp_sopnddet_sct_raw.txt', '_tmp_sopnddet_procs.txt'],
  ['FORMS\\sopnd_inv.SCT', '_tmp_sopnd_inv_sct_raw.txt', '_tmp_sopnd_inv_procs.txt'],
  ['REPORTS\\sopnd.frx', '_tmp_sopnd_frx_raw.txt', null],
  ['REPORTS\\sopnd.FRT', '_tmp_sopnd_frt_raw.txt', null],
  ['REPORTS\\sopnddet.frx', '_tmp_sopnddet_frx_raw.txt', null],
  ['REPORTS\\sopnddet.FRT', '_tmp_sopnddet_frt_raw.txt', null],
  ['REPORTS\\sopnddet1.frx', '_tmp_sopnddet1_frx_raw.txt', null],
  ['REPORTS\\sopnddet1.FRT', '_tmp_sopnddet1_frt_raw.txt', null],
  ['REPORTS\\sopnd_INV.frx', '_tmp_sopnd_inv_frx_raw.txt', null],
  ['REPORTS\\sopnd_INV.FRT', '_tmp_sopnd_inv_frt_raw.txt', null],
];

for (const [rel, rawOut, procOut] of files) {
  const p = `E:\\GFASORCL\\${rel}`;
  if (!fs.existsSync(p)) {
    console.log('MISSING', p);
    continue;
  }
  const buf = fs.readFileSync(p);
  const text = extractText(buf);
  fs.writeFileSync(`E:\\WINDAL\\APPTEST\\${rawOut}`, text, 'utf8');
  console.log(rel, 'bytes', buf.length, 'chars', text.length);
  if (procOut) {
    const names = dumpProcedures(text, `E:\\WINDAL\\APPTEST\\${procOut}`);
    console.log('  procs:', names.join(', '));
  }
}
