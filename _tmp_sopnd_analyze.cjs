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

function dumpForm(label, path) {
  const t = et(path);
  const out = path.replace(/.*\\/, '_tmp_') + '_analysis.txt';
  const caps = [...t.matchAll(/Caption = "([^"]*)"/g)].map((m) => m[1]);
  const names = [...t.matchAll(/Name = "([^"]+)"/g)].map((m) => m[1]);
  let report = `=== ${label} ===\n`;
  report += 'CAPTIONS: ' + [...new Set(caps)].join(' | ') + '\n';
  report += 'NAMES: ' + [...new Set(names)].join(', ') + '\n\n';

  const keys = [
    'SDT', 'EDT', 'MSC', 'SCODE', 'ICODE', 'BCODE', 'GODCODE', 'SONO',
    'QNTY_ignore', 'M_RAKE_TRUCK', 'D_E', 'xls', 'XLS', 'cmdok', 'CMDOK',
    'cmdxls', 'PRINT', 'SCREEN', 'OK', 'Enter', 'nKeyCode', 'LABEL',
    'CDHLP', 'IHLP', 'BHLP', 'GODHLP', 'PHLP',
  ];
  for (const key of keys) {
    let idx = -1;
    let n = 0;
    while ((idx = t.indexOf(key, idx + 1)) >= 0 && n < 2) {
      report += `--- ${key} @${idx} ---\n`;
      report += t.slice(Math.max(0, idx - 100), idx + 250).replace(/\n+/g, ' | ') + '\n\n';
      n++;
    }
  }

  // dump all PROCEDURE blocks briefly
  const lines = t.split(/\r?\n/);
  let cur = null;
  const procs = [];
  for (const line of lines) {
    const m = line.match(/^\s*PROCEDURE\s+(\S+)/i);
    if (m) {
      if (cur) procs.push(cur);
      cur = { name: m[1], lines: [line] };
    } else if (cur) {
      cur.lines.push(line);
      if (/^\s*ENDPROC/i.test(line)) {
        procs.push(cur);
        cur = null;
      }
    }
  }
  if (cur) procs.push(cur);
  report += `\nPROCEDURES (${procs.length}):\n`;
  for (const p of procs) {
    report += `\n===== ${p.name} (${p.lines.length}) =====\n`;
    report += p.lines.join('\n') + '\n';
  }

  const outPath = `E:\\WINDAL\\APPTEST\\_tmp_${label.replace(/\W+/g, '_')}_analysis.txt`;
  fs.writeFileSync(outPath, report);
  console.log('Wrote', outPath, report.length);
}

dumpForm('sopnd_sct', 'E:\\GFASORCL\\FORMS\\sopnd.SCT');
dumpForm('sosum_sct', 'E:\\GFASORCL\\FORMS\\sosum_screen.SCT');
dumpForm('sopnddet_sct', 'E:\\GFASORCL\\FORMS\\sopnddet_screen.SCT');
dumpForm('rptexcel_sct', 'E:\\GFASORCL\\FORMS\\rptexcel.SCT');

// FRX: look for Expr / Name / Picture / captions in report
function dumpFrx(label, frx, frt) {
  const t = et(frx) + '\n' + (fs.existsSync(frt) ? et(frt) : '');
  const exprs = [...t.matchAll(/Expr\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
  const names = [...t.matchAll(/Name\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
  // Also grab bare field-like tokens from text
  const fields = [...t.matchAll(/\b([A-Z_][A-Z0-9_]{1,20})\b/g)].map((m) => m[1]);
  const interesting = fields.filter((f) =>
    /SO_|OQTY|BQTY|RQTY|OWGT|BWGT|RWGT|ITEM|NAME|CITY|RATE|QTY|WGT|HEAD|DATE|CODE|BROKER|STATUS|PO_|DELV|CLEAR|RAKE|BILL|DO_|SL_|TYPE|AMOUNT|USD/.test(f)
  );
  let report = `=== ${label} ===\n`;
  report += 'EXPR: ' + [...new Set(exprs)].join('\nEXPR: ') + '\n\n';
  report += 'NAMES: ' + [...new Set(names)].slice(0, 200).join(', ') + '\n\n';
  report += 'FIELDISH: ' + [...new Set(interesting)].join(', ') + '\n\n';
  // Print longer printable runs that look like labels
  const runs = t.split(/\n+/).filter((s) => /[A-Za-z]{3,}/.test(s) && s.length < 80 && !/PLATFORM|UNIQUEID|TIMESTAMP|CLASSLOC|BASECLASS|OBJNAME|PROPERTIES|METHODS|RESERVED|ObjCode|COMMENT/.test(s));
  report += 'LABELISH:\n' + [...new Set(runs)].slice(0, 300).join('\n') + '\n';
  const outPath = `E:\\WINDAL\\APPTEST\\_tmp_${label}_frx_analysis.txt`;
  fs.writeFileSync(outPath, report);
  console.log('Wrote', outPath, report.length);
}

dumpFrx('sopnd', 'E:\\GFASORCL\\REPORTS\\sopnd.frx', 'E:\\GFASORCL\\REPORTS\\sopnd.FRT');
dumpFrx('sopnddet', 'E:\\GFASORCL\\REPORTS\\sopnddet.frx', 'E:\\GFASORCL\\REPORTS\\sopnddet.FRT');
dumpFrx('sopnddet1', 'E:\\GFASORCL\\REPORTS\\sopnddet1.frx', 'E:\\GFASORCL\\REPORTS\\sopnddet1.FRT');
