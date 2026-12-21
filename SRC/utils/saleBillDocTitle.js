/**
 * VFP MHEAD from SALE.TYPE numeric 1–9 (GrainFAS sale bill print).
 * Type 1 also depends on global MON (retail); when unknown, use tax heuristic.
 */
export function saleBillDocTitleFromVfpType(typeNum, options = {}) {
  const n = Number(typeNum);
  if (!Number.isFinite(n)) return null;
  const monO = options.monO;
  const billTaxSum = Number(options.billTaxSum);
  const taxOk = Number.isFinite(billTaxSum) && Math.abs(billTaxSum) > 0.0001;

  switch (n) {
    case 1: {
      if (monO === true || monO === 'O' || monO === 'Y' || monO === 'y') return 'RETAIL INVOICE';
      if (monO === false || monO === 'N' || monO === 'n') return 'BILL OF SUPPLY';
      return taxOk ? 'RETAIL INVOICE' : 'BILL OF SUPPLY';
    }
    case 2:
      return 'BILL OF SUPPLY';
    case 3:
    case 6:
    case 9:
      return 'TAX INVOICE';
    case 4:
      return 'GOODS RETURN NOTE';
    case 8:
      return 'CREDIT NOTE';
    case 5:
      return 'GOODS RETURN NOTE';
    case 7:
      return 'DEBIT NOTE';
    default:
      return null;
  }
}

/** True when SALE.TYPE corresponds to ledger / print “credit note” UX (bill no emphasis). */
export function saleBillOracleTypeIsCreditNote(typeNum) {
  const n = Number(typeNum);
  return n === 4 || n === 8;
}

/** Original sale bill on a goods return / credit note. VFP stores it in RB_NO, RB_TYPE, RB_DATE. */
export function saleBillOriginalInvoiceRef(row) {
  const pick = (...keys) => {
    for (const k of keys) {
      const v = row?.[k];
      if (v == null) continue;
      const s = String(v).trim();
      if (s && s !== '0') return v;
    }
    return '';
  };
  return {
    no: pick('RB_NO', 'rb_no', 'SB_NO', 'sb_no'),
    type: pick('RB_TYPE', 'rb_type', 'SB_TYPE', 'sb_type'),
    date: pick('RB_DATE', 'rb_date', 'SB_DATE', 'sb_date'),
  };
}

/** SALE.CAL: 1 = rate on weight, 2 = rate per unit (qty × rate). */
export function saleBillLineCal(row) {
  const n = Number(row?.CAL ?? row?.cal);
  return n === 2 ? 2 : 1;
}

/** COMPDET.AMT_CAL 'K' stores weight in kg; every other value is quintal. */
export function saleBillAmtCalIsKg(gAmtCal) {
  return String(gAmtCal ?? '').trim().toUpperCase() === 'K';
}

/** CAL 1 + COMPDET.AMT_CAL 'K' is per kg; otherwise quintal. */
export function saleBillCal1RateLabel(gAmtCal) {
  return saleBillAmtCalIsKg(gAmtCal) ? 'Per Kg' : 'In Qtl.';
}

/** Subtitle under the weight column. */
export function saleBillWeightHeaderLabel(gAmtCal) {
  return saleBillAmtCalIsKg(gAmtCal) ? 'in Kg' : 'in Qtl.';
}

/** Column subtitle under Rate. Mixed bills name both. */
export function saleBillRateHeaderLabel(lines, gAmtCal) {
  const list = Array.isArray(lines) ? lines : [];
  const cal1 = saleBillCal1RateLabel(gAmtCal);
  if (!list.length) return cal1;
  const cals = list.map(saleBillLineCal);
  if (cals.every((c) => c === 2)) return 'per Unit';
  if (cals.every((c) => c === 1)) return cal1;
  return `${cal1.replace(/\.$/, '')} / Unit`;
}

export function saleBillRateCalCaption(row, gAmtCal) {
  if (saleBillLineCal(row) === 2) return 'Unit';
  return saleBillAmtCalIsKg(gAmtCal) ? 'Kg' : 'Qtl';
}

/** Printable “Unit” from SALE.STATUS on bill lines (Fox-style bag / katta / hkatta). */
export function saleBillStatusUnitLabel(statusRaw) {
  const c = String(statusRaw ?? '').trim().toUpperCase().charAt(0);
  if (c === 'B') return 'Bags';
  if (c === 'K') return 'Katta';
  if (c === 'H') return 'Thalis';
  return '';
}
