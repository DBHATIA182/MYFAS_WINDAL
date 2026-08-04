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
const targets = [
  'E:\\GFASORCL\\FORMS\\sale_gst_1.SCT',
  'E:\\GFASORCL\\FORMS\\sale_gst_lroad.SCT',
  'E:\\GFASORCL\\FORMS\\sale.SCT',
  'E:\\GFASORCL\\FORMS\\purchase_gst.SCT',
  'E:\\GFASORCL\\FORMS\\sale_gst_einv.SCT',
  'E:\\GFASORCL\\prg\\sale.prg',
  'E:\\GFASORCL\\prg\\saleform_gst.prg',
  'E:\\GFASORCL\\prg\\salepnt.prg',
];

for (const full of targets) {
  const name = path.basename(full);
  const base = name.replace(/\./g, '_');
  try {
    const buf = fs.readFileSync(full);
    const text = extractText(buf);
    fs.writeFileSync(path.join(outDir, `_tmp_sale_${base}_raw.txt`), text, 'utf8');
    if (/\.(sct|prg)$/i.test(name)) {
      const names = dumpProcedures(text, path.join(outDir, `_tmp_sale_${base}_procs.txt`));
      console.log('OK', name, buf.length, 'procs', names.length);
      // highlight gridcol
      const hits = names.filter((n) => /gridcol/i.test(n));
      if (hits.length) console.log('  gridcol procs:', hits.join(', '));
    } else {
      console.log('OK', name, buf.length);
    }
  } catch (e) {
    console.log('FAIL', name, e.message);
  }
}
