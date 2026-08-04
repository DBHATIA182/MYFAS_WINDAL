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

function readShared(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const st = fs.fstatSync(fd);
    const buf = Buffer.alloc(st.size);
    let off = 0;
    while (off < st.size) {
      const n = fs.readSync(fd, buf, off, Math.min(1024 * 1024, st.size - off), off);
      if (n <= 0) break;
      off += n;
    }
    return buf.subarray(0, off);
  } finally {
    fs.closeSync(fd);
  }
}

const outDir = 'E:\\WINDAL\\APPTEST';
const targets = [
  'E:\\GFASORCL\\FORMS\\sale_gst.SCT',
  'E:\\GFASORCL\\FORMS\\sale_gst.scx',
  'E:\\GFASORCL\\FORMS\\yearsel.SCT',
  'E:\\GFASORCL\\FORMS\\yearsel.scx',
  'E:\\GFASORCL\\FORMS\\saleform_gst.SCT',
  'E:\\GFASORCL\\FORMS\\salepnt_gst.SCT',
  'E:\\GFASORCL\\FORMS\\gst_sale_screen.SCT',
];

const results = [];
for (const full of targets) {
  const name = path.basename(full);
  const base = name.replace(/\./g, '_');
  try {
    const buf = readShared(full);
    const text = extractText(buf);
    const rawPath = path.join(outDir, `_tmp_sale_${base}_raw.txt`);
    fs.writeFileSync(rawPath, text, 'utf8');
    let procs = [];
    if (/\.sct$/i.test(name) || /\.prg$/i.test(name)) {
      const procPath = path.join(outDir, `_tmp_sale_${base}_procs.txt`);
      procs = dumpProcedures(text, procPath);
    }
    results.push({ name, size: buf.length, procs: procs.length, ok: true });
    console.log('OK', name, buf.length, 'procs', procs.length);
  } catch (e) {
    results.push({ name, ok: false, err: String(e.message || e) });
    console.log('FAIL', name, e.message || e);
  }
}
fs.writeFileSync(path.join(outDir, '_tmp_sale_extract_status.txt'), JSON.stringify(results, null, 2));
