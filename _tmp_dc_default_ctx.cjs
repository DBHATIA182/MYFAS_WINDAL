const fs = require('fs');
function extractText(buf) {
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) out += '\n';
    else if (b >= 32 && b < 127) out += String.fromCharCode(b);
  }
  return out;
}
const t = extractText(fs.readFileSync('E:\\GFASORCL\\FORMS\\default.SCT'));
const idxs = [];
for (const key of ['DISP_CHLN', 'disp_chln', 'Disp.Chln', 'Disp.Challan', 'G_DISP']) {
  let i = 0;
  while ((i = t.toLowerCase().indexOf(key.toLowerCase(), i)) >= 0) {
    idxs.push([key, i]);
    i += key.length;
  }
}
let out = '';
for (const [key, idx] of idxs.slice(0, 40)) {
  out += `\n==== ${key} @${idx} ====\n` + t.slice(Math.max(0, idx - 120), idx + 250).replace(/\n+/g, '\n');
}
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_default_disp_ctx.txt', out);

// rptstk Init CASE G
const r = extractText(fs.readFileSync('E:\\GFASORCL\\FORMS\\rptstk.SCT'));
const m = r.match(/CASE THISFORM\.rtype='G'[\s\S]{0,400}/i);
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_rptstk_G_ctx.txt', m ? m[0] : 'NOT FOUND');

// user form ControlSource for checkboxes near Gate Pass Dispatch
const u = extractText(fs.readFileSync('E:\\GFASORCL\\FORMS\\user.SCT'));
const um = u.match(/Gate Pass Dispatch[\s\S]{0,800}/i);
const um2 = u.match(/Gate Pass Inward[\s\S]{0,800}/i);
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_gate_ctx.txt', (um2||'') + '\n\n====\n\n' + (um||''));

// Map F fields from user captions order near checkboxes
const checkCtx = [];
const re = /Caption = "([^"]+)"/g;
let mm, prev = '';
const allCaps = [];
while ((mm = re.exec(u))) allCaps.push(mm[1]);
fs.writeFileSync('E:\\WINDAL\\APPTEST\\_tmp_dc_user_all_caps_ordered.txt', allCaps.map((c,i)=>`${i}:${c}`).join('\n'));
console.log('done', idxs.length);
