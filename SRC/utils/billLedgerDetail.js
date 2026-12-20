/** First 20 characters of BILLS.DETAIL for the customer / supplier ledger. */
export function billLedgerDetailText(row) {
  const raw = String(row?.DETAIL ?? row?.detail ?? '').trim();
  if (!raw) return '';
  return raw.length > 20 ? raw.slice(0, 20) : raw;
}

export function billLedgerDetailFull(row) {
  return String(row?.DETAIL ?? row?.detail ?? '').trim();
}

/** A bill whose detail starts with * does not show interest and is left out of the interest total. */
export function billLedgerSkipsInterest(row) {
  if (String(row?.SKIP_INTEREST ?? row?.skip_interest ?? '').trim().toUpperCase() === 'Y') return true;
  return billLedgerDetailFull(row).startsWith('*');
}

function ymdParts(raw) {
  if (raw == null || raw === '') return null;
  if (Object.prototype.toString.call(raw) === '[object Date]' && !Number.isNaN(raw.getTime())) {
    return [raw.getFullYear(), raw.getMonth() + 1, raw.getDate()];
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s) && /[T ]\d/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (dmy) return [Number(dmy[3]), Number(dmy[2]), Number(dmy[1])];
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return [parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate()];
  return null;
}

/** Calendar days from the bill date to the given date. */
export function billLedgerPendingDays(billDate, asOfDate) {
  const bill = ymdParts(billDate);
  const asOf = ymdParts(asOfDate);
  if (!bill || !asOf) return null;
  const ms = Date.UTC(asOf[0], asOf[1] - 1, asOf[2]) - Date.UTC(bill[0], bill[1] - 1, bill[2]);
  const days = Math.round(ms / 86400000);
  return days < 0 ? 0 : days;
}

const BILL_LEDGER_PAY_TYPES = new Set(['BV', 'CV', 'JV']);

function billLedgerRowType(row) {
  return String(row?.VR_TYPE ?? row?.vr_type ?? '').trim().toUpperCase();
}

/** A bill is pending while its last running balance is not zero. */
export function billLedgerBillIsPending(lines) {
  const last = Array.isArray(lines) ? lines[lines.length - 1] : null;
  const cl = parseFloat(last?.CL_BALANCE ?? last?.cl_balance ?? 0) || 0;
  return Math.abs(cl) >= 0.005;
}

function billLedgerClearDate(lines) {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (BILL_LEDGER_PAY_TYPES.has(billLedgerRowType(lines[i]))) {
      return lines[i].VR_DATE ?? lines[i].vr_date ?? lines[i].V_DATE ?? lines[i].v_date;
    }
  }
  const last = lines[lines.length - 1] || {};
  return last.VR_DATE ?? last.vr_date ?? last.BILL_DATE ?? last.bill_date;
}

/**
 * Pending bill: days from bill date to the payment cut-off.
 * Cleared bill: days from bill date to the date payment was received.
 */
export function billLedgerDisplayDays(lines, asOfDate) {
  if (!Array.isArray(lines) || lines.length === 0) return null;
  const billDate = lines[0].BILL_DATE ?? lines[0].bill_date;
  if (billLedgerBillIsPending(lines)) return billLedgerPendingDays(billDate, asOfDate);
  return billLedgerPendingDays(billDate, billLedgerClearDate(lines));
}

/** Interest days for one ledger entry, only when that entry has interest. */
export function billLedgerInterestDays(row) {
  if (billLedgerSkipsInterest(row)) return null;
  const amt = parseFloat(row?.INTEREST_AMT ?? row?.interest_amt ?? '');
  if (!Number.isFinite(amt) || amt <= 0) return null;
  const days = row?.INTEREST_DAYS ?? row?.interest_days;
  if (days == null || days === '') return null;
  const n = Number(days);
  return Number.isFinite(n) ? n : null;
}

/** Payment line on a cleared bill shows the days taken to receive that payment. */
export function billLedgerLineDays(row, lines, asOfDate) {
  if (!billLedgerBillIsPending(lines) && BILL_LEDGER_PAY_TYPES.has(billLedgerRowType(row))) {
    return billLedgerPendingDays(row?.BILL_DATE ?? row?.bill_date, row?.VR_DATE ?? row?.vr_date ?? row?.V_DATE ?? row?.v_date);
  }
  return billLedgerDisplayDays(lines, asOfDate);
}

/** Customer closing = debit + interest − credit. Supplier closing = credit + interest − debit. */
export function billLedgerClosingBalance(dr, cr, interest, supplier) {
  const debit = Number(dr) || 0;
  const credit = Number(cr) || 0;
  const intAmt = Number(interest) || 0;
  return supplier ? credit + intAmt - debit : debit + intAmt - credit;
}
