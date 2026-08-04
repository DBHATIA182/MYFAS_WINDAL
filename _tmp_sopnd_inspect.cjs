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

function interesting(text, label) {
  console.log('\n========', label, '========');
  const patterns = [
    /Caption\s*=\s*"([^"]*)"/gi,
    /Name\s*=\s*"([^"]*)"/gi,
    /ControlSource\s*=\s*"([^"]*)"/gi,
    /Value\s*=\s*([^\r\n]+)/gi,
    /FontName\s*=\s*"([^"]*)"/gi,
  ];
  const caps = [...text.matchAll(/Caption\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
  const names = [...text.matchAll(/\nName\s*=\s*"([^"]+)"/gi)].map((m) => m[1]);
  const objs = [...text.matchAll(/ObjName\s*=\s*"?([A-Za-z0-9_]+)"?/gi)].map((m) => m[1]);
  console.log('CAPTIONS:', [...new Set(caps)].join(' | '));
  console.log('NAMES:', [...new Set(names)].join(', '));
  console.log('OBJNAMES:', [...new Set(objs)].join(', '));

  // KeyPress / Click for excel buttons, print, etc
  const keys = ['xls', 'XLS', 'QNTY', 'MSC', 'RAKE', 'D_E', 'GOD', 'SONO', 'PRINT', 'EXCEL', 'SCREEN', 'Rpt', 'cmd', 'BTN', 'KeyPress', 'ENTER', 'nKeyCode=13'];
  for (const k of keys) {
    let idx = 0;
    let n = 0;
    while ((idx = text.indexOf(k, idx)) >= 0 && n < 3) {
      console.log(`\n-- around "${k}" #${n} @${idx} --`);
      console.log(text.slice(Math.max(0, idx - 120), idx + 280).replace(/\n+/g, '\n'));
      idx += k.length;
      n++;
    }
  }
}

const files = [
  ['sopnd SCT', 'E:\\GFASORCL\\FORMS\\sopnd.SCT'],
  ['sopnd SCX', 'E:\\GFASORCL\\FORMS\\sopnd.scx'],
  ['sopnddet SCT', 'E:\\GFASORCL\\FORMS\\sopnddet_screen.SCT'],
  ['sopnd FRX', 'E:\\GFASORCL\\REPORTS\\sopnd.frx'],
  ['sopnd FRT', 'E:\\GFASORCL\\REPORTS\\sopnd.FRT'],
  ['sopnddet FRX', 'E:\\GFASORCL\\REPORTS\\sopnddet.frx'],
  ['sopnddet FRT', 'E:\\GFASORCL\\REPORTS\\sopnddet.FRT'],
  ['sopnddet1 FRX', 'E:\\GFASORCL\\REPORTS\\sopnddet1.frx'],
  ['sopnddet1 FRT', 'E:\\GFASORCL\\REPORTS\\sopnddet1.FRT'],
];

for (const [label, p] of files) {
  interesting(extractText(fs.readFileSync(p)), label);
}
