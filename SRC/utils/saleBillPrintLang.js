/** Sale bill print language. Default English; Hindi translates bill captions. */

const HI_BELOW_20 = [
  'शून्य',
  'एक',
  'दो',
  'तीन',
  'चार',
  'पाँच',
  'छह',
  'सात',
  'आठ',
  'नौ',
  'दस',
  'ग्यारह',
  'बारह',
  'तेरह',
  'चौदह',
  'पंद्रह',
  'सोलह',
  'सत्रह',
  'अठारह',
  'उन्नीस',
];
const HI_BELOW_100 = [
  ...HI_BELOW_20,
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस',
  'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास',
  'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर',
  'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उनासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अठासी', 'नवासी',
  'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

const DOC_TITLE_HI = {
  'TAX INVOICE': 'कर बिल',
  'BILL OF SUPPLY': 'आपूर्ति बिल',
  'RETAIL INVOICE': 'खुदरा बिल',
  'CREDIT NOTE': 'क्रेडिट नोट',
  'GOODS RETURN NOTE': 'माल वापसी नोट',
  'DEBIT NOTE': 'डेबिट नोट',
};

const PARTY_WORD_HI = {
  AND: 'एंड',
  BROS: 'ब्रदर्स',
  BROTHERS: 'ब्रदर्स',
  SONS: 'संस',
  TRADERS: 'ट्रेडर्स',
  TRADER: 'ट्रेडर',
  ENTERPRISES: 'एंटरप्राइजेज',
  ENTERPRISE: 'एंटरप्राइज',
  COMPANY: 'कंपनी',
  STORES: 'स्टोर्स',
  STORE: 'स्टोर',
  AGENCIES: 'एजेंसीज',
  AGENCY: 'एजेंसी',
  TRADING: 'ट्रेडिंग',
  INDUSTRIES: 'इंडस्ट्रीज',
  FOODS: 'फूड्स',
  FOOD: 'फूड',
  GRAINS: 'ग्रेन्स',
  GRAIN: 'ग्रेन',
  SALES: 'सेल्स',
  SALE: 'सेल',
  CORPORATION: 'कॉर्पोरेशन',
  PRIVATE: 'प्राइवेट',
  LIMITED: 'लिमिटेड',
  LTD: 'लिमिटेड',
  PVT: 'प्रा.',
  NADAR: 'नाडर',
  PANDIYA: 'पांडिया',
  PANDYA: 'पांड्या',
  NAYA: 'नया',
  NAI: 'नई',
  BAZAR: 'बाजार',
  BAZAAR: 'बाजार',
  MARKET: 'मार्केट',
  ROAD: 'रोड',
  MARG: 'मार्ग',
  NAGAR: 'नगर',
  COLONY: 'कॉलोनी',
  AREA: 'एरिया',
  STREET: 'स्ट्रीट',
  LANE: 'लेन',
  CHOWK: 'चौक',
  MANDI: 'मंडी',
  GANJ: 'गंज',
  PURA: 'पुरा',
  PUR: 'पुर',
  VIHAR: 'विहार',
  ENCLAVE: 'एन्क्लेव',
  SECTOR: 'सेक्टर',
  BLOCK: 'ब्लॉक',
  FLOOR: 'फ्लोर',
  SHOP: 'शॉप',
  NEAR: 'नियर',
  OPP: 'सामने',
  DELHI: 'दिल्ली',
  NEWDELHI: 'नई दिल्ली',
  MUMBAI: 'मुंबई',
  CHENNAI: 'चेन्नई',
  KOLKATA: 'कोलकाता',
  JAIPUR: 'जयपुर',
  INDORE: 'इंदौर',
  NARELA: 'नरेला',
  INDL: 'इंडस्ट्रियल',
  INDUSTRIAL: 'इंडस्ट्रियल',
  SONIPAT: 'सोनीपत',
  GURUGRAM: 'गुरुग्राम',
  GURGAON: 'गुड़गांव',
  FARIDABAD: 'फरीदाबाद',
  GHAZIABAD: 'गाजियाबाद',
  NOIDA: 'नोएडा',
  HARYANA: 'हरियाणा',
  PUNJAB: 'पंजाब',
  RAJASTHAN: 'राजस्थान',
  GUJARAT: 'गुजरात',
  MAHARASHTRA: 'महाराष्ट्र',
  KARNATAKA: 'कर्नाटक',
  TAMILNADU: 'तमिलनाडु',
  'TAMIL NADU': 'तमिलनाडु',
  UTTAR: 'उत्तर',
  PRADESH: 'प्रदेश',
  MADHYA: 'मध्य',
  INDIA: 'भारत',
  JAYAVEERA: 'जयवीरा',
  JAYAVEER: 'जयवीर',
};

const HI_DIGRAPHS = [
  ['ksh', 'क्ष'],
  ['gya', 'ज्ञ'],
  ['dny', 'ज्ञ'],
  ['chh', 'छ'],
  ['shr', 'श्र'],
  ['kh', 'ख'],
  ['gh', 'घ'],
  ['ch', 'च'],
  ['jh', 'झ'],
  ['th', 'थ'],
  ['dh', 'ध'],
  ['ph', 'फ'],
  ['bh', 'भ'],
  ['sh', 'श'],
  ['zh', 'झ'],
  ['aa', 'आ'],
  ['ee', 'ई'],
  ['ii', 'ई'],
  ['oo', 'ऊ'],
  ['uu', 'ऊ'],
  ['ai', 'ऐ'],
  ['au', 'औ'],
  ['ou', 'औ'],
  ['ae', 'ए'],
];

const HI_CONS = {
  b: 'ब',
  c: 'क',
  d: 'द',
  f: 'फ',
  g: 'ग',
  h: 'ह',
  j: 'ज',
  k: 'क',
  l: 'ल',
  m: 'म',
  n: 'न',
  p: 'प',
  q: 'क',
  r: 'र',
  s: 'स',
  t: 'त',
  v: 'व',
  w: 'व',
  x: 'क्स',
  y: 'य',
  z: 'ज',
};

const HI_VOWEL = {
  a: 'अ',
  e: 'ए',
  i: 'इ',
  o: 'ओ',
  u: 'उ',
};

const HI_MATRA = {
  a: 'ा',
  e: 'े',
  i: 'ि',
  o: 'ो',
  u: 'ु',
  aa: 'ा',
  ee: 'ी',
  ii: 'ी',
  oo: 'ू',
  uu: 'ू',
  ai: 'ै',
  au: 'ौ',
  ou: 'ौ',
  ae: 'े',
};

const UNIT_HI = {
  Bags: 'बोरी',
  Katta: 'कट्टा',
  Thalis: 'थैली',
  'Thalis/Pkts.': 'थैली/पैकेट',
  THALI: 'थैली',
  THALIS: 'थैली',
  THAILI: 'थैली',
  THAILIS: 'थैली',
};

export function isSaleBillHindi(lang) {
  return String(lang || '').trim().toLowerCase() === 'hi';
}

export function saleBillText(lang, english, hindi) {
  return isSaleBillHindi(lang) ? hindi : english;
}

export function saleBillDocTitleLang(title, lang) {
  const raw = String(title || '').trim();
  if (!isSaleBillHindi(lang)) return raw;
  return DOC_TITLE_HI[raw.toUpperCase()] || raw;
}

export function saleBillUnitLang(unit, lang) {
  const raw = String(unit || '').trim();
  if (!isSaleBillHindi(lang) || !raw) return raw;
  return UNIT_HI[raw] || UNIT_HI[raw.toUpperCase()] || raw;
}

export function saleBillWeightHeaderLang(label, lang) {
  const raw = String(label || '').trim();
  if (!isSaleBillHindi(lang)) return raw;
  if (/kg/i.test(raw)) return 'किलो में';
  if (/qtl/i.test(raw)) return 'क्विंटल में';
  return raw;
}

export function saleBillRateHeaderLang(label, lang) {
  const raw = String(label || '').trim();
  if (!isSaleBillHindi(lang)) return raw;
  return raw
    .replace(/Per Kg/gi, 'प्रति किलो')
    .replace(/In Qtl\.?/gi, 'प्रति क्विंटल')
    .replace(/per Unit/gi, 'प्रति इकाई')
    .replace(/\/ Unit/gi, '/ इकाई');
}

export function saleBillRateCalLang(label, lang) {
  const raw = String(label || '').trim();
  if (!isSaleBillHindi(lang)) return raw;
  if (raw === 'Unit') return 'इकाई';
  if (raw === 'Kg') return 'किलो';
  if (raw === 'Qtl') return 'क्विंटल';
  return raw;
}

export function saleBillTaxNameLang(name, lang) {
  if (!isSaleBillHindi(lang)) return name;
  if (name === 'CGST') return 'सीजीएसटी';
  if (name === 'SGST') return 'एसजीएसटी';
  if (name === 'IGST') return 'आईजीएसटी';
  return name;
}

function transliteratePartyWord(word) {
  const raw = String(word || '');
  if (!raw) return '';
  if (/[\u0900-\u097F]/.test(raw)) return raw;
  const upper = raw.toUpperCase().replace(/[^A-Z]/g, '');
  if (PARTY_WORD_HI[upper]) return PARTY_WORD_HI[upper];
  const letterHi = {
    A: 'ए', B: 'बी', C: 'सी', D: 'डी', E: 'ई', F: 'एफ', G: 'जी', H: 'एच', I: 'आई', J: 'जे',
    K: 'के', L: 'एल', M: 'एम', N: 'एन', O: 'ओ', P: 'पी', Q: 'क्यू', R: 'आर', S: 'एस', T: 'टी',
    U: 'यू', V: 'वी', W: 'डब्ल्यू', X: 'एक्स', Y: 'वाई', Z: 'जेड',
  };
  if (/^[A-Z]$/i.test(raw)) return letterHi[raw.toUpperCase()] || raw;
  if (/^[A-Z](\.[A-Z])+\.?$/i.test(raw)) {
    return raw
      .split('.')
      .filter(Boolean)
      .map((ch) => letterHi[ch.toUpperCase()] || ch)
      .join('.');
  }
  const src = raw.toLowerCase();
  let out = '';
  let i = 0;
  let pendingCons = '';
  const flushCons = () => {
    if (!pendingCons) return;
    out += pendingCons;
    pendingCons = '';
  };
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    const three = src.slice(i, i + 3);
    const tri = HI_DIGRAPHS.find(([lat]) => lat.length === 3 && three === lat);
    const di = HI_DIGRAPHS.find(([lat]) => lat.length === 2 && two === lat);
    if (tri || di) {
      const [lat, hi] = tri || di;
      if (HI_MATRA[lat] || HI_VOWEL[lat]) {
        if (pendingCons) {
          out += pendingCons + (HI_MATRA[lat] || '');
          pendingCons = '';
        } else {
          out += HI_VOWEL[lat] || hi;
        }
      } else {
        flushCons();
        pendingCons = hi;
      }
      i += lat.length;
      continue;
    }
    const ch = src[i];
    if (HI_VOWEL[ch]) {
      if (pendingCons) {
        // Final "a" keeps the inherent vowel, as in NADAR → नाडर.
        out += pendingCons + (ch === 'a' ? 'ा' : HI_MATRA[ch] || '');
        pendingCons = '';
      } else {
        out += HI_VOWEL[ch];
      }
      i += 1;
      continue;
    }
    if (pendingCons && ch === 'y') {
      pendingCons += '्य';
      i += 1;
      continue;
    }
    if (HI_CONS[ch]) {
      flushCons();
      pendingCons = HI_CONS[ch];
      i += 1;
      continue;
    }
    flushCons();
    out += raw[i] || ch;
    i += 1;
  }
  flushCons();
  return out || raw;
}

/** Address line in Hindi script when the bill language is Hindi. Numbers stay as they are. */
export function saleBillAddressLang(address, lang) {
  return saleBillPartyNameLang(address, lang);
}

/** Party name in Hindi script when the bill language is Hindi. */
export function saleBillPartyNameLang(name, lang) {
  const raw = String(name || '').trim();
  if (!raw || !isSaleBillHindi(lang)) return raw;
  return raw
    .replace(/&/g, ' और ')
    .split(/(\s+|\/|,|\.|—|-)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part) || part === '/' || part === ',' || part === '.' || part === '—' || part === '-') return part;
      if (/^[A-Z]{5,}$/.test(part) && !PARTY_WORD_HI[part]) return part;
      if (part.endsWith('.')) return transliteratePartyWord(part.slice(0, -1)) + '.';
      return transliteratePartyWord(part);
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function hiTwoDigits(n) {
  return HI_BELOW_100[n] || '';
}

function hiThreeDigits(n) {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h === 0) return hiTwoDigits(rest);
  return HI_BELOW_20[h] + ' सौ' + (rest ? ' ' + hiTwoDigits(rest) : '');
}

function hiIntToWords(num) {
  if (num === 0) return 'शून्य';
  let n = Math.floor(Math.abs(num));
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(hiThreeDigits(crore) + ' करोड़');
  if (lakh) parts.push(hiThreeDigits(lakh) + ' लाख');
  if (thousand) parts.push(hiThreeDigits(thousand) + ' हज़ार');
  if (n) parts.push(hiThreeDigits(n));
  return parts.join(' ').trim();
}

export function rupeesToWordsHindi(amount) {
  const x = Number(amount);
  if (Number.isNaN(x)) return '';
  const rupees = Math.floor(x);
  const paise = Math.round((x - rupees) * 100);
  let s = 'रुपये ' + hiIntToWords(rupees);
  if (paise > 0) s += ' और ' + hiIntToWords(paise) + ' पैसे';
  s += ' मात्र';
  return s;
}
