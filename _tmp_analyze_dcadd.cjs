const fs = require('fs');
const path = require('path');

const procsPath = 'E:\\WINDAL\\APPTEST\\_tmp_dc_dcadd_SCT_procs.txt';
const rawPath = 'E:\\WINDAL\\APPTEST\\_tmp_dc_dcadd_SCT_raw.txt';
const outDir = 'E:\\WINDAL\\APPTEST';

const text = fs.readFileSync(procsPath, 'utf8');
const raw = fs.readFileSync(rawPath, 'utf8');

// Split into procedures
const parts = text.split(/===== /).slice(1);
const byName = {};
for (const p of parts) {
  const nl = p.indexOf('\n');
  const header = p.slice(0, nl);
  const name = header.split(' ')[0];
  const body = p.slice(nl + 1);
  if (!byName[name]) byName[name] = [];
  byName[name].push(body);
}

const keyProcs = [
  'validate', 'mainform', 'getval', 'mydel', 'f1_help', 'enabledisable',
  'setbtn', 'search', 'usertst', 'sumvalue', 'grdadditem', 'fldselect',
  'salepnt', 'lotchk', 'amtcal', 'gridupdate', 'gridadd', 'refqry'
];

let focus = '';
for (const name of keyProcs) {
  const bodies = byName[name] || [];
  focus += `\n\n#################### ${name} (${bodies.length}) ####################\n`;
  bodies.forEach((b, i) => {
    focus += `\n--- instance ${i + 1} ---\n` + b.slice(0, 25000);
  });
}
fs.writeFileSync(path.join(outDir, '_tmp_dc_dcadd_key_procs.txt'), focus, 'utf8');

// Captions / button labels from raw
const caps = [...raw.matchAll(/Caption\s*=\s*"([^"]*)"/gi)].map((m) => m[1]);
const uniqCaps = [...new Set(caps)];
fs.writeFileSync(path.join(outDir, '_tmp_dc_dcadd_captions.txt'), uniqCaps.join('\n') + '\n', 'utf8');

// Messagebox / WAIT WINDOW / rights / TYPE / INSERT / DELETE / MAX
const patterns = [
  /MESSAGEBOX\([^\n]{0,200}/gi,
  /WAIT WINDOW[^\n]{0,120}/gi,
  /G_[A-Z0-9_]+/g,
  /TYPE\s*=\s*'[A-Z]{2}'/g,
  /TYPE\s*=\s*\?[A-Z_]+/gi,
  /INSERT INTO[^\n]{0,200}/gi,
  /DELETE FROM[^\n]{0,200}/gi,
  /UPDATE[^\n]{0,200}/gi,
  /SELECT MAX\([^\n]{0,200}/gi,
  /RIGHTS|USR_|USER_|usertst|G_USER|ADD_RIGHT|DEL_RIGHT|EDIT/gi,
  /DO FORM[^\n]{0,120}/gi,
  /DO [A-Z_]+[^\n]{0,120}/gi,
  /CH_NO|BILL_NO|B_TYPE|TRN_NO/gi,
];

let hits = '';
for (const pat of patterns) {
  const ms = [...raw.matchAll(pat)];
  hits += `\n==== ${pat} count=${ms.length} ====\n`;
  const uniq = [...new Set(ms.map((m) => m[0].replace(/\s+/g, ' ').slice(0, 180)))];
  hits += uniq.slice(0, 80).join('\n') + '\n';
}
fs.writeFileSync(path.join(outDir, '_tmp_dc_dcadd_pattern_hits.txt'), hits, 'utf8');

// Analyze dcchk / dcpnd / dcpnt similarly
for (const form of ['dcchk', 'dcpnd', 'dcpnt']) {
  const r = fs.readFileSync(path.join(outDir, `_tmp_dc_${form}_SCT_raw.txt`), 'utf8');
  const caps2 = [...new Set([...r.matchAll(/Caption\s*=\s*"([^"]*)"/gi)].map((m) => m[1]))];
  const dos = [...new Set([...r.matchAll(/DO (FORM )?[^\n]{0,140}/gi)].map((m) => m[0].replace(/\s+/g, ' ').slice(0, 160)))];
  const msgs = [...new Set([...r.matchAll(/MESSAGEBOX\([^\n]{0,160}/gi)].map((m) => m[0].replace(/\s+/g, ' ').slice(0, 160)))];
  fs.writeFileSync(
    path.join(outDir, `_tmp_dc_${form}_summary.txt`),
    `CAPTIONS:\n${caps2.join('\n')}\n\nDO:\n${dos.join('\n')}\n\nMSGS:\n${msgs.join('\n')}\n`,
    'utf8'
  );
}

// Menu hits
console.log(fs.readFileSync(path.join(outDir, '_tmp_dc_menu_hits.txt'), 'utf8'));
console.log('KEY PROCS WRITTEN', Object.keys(byName).length);
console.log('CAPTIONS', uniqCaps.length);
