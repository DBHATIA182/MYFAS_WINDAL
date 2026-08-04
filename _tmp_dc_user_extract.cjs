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
const t = extractText(fs.readFileSync('E:\\GFASORCL\\FORMS\\user.SCT'));
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_SCT_raw.txt', t);
const caps = [...t.matchAll(/Caption\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
const uniq = [...new Set(caps)];
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_captions.txt', uniq.join('\n'));
const idxs = [];
let i = 0;
while ((i = t.indexOf('F11', i)) >= 0) {
  idxs.push(i);
  i += 3;
}
let ctx = '';
for (const idx of idxs.slice(0, 20)) {
  ctx += `\n---- @${idx} ----\n` + t.slice(Math.max(0, idx - 100), idx + 200).replace(/\n+/g, '\n');
}
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_F11_ctx.txt', ctx);
console.log('caps', uniq.length, 'F11 idxs', idxs.length);

for (const name of ['default', 'default2', 'DEFAULT', 'DEFAULT2', 'compdet']) {
  for (const ext of ['.SCT', '.sct', '.scx']) {
    const p = `E:\\GFASORCL\\FORMS\\${name}${ext}`;
    if (!fs.existsSync(p)) continue;
    const tt = extractText(fs.readFileSync(p));
    if (/DISP_CHLN|DISP_CHALLAN|Dispatch/i.test(tt)) {
      const hits = [];
      const re = /.{0,80}DISP[_A-Z0-9]*.{0,80}/gi;
      let m;
      while ((m = re.exec(tt)) && hits.length < 40) hits.push(m[0].replace(/\n+/g, ' '));
      fs.writeFileSync(`E:\\WINDAL\\APPTEST\\_tmp_dc_${name}_disp_hits.txt`, hits.join('\n'));
      console.log(name + ext, 'hits', hits.length);
    } else {
      console.log(name + ext, 'no DISP match');
    }
  }
}

if (fs.existsSync('E:\\GFASORCL\\FORMS\\rptstk.SCT')) {
  const rpt = extractText(fs.readFileSync('E:\\GFASORCL\\FORMS\\rptstk.SCT'));
  const lines = rpt.split(/\r?\n/);
  const out = [];
  for (let n = 0; n < lines.length; n++) {
    if (/CASE|'G'|Dispatch|CAPTION|LABEL/i.test(lines[n]) && /G|Dispatch|Challan/i.test(lines[n])) {
      out.push(`${n + 1}:${lines[n]}`);
    }
  }
  fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_rptstk_G_hits.txt', out.slice(0, 80).join('\n'));
  console.log('rptstk lines', out.length);
}
