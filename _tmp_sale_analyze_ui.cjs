const fs = require('fs');
const procs = fs.readFileSync('E:/WINDAL/APPTEST/_tmp_sale_sale_gst_lroad_SCT_procs.txt', 'utf8');
const raw = fs.readFileSync('E:/WINDAL/APPTEST/_tmp_sale_sale_gst_lroad_SCT_raw.txt', 'utf8');

const u = [...procs.matchAll(/USERTST\(\s*'([^']+)'\s*\)/gi)].map((x) => x[1]);
console.log('USERTST calls:', [...new Set(u)]);

const doForms = [...raw.matchAll(/DO\s+FORM\s+([A-Za-z0-9_&]+)/gi)].map((x) => x[1]);
console.log('DO FORM:', [...new Set(doForms)].sort());

const doPrg = [...raw.matchAll(/\bDO\s+([A-Za-z0-9_\\]+)/gi)]
  .map((x) => x[1])
  .filter((x) => !/^(CASE|WHILE|WHILE|FORM|IF|DEFAULT)$/i.test(x));
console.log('DO prg-ish sample:', [...new Set(doPrg)].filter((x) => /sale|pnt|rpt|sms|user|post/i.test(x)).sort());

// Print button click contexts
const idxs = [];
let idx = 0;
const low = procs.toLowerCase();
while ((idx = low.indexOf('salepnt', idx)) >= 0) {
  idxs.push(idx);
  idx += 1;
}
console.log('salepnt occurrences', idxs.length);
for (const i of idxs.slice(0, 8)) {
  console.log('---\n' + procs.slice(Math.max(0, i - 120), i + 280));
}

// Pageframe
const lines = raw.split(/\r?\n/);
const pageHits = [];
for (let i = 0; i < lines.length; i++) {
  if (/pageframe|BaseClass = .Page.|Name = .Page\d/i.test(lines[i])) {
    pageHits.push(i + 1 + ': ' + lines[i].trim().slice(0, 140));
  }
}
console.log('pageHits', pageHits.length);
console.log(pageHits.slice(0, 30).join('\n'));

// Caption = Posting nearby - likely a page
for (let i = 0; i < lines.length; i++) {
  if (/Caption = \"Posting\"|Caption = \"Amount Cal|Caption = \"Dami Cal|Name = \"Page/i.test(lines[i])) {
    console.log(i + 1 + ':', lines[i].trim().slice(0, 160));
  }
}
