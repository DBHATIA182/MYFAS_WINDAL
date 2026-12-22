import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { toInputDateString, toOracleDate, toDisplayDate, normalizeHtmlDateValue } from '../utils/dateFormat';
import SaleBillPrintModal from '../components/SaleBillPrintModal';
import SaleBillPostingModal from '../components/SaleBillPostingModal';
import SaleEntryTopBar from '../components/SaleEntryTopBar';
import SaleEntryScreenHeader from '../components/SaleEntryScreenHeader';
import MasterPartyCreateModal, { PartyAddButton, PartyEditButton, fetchMasterAccountRow } from '../components/MasterPartyCreateModal';
import { clampYmdToFinYear, defaultDocDateInFinYear } from '../utils/saleEntryFinYear';
import { upsertMasterParty } from '../utils/upsertMasterParty';

const reqOpts = { withCredentials: true, timeout: 120000 };

/** Maps SALE.TYPE (1–9) to print API letter bucket (same as Slide13). */
const SALE_LIST_NUMTYPE_TO_PRINT = {
  1: 'SL',
  2: 'CH',
  3: 'SL',
  4: 'CN',
  5: 'CN',
  6: 'SE',
  7: 'SL',
  8: 'CN',
  9: 'RC',
};

function parseCal(v) {
  const d = String(v ?? '1').replace(/\D/g, '').slice(0, 1);
  return d === '2' ? 2 : 1;
}

/** Show blank instead of 0 so numeric fields are easier to type into. */
function dispNum(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '';
  return String(n);
}

function parseNumInput(raw) {
  const s = String(raw ?? '').trim();
  if (s === '' || s === '-' || s === '.') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/** Max 9999999999.999 (WEIGHT); max 9999999999.99 (LABOUR, FREIGHT, INS, OTH_EXP). */
const SALE_MAX_WEIGHT = 9999999999.999;
const SALE_MAX_CHARGE = 9999999999.99;

function clampSaleWeight(n) {
  const x = Number(n) || 0;
  const c = Math.max(0, Math.min(SALE_MAX_WEIGHT, x));
  return Math.round(c * 1000) / 1000;
}

function clampSaleCharge(n) {
  const x = Number(n) || 0;
  const c = Math.max(0, Math.min(SALE_MAX_CHARGE, x));
  return Math.round(c * 100) / 100;
}

/** Oth / round-off may be negative (paise adjustment to whole rupees). */
function clampSaleOthSigned(n) {
  const x = Number(n) || 0;
  const c = Math.max(-SALE_MAX_CHARGE, Math.min(SALE_MAX_CHARGE, x));
  return Math.round(c * 100) / 100;
}

/** Shown when field is not being edited: trim trailing zeros; blank for zero. */
function committedWeightStr(v) {
  const n = clampSaleWeight(Number(v));
  if (n === 0) return '';
  const s = n.toFixed(3);
  return s.replace(/\.?0+$/, '') || '0';
}

function roundBkRate4(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 10000) / 10000;
}

function parseBkRateInput(raw) {
  const s = String(raw ?? '').trim();
  if (s === '' || s === '.' || s === '-') return 0;
  const norm = s.startsWith('.') ? `0${s}` : s;
  const n = Number(norm);
  if (!Number.isFinite(n)) return 0;
  return roundBkRate4(Math.max(0, Math.min(99.9999, n)));
}

function committedBkRateStr(v) {
  const n = roundBkRate4(Number(v));
  if (n === 0) return '';
  return n.toFixed(4);
}

function committedChargeStr(v) {
  const n = clampSaleCharge(Number(v));
  if (n === 0) return '';
  const s = n.toFixed(2);
  return s.replace(/\.?0+$/, '') || '0';
}

/**
 * Keeps a single decimal point and caps integer / fraction length while typing
 * (avoids toFixed on every keystroke, which breaks "12." and similar).
 */
function sanitizeNonNegDecimal(raw, maxIntDigits, maxFracDigits) {
  const s0 = String(raw ?? '').replace(/,/g, '');
  if (s0.trim() === '') return '';
  let s = s0.replace(/[^\d.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot !== -1) {
    s = `${s.slice(0, firstDot + 1)}${s.slice(firstDot + 1).replace(/\./g, '')}`;
  }
  const dot = s.indexOf('.');
  let intPart = dot === -1 ? s : s.slice(0, dot);
  let fracPart = dot === -1 ? '' : s.slice(dot + 1);
  intPart = intPart.replace(/\D/g, '').slice(0, maxIntDigits);
  fracPart = fracPart.replace(/\D/g, '').slice(0, maxFracDigits);
  if (dot === -1) return intPart;
  const trailingDot = s0.trim().endsWith('.') && fracPart === '';
  if (trailingDot) return intPart === '' ? '.' : `${intPart}.`;
  if (intPart === '' && fracPart !== '') return `0.${fracPart}`;
  if (intPart === '' && fracPart === '') return '';
  return `${intPart}.${fracPart}`;
}

/** Like {@link sanitizeNonNegDecimal} but allows a single leading minus (oth/roff). */
function sanitizeSignedOthDecimal(raw, maxIntDigits, maxFracDigits) {
  const s0 = String(raw ?? '').replace(/,/g, '').trim();
  if (s0 === '') return '';
  const neg = s0.startsWith('-');
  const core = neg ? s0.slice(1) : s0;
  const sanitized = sanitizeNonNegDecimal(core, maxIntDigits, maxFracDigits);
  if (sanitized === '') return neg ? '-' : '';
  if (sanitized === '.') return neg ? '-.' : '.';
  return neg ? `-${sanitized}` : sanitized;
}

function committedOthStr(v) {
  const n = clampSaleOthSigned(Number(v));
  if (n === 0) return '';
  const abs = Math.abs(n);
  const s = abs.toFixed(2).replace(/\.?0+$/, '') || '0';
  return n < 0 ? `-${s}` : s;
}

/** Rate: round to 2 decimals (#######.00). */
function roundRate2(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100) / 100;
}

function fmtCellAmt(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '';
  return n.toFixed(2);
}

/** Line tax / amount cells: always show two decimals (including 0.00). */
function fmtAmtAlways(v) {
  const n = Number(v);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

/** Mobile footer: icon + label (label hidden on phone via CSS). */
function SaleBillFooterButton({ icon, className = '', children, ...props }) {
  return (
    <button type="button" className={`sale-bill-footer-btn ${className}`.trim()} {...props}>
      <span className="sale-bill-footer-btn__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="sale-bill-footer-btn__text">{children}</span>
    </button>
  );
}

function clampTaxPer(n) {
  const x = Number(n) || 0;
  return Math.max(0, Math.min(100, Math.round(x * 100) / 100));
}

/**
 * Fox-style line weight from qty, status, UNIT_WGT (item), G_AMT_CAL (COMPDET amt_cal).
 * When UNIT_WGT≠0: G_AMT_CAL='K' → ROUND(QNTY×UNIT_WGT,3), else ROUND(QNTY×UNIT_WGT/100,3).
 * When UNIT_WGT=0: STATUS B/K/H use fixed factors (quintal base B=QNTY×100/100, K=QNTY×50/100,
 *   H=QNTY×30/100); when G_AMT_CAL='K' the base is scaled ×100 to store in Kg (Fox: WEIGHT=WEIGHT*100),
 *   else the quintal base is kept. Other statuses: G_AMT_CAL='K' → ROUND(existingWeight×100,3)
 *   when weight>0, else ROUND(QNTY×100,3).
 */
function computeLineWeight(qnty, status, unitWgt, gAmtCal, existingWeight) {
  const q = Number(qnty) || 0;
  if (q <= 0) return null;
  const uw = Number(unitWgt) || 0;
  const gk = String(gAmtCal ?? '').trim().toUpperCase();
  const st = String(status ?? 'B').trim().toUpperCase().slice(0, 1) || 'B';

  if (uw !== 0) {
    const prod = q * uw;
    const w = gk === 'K' ? Math.round(prod * 1000) / 1000 : Math.round((prod / 100) * 1000) / 1000;
    return clampSaleWeight(w);
  }

  if (st === 'B' || st === 'K' || st === 'H') {
    const factor = st === 'B' ? 100 : st === 'K' ? 50 : 30;
    // Quintal base = ROUND(QNTY×factor/100, 3); when AMT_CAL='K' store in Kg (base ×100).
    const baseQ = Math.round((q * factor) / 100 * 1000) / 1000;
    const w = gk === 'K' ? Math.round(baseQ * 100 * 1000) / 1000 : baseQ;
    return clampSaleWeight(w);
  }

  if (gk === 'K') {
    const ew = Number(existingWeight) || 0;
    if (ew > 0) return clampSaleWeight(Math.round(ew * 100 * 1000) / 1000);
    return clampSaleWeight(Math.round(q * 100 * 1000) / 1000);
  }

  return null;
}

function scrollAndFocusInput(el) {
  if (!el || el.disabled) return false;
  try {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
  } catch {
    try {
      el.scrollIntoView({ block: 'center' });
    } catch (_) {}
  }
  try {
    el.focus({ preventScroll: true });
  } catch {
    try {
      el.focus();
    } catch (_) {}
  }
  if (typeof el.select === 'function' && el.type !== 'date' && el.type !== 'number') {
    try {
      el.select();
    } catch (_) {}
  }
  return true;
}

function focusNextInForm(rootEl, currentEl) {
  if (!rootEl || !currentEl) return;
  const list = Array.from(rootEl.querySelectorAll('input:not([type="hidden"]):not([type="button"]), select, textarea')).filter(
    (el) => !el.disabled && !el.readOnly && el.getAttribute('tabindex') !== '-1'
  );
  const i = list.indexOf(currentEl);
  if (i >= 0 && i < list.length - 1) {
    list[i + 1].focus();
  }
}

/** After ch_no / so_no pick, move focus to Qty on the same line. */
function focusSaleBillLineQnty(lineIdx) {
  window.requestAnimationFrame(() => {
    const root = document.querySelector('.slide-21-sale-bill');
    if (!root) return;
    const el = root.querySelector(`input[data-sale-line-qty="${lineIdx}"]`);
    if (!el || el.disabled) return;
    try {
      el.focus();
      if (typeof el.select === 'function') el.select();
    } catch (_) {}
  });
}

function handleEnterAsTab(e) {
  if (e.key !== 'Enter') return;
  const t = e.target;
  if (!t || t.closest('.slide-21-sale-bill-ignore-enter')) return;
  if (t.tagName === 'TEXTAREA') return;
  if (t.tagName === 'BUTTON' && (t.type === 'submit' || t.getAttribute('type') === 'submit')) return;
  if (t.tagName === 'INPUT' && (t.type === 'submit' || t.type === 'button')) return;
  e.preventDefault();
  const root = t.closest('.slide-21-sale-bill');
  if (root) focusNextInForm(root, t);
}

/** Line grid N(6): challan no / SO no. */
function parseLineInt6Input(raw) {
  const s = String(raw ?? '').replace(/\D/g, '').slice(0, 6);
  if (!s) return '';
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return '';
  return String(Math.min(999999, Math.floor(n)));
}

function displayLineInt6(n) {
  const x = Number(n);
  if (!Number.isFinite(x) || x <= 0) return '';
  return String(Math.min(999999, Math.floor(x)));
}

function formatPickDate(d) {
  if (!d) return '—';
  return toDisplayDate(toInputDateString(d));
}

function SaleBillLinePickModal({ open, title, hint, emptyMessage, loading, rows, columns, hi, onHi, onClose, onPick, filterBar }) {
  const cardRef = useRef(null);
  const rowRefs = useRef([]);

  const safeHi = Math.min(Math.max(0, hi), Math.max(0, rows.length - 1));

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      try {
        cardRef.current?.focus();
      } catch (_) {}
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, loading, rows.length]);

  useEffect(() => {
    if (!open || loading || rows.length === 0) return;
    const el = rowRefs.current[safeHi];
    if (el?.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [open, loading, rows.length, safeHi]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (loading || rows.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        onHi(Math.min(safeHi + 1, rows.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        onHi(Math.max(safeHi - 1, 0));
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const row = rows[safeHi];
        if (row) onPick(row);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, loading, rows, safeHi, onHi, onPick, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="sale-bill-pick-overlay slide-21-sale-bill-ignore-enter"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={cardRef}
        className="sale-bill-pick-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-bill-pick-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sale-bill-pick-card__head">
          <h3 id="sale-bill-pick-title">{title}</h3>
          {hint ? <p className="sale-bill-pick-card__hint">{hint}</p> : null}
          {filterBar ? <div className="sale-bill-pick-card__filter">{filterBar}</div> : null}
          <button type="button" className="btn btn-secondary sale-bill-pick-card__close" onClick={onClose}>
            Close
          </button>
        </header>
        {loading ? (
          <p className="sale-bill-pick-card__loading">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="sale-bill-pick-card__empty">{emptyMessage || 'No pending rows.'}</p>
        ) : (
          <div className="sale-bill-pick-table-wrap">
            <table className="report-table sale-bill-pick-table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr
                    key={i}
                    ref={(el) => {
                      rowRefs.current[i] = el;
                    }}
                    className={i === safeHi ? 'sale-bill-pick-row--hi' : 'sale-bill-pick-row-clickable'}
                    onMouseEnter={() => onHi(i)}
                    onClick={() => onPick(row)}
                  >
                    {columns.map((c) => (
                      <td key={c.key}>{c.render(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sale-bill-pick-card__foot">
          Tap a row to select · ↑ ↓ move (keyboard) · Enter · Esc to close
        </p>
      </div>
    </div>,
    document.body
  );
}

function highlightMatch(text, q) {
  if (text == null) return null;
  const s = String(text);
  const query = String(q ?? '').trim();
  if (!query) return s;
  const lower = s.toLowerCase();
  const qi = lower.indexOf(query.toLowerCase());
  if (qi === -1) return s;
  return (
    <>
      {s.slice(0, qi)}
      <mark className="search-highlight">{s.slice(qi, qi + query.length)}</mark>
      {s.slice(qi + query.length)}
    </>
  );
}

function emptyLine(defaultPlant = '') {
  const pc = String(defaultPlant ?? '').trim();
  return {
    trn_no: 1,
    ch_no: '',
    ch_type: '',
    so_no: '',
    item_code: '',
    item_name: '',
    s_code: '',
    marka: '',
    item_rem: '',
    plant_code: pc,
    qnty: 0,
    status: 'B',
    item_unit: '',
    cal: '1',
    weight: 0,
    rate: 0,
    amount: 0,
    dis_per: 0,
    dis_amt: 0,
    taxable: 0,
    cgst_per: 0,
    sgst_per: 0,
    igst_per: 0,
    cgst_amt: 0,
    sgst_amt: 0,
    igst_amt: 0,
    bk_rate: 0,
    bk_bw: 'A',
    bk_amt: 0,
    unit_wgt: 0,
    /** When true, qty/status/item-driven weight is not overwritten (user typed weight). */
    weight_manual: false,
  };
}

/** maxLength=1 controlled fields: the browser appends if the existing char is not selected; slice(0,1) would keep the old letter. */
function singleCharFromInput(raw) {
  const u = String(raw ?? '').toUpperCase();
  if (!u) return '';
  return u.length > 1 ? u.slice(-1) : u.slice(0, 1);
}

/** Single-char fields: select all on focus so the next key replaces (avoids maxLength=1 append stuck on first letter). */
function selectAllOnFocus(e) {
  const el = e?.target;
  if (!el || typeof el.select !== 'function') return;
  requestAnimationFrame(() => {
    try {
      el.select();
    } catch (_) {}
  });
}

export default function Slide21SaleBill({ apiBase, formData, userName, onPrev, onReset, viewMode = 'desktop', saleReturn = false }) {
  const isMobileView = viewMode === 'mobile';
  const lastPostedBillRef = useRef(null);
  /** Bumps when a new bill-slot fetch starts; stale responses must not overwrite UI (Prev vs late Next). */
  const billSlotFetchGenRef = useRef(0);
  const billNoRef = useRef('');
  const modeRef = useRef('new');
  const brokerSearchRef = useRef(null);
  const brokerPickLockRef = useRef(false);
  const pendingBrokerFocusRef = useRef(false);
  /** When Prev/Next lands on an empty slot from Edit, we set mode to `new` without re-running Edit→New reset. */
  const skipClearOnEditToNewEffectRef = useRef(false);
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compS = toInputDateString(formData.comp_s_dt ?? formData.COMP_S_DT);
  const compE = toInputDateString(formData.comp_e_dt ?? formData.COMP_E_DT);

  const [perm, setPerm] = useState(null);
  const [masterPartyPerm, setMasterPartyPerm] = useState(null);
  const [masterPartyModal, setMasterPartyModal] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [parties, setParties] = useState([]);
  const [brokers, setBrokers] = useState([]);
  const [lookups, setLookups] = useState({ markas: [], plants: [], items: [] });
  const [loading, setLoading] = useState(true);
  const [mastersLoading, setMastersLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [invoiceKind, setInvoiceKind] = useState('retail');
  const typeNum = saleReturn ? 4 : invoiceKind === 'tax' ? 3 : 1;
  const vrType = saleReturn ? 'W' : invoiceKind === 'tax' ? 'Y' : 'S';
  const docTitle = saleReturn ? 'Goods Return Note' : 'Sale bill';
  const billNoLabel = saleReturn ? 'C.N.No' : 'Bill no';
  const [rbNo, setRbNo] = useState('');
  const [rbDateYmd, setRbDateYmd] = useState('');
  const [rbType, setRbType] = useState('N');
  const [returnPromptOpen, setReturnPromptOpen] = useState(false);
  const [returnSourceRows, setReturnSourceRows] = useState([]);
  const [returnSourceLoading, setReturnSourceLoading] = useState(false);
  const [returnPromptErr, setReturnPromptErr] = useState('');

  const [bType, setBType] = useState('N');
  const [billDateYmd, setBillDateYmd] = useState(() => toInputDateString(new Date()));
  const [mode, setMode] = useState('new');
  const [billNo, setBillNo] = useState('');
  const [saleInvNo, setSaleInvNo] = useState('');
  /** After first successful Save new bill, further saves use edit until Next bill clears the form. */
  const [postedNewBill, setPostedNewBill] = useState(false);
  const [postingOpen, setPostingOpen] = useState(false);

  useEffect(() => {
    billNoRef.current = String(billNo ?? '').trim();
  }, [billNo]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  const [code, setCode] = useState('');
  const [delvCode, setDelvCode] = useState('');
  const [bCode, setBCode] = useState('');
  const [billedSearch, setBilledSearch] = useState('');
  const [shippedSearch, setShippedSearch] = useState('');
  const [brokerSearch, setBrokerSearch] = useState('');
  const [billedHi, setBilledHi] = useState(0);
  const [shippedHi, setShippedHi] = useState(0);
  const [brokerHi, setBrokerHi] = useState(0);
  /** When false, search + list are hidden after a value is chosen; user uses Change / Add to reopen. */
  const [billedFinderOpen, setBilledFinderOpen] = useState(true);
  const [shippedFinderOpen, setShippedFinderOpen] = useState(false);
  const [brokerFinderOpen, setBrokerFinderOpen] = useState(false);
  const [days, setDays] = useState(0);
  const [partyGst, setPartyGst] = useState('');
  const [compGst, setCompGst] = useState('');

  const [labour, setLabour] = useState(0);
  const [freight, setFreight] = useState(0);
  const [ins, setIns] = useState(0);
  const [othExp, setOthExp] = useState(0);
  const [addCode, setAddCode] = useState('');
  /** Raw text while editing decimal fields (null = show committed numeric string). */
  const [labourText, setLabourText] = useState(null);
  const [freightText, setFreightText] = useState(null);
  const [insText, setInsText] = useState(null);
  const [othExpText, setOthExpText] = useState(null);
  const [lineWeightEdit, setLineWeightEdit] = useState(null);
  const [lineBkRateEdit, setLineBkRateEdit] = useState(null);
  const [tdsOnAmt, setTdsOnAmt] = useState(0);
  const [tdsPer, setTdsPer] = useState(0);
  const [tdsAmt, setTdsAmt] = useState(0);

  const [truckNo, setTruckNo] = useState('');
  const [tpt, setTpt] = useState('');
  const [grNo, setGrNo] = useState('');

  const [lines, setLines] = useState([emptyLine()]);
  const [billPick, setBillPick] = useState([]);
  const [pickListDateYmd, setPickListDateYmd] = useState('');
  const [pickListBillNo, setPickListBillNo] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const [billPrintParams, setBillPrintParams] = useState(null);
  const [challanPick, setChallanPick] = useState({ open: false, lineIdx: -1, rows: [], loading: false, hi: 0, cp: 'P' });
  const [soPick, setSoPick] = useState({ open: false, lineIdx: -1, rows: [], loading: false, hi: 0, brokerMode: '' });

  const billDateOracle = useMemo(() => toOracleDate(billDateYmd), [billDateYmd]);
  const compYear = String(formData.comp_year ?? formData.COMP_YEAR ?? '').trim();

  const billedPartyInfo = useMemo(() => {
    if (!code) return null;
    return parties.find((p) => String(p.CODE ?? p.code) === String(code)) ?? null;
  }, [code, parties]);

  const shippedPartyInfo = useMemo(() => {
    if (!delvCode || String(delvCode) === String(code)) return null;
    return parties.find((p) => String(p.CODE ?? p.code) === String(delvCode)) ?? null;
  }, [delvCode, code, parties]);

  const shippedSameAsBilled = !delvCode || String(delvCode) === String(code);

  const filteredBilledParties = useMemo(() => {
    const q = billedSearch.trim().toLowerCase();
    if (!q) return [];
    return parties
      .filter((p) => {
        const pc = String(p.CODE ?? p.code ?? '').toLowerCase();
        const name = String(p.NAME ?? p.name ?? '').toLowerCase();
        const city = String(p.CITY ?? p.city ?? '').toLowerCase();
        return pc.includes(q) || name.includes(q) || city.includes(q);
      })
      .slice(0, 50);
  }, [parties, billedSearch]);

  const filteredShippedParties = useMemo(() => {
    const q = shippedSearch.trim().toLowerCase();
    if (!q) return [];
    return parties
      .filter((p) => {
        const pc = String(p.CODE ?? p.code ?? '').toLowerCase();
        const name = String(p.NAME ?? p.name ?? '').toLowerCase();
        const city = String(p.CITY ?? p.city ?? '').toLowerCase();
        return pc.includes(q) || name.includes(q) || city.includes(q);
      })
      .slice(0, 50);
  }, [parties, shippedSearch]);

  const filteredBrokersList = useMemo(() => {
    const q = brokerSearch.trim().toLowerCase();
    if (!q) return [];
    return brokers
      .filter((p) => {
        const pc = String(p.CODE ?? p.code ?? '').toLowerCase();
        const name = String(p.NAME ?? p.name ?? '').toLowerCase();
        const city = String(p.CITY ?? p.city ?? '').toLowerCase();
        return pc.includes(q) || name.includes(q) || city.includes(q);
      })
      .slice(0, 50);
  }, [brokers, brokerSearch]);

  useEffect(() => {
    setBilledHi(0);
  }, [billedSearch]);
  useEffect(() => {
    setShippedHi(0);
  }, [shippedSearch]);
  useEffect(() => {
    setBrokerHi(0);
  }, [brokerSearch]);

  useEffect(() => {
    if (!code) {
      setBilledFinderOpen(true);
      setShippedFinderOpen(false);
      setBrokerFinderOpen(false);
    }
  }, [code]);

  useEffect(() => {
    if (code && !String(bCode ?? '').trim()) {
      setBrokerFinderOpen(true);
    }
  }, [code, bCode]);

  const scheduleFocusBroker = useCallback(() => {
    const attempt = (n = 0) => {
      if (scrollAndFocusInput(brokerSearchRef.current)) return;
      if (n < 16) window.requestAnimationFrame(() => attempt(n + 1));
    };
    window.requestAnimationFrame(() => attempt(0));
  }, []);

  const focusBrokerSearch = scheduleFocusBroker;

  useEffect(() => {
    if (!pendingBrokerFocusRef.current) return;
    if (!code || String(bCode ?? '').trim() || !brokerFinderOpen) return;
    pendingBrokerFocusRef.current = false;
    scheduleFocusBroker();
  }, [code, bCode, brokerFinderOpen, scheduleFocusBroker]);

  const applyBrokerPick = useCallback((partyCode) => {
    const pc = String(partyCode ?? '').trim();
    if (!pc) return;
    brokerPickLockRef.current = true;
    setBCode(pc);
    setBrokerSearch('');
    setBrokerFinderOpen(false);
    setBrokerHi(0);
    brokerSearchRef.current?.blur();
    window.setTimeout(() => {
      brokerPickLockRef.current = false;
    }, 450);
  }, []);

  const safeBilledHi = Math.min(billedHi, Math.max(0, filteredBilledParties.length - 1));
  const safeShippedHi = Math.min(shippedHi, Math.max(0, filteredShippedParties.length - 1));
  const safeBrokerHi = Math.min(brokerHi, Math.max(0, filteredBrokersList.length - 1));

  const pickListRangeLabel = useMemo(() => {
    if (pickListDateYmd && /^\d{4}-\d{2}-\d{2}$/.test(pickListDateYmd)) {
      return toDisplayDate(pickListDateYmd);
    }
    return `${toDisplayDate(compS)} – ${toDisplayDate(compE)}`;
  }, [pickListDateYmd, compS, compE]);

  const fyMinYmd = useMemo(() => {
    const raw = ctx?.COMP_S_DT ?? formData.comp_s_dt ?? formData.COMP_S_DT;
    const y = toInputDateString(raw);
    return y || compS || '';
  }, [ctx, formData, compS]);

  const fyMaxYmd = useMemo(() => {
    const raw = ctx?.COMP_E_DT ?? formData.comp_e_dt ?? formData.COMP_E_DT;
    const y = toInputDateString(raw);
    return y || compE || '';
  }, [ctx, formData, compE]);

  /** COMPDET GOD_CODE — default SALE.PLANT_CODE on new lines (same code in PLANT master). */
  const defaultPlantCode = useMemo(() => String(ctx?.G_PLANT_CODE ?? '').trim(), [ctx]);

  const permSummary = useMemo(() => {
    const p = perm;
    if (!p) return 'Sale bill: loading rights…';
    const any = !!(p.canOpen || p.canAdd || p.canEdit || p.canDelete);
    if (!any) return 'Sale bill: no access (F1).';
    const ok = [];
    if (p.canOpen) ok.push('Access');
    if (p.canAdd) ok.push('Add');
    if (p.canEdit) ok.push('Edit');
    if (p.canDelete) ok.push('Delete');
    if (ok.length === 0) return 'Sale bill: no access (F1).';
    return `Your rights: ${ok.join(', ')}.`;
  }, [perm]);

  const params = useMemo(
    () => ({ comp_code: compCode, comp_uid: compUid, user_name: userName || '' }),
    [compCode, compUid, userName]
  );

  const loadBase = useCallback(async () => {
    setLoading(true);
    setMastersLoading(true);
    setErr('');
    try {
      const [pRes, cRes, mpRes] = await Promise.all([
        axios.get(`${apiBase}/api/sale-bill-user-permissions`, { params, ...reqOpts }),
        axios.get(`${apiBase}/api/sale-bill-form-context`, {
          params: {
            comp_code: compCode,
            comp_uid: compUid,
            ...(compYear ? { comp_year: compYear } : {}),
          },
          ...reqOpts,
        }),
        axios.get(`${apiBase}/api/master-party-user-permissions`, {
          params: { comp_uid: compUid, user_name: userName || '' },
          ...reqOpts,
        }),
      ]);
      setPerm(pRes.data);
      setMasterPartyPerm(mpRes.data);
      setCtx(cRes.data);
      const roffC = String(cRes.data?.G_ROFF_CODE ?? cRes.data?.g_roff_code ?? '').trim();
      if (roffC) {
        setAddCode((prev) => (String(prev ?? '').trim() === '' ? roffC : prev));
      }
      const gGst = String(cRes.data?.G_GST_NO ?? '').trim();
      setCompGst(gGst);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Load failed');
    } finally {
      setLoading(false);
    }

    try {
      const [ptRes, brRes, luRes] = await Promise.all([
        axios.get(`${apiBase}/api/sale-bill-master-by-schedule`, {
          params: { comp_code: compCode, comp_uid: compUid, schedule: 8.1 },
          ...reqOpts,
        }),
        axios.get(`${apiBase}/api/sale-bill-master-by-schedule`, {
          params: { comp_code: compCode, comp_uid: compUid, schedule: 11.2 },
          ...reqOpts,
        }),
        axios.get(`${apiBase}/api/sale-bill-lookups`, { params: { comp_code: compCode, comp_uid: compUid }, ...reqOpts }),
      ]);
      setParties(ptRes.data || []);
      setBrokers(brRes.data || []);
      setLookups(luRes.data || { markas: [], plants: [], items: [] });
    } catch (e) {
      setErr((prev) => prev || e?.response?.data?.error || e.message || 'Could not load party/broker/item lists');
    } finally {
      setMastersLoading(false);
    }
  }, [apiBase, compCode, compUid, compYear, params, userName]);

  useEffect(() => {
    if (!ctx) return;
    setBillDateYmd((prev) => clampYmdToFinYear(prev, fyMinYmd, fyMaxYmd) || defaultDocDateInFinYear(fyMinYmd, fyMaxYmd));
  }, [ctx, fyMinYmd, fyMaxYmd]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const refreshNextBill = useCallback(async () => {
    if (!compCode || !compUid) return null;
    const gen = ++billSlotFetchGenRef.current;
    try {
      setErr('');
      const { data } = await axios.get(`${apiBase}/api/sale-bill-next-bill-no`, {
        params: { comp_code: compCode, comp_uid: compUid, type: typeNum, b_type: bType },
        ...reqOpts,
      });
      if (gen !== billSlotFetchGenRef.current) return null;
      const nb = data?.next_bill_no ?? 1;
      setBillNo(String(nb));
      const inv = await axios.get(`${apiBase}/api/sale-bill-inv-no-preview`, {
        params: { comp_code: compCode, comp_uid: compUid, type: typeNum, b_type: bType, bill_no: nb },
        ...reqOpts,
      });
      if (gen !== billSlotFetchGenRef.current) return null;
      setSaleInvNo(String(inv.data?.sale_inv_no ?? ''));
      return Number(nb) || 1;
    } catch (e) {
      if (gen === billSlotFetchGenRef.current) {
        setErr(e?.response?.data?.error || e.message || 'Next bill failed');
      }
      return null;
    }
  }, [apiBase, bType, compCode, compUid, typeNum]);

  useEffect(() => {
    if (mode === 'new') refreshNextBill();
  }, [mode, refreshNextBill]);

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(''), 5500);
    const onKey = (e) => {
      if (e.key === 'Escape') setMsg('');
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
  }, [msg]);

  useEffect(() => {
    const d = defaultPlantCode;
    if (!d || mode !== 'new') return;
    setLines((prev) =>
      prev.map((L) => (String(L.plant_code || '').trim() === '' ? { ...L, plant_code: d } : L))
    );
  }, [defaultPlantCode, mode]);

  const loadBillPick = useCallback(
    async (override) => {
      if (!compCode || !compUid || !compS || !compE) return;
      const dateYmd = override && 'dateYmd' in override ? override.dateYmd : pickListDateYmd;
      const billNoRaw = override && 'billNo' in override ? override.billNo : pickListBillNo;
      try {
        const sDt = dateYmd ? toOracleDate(dateYmd) : toOracleDate(compS);
        const eDt = dateYmd ? toOracleDate(dateYmd) : toOracleDate(compE);
        const params = {
          comp_code: compCode,
          comp_uid: compUid,
          ptype: String(typeNum),
          s_date: sDt,
          e_date: eDt,
          b_type: bType,
        };
        const rawBn = String(billNoRaw || '').trim();
        if (rawBn !== '') {
          const stripped = rawBn.replace(/^[^0-9]+/, '');
          const num = Number(stripped !== '' ? stripped : rawBn);
          if (Number.isFinite(num)) params.sb_no = String(num);
        }
        const { data } = await axios.get(`${apiBase}/api/sale-bill-printing-list`, {
          params,
          ...reqOpts,
        });
        setBillPick(Array.isArray(data) ? data : []);
      } catch (e) {
        setBillPick([]);
      }
    },
    [apiBase, bType, compCode, compE, compS, compUid, pickListBillNo, pickListDateYmd, typeNum]
  );

  useEffect(() => {
    if (mode === 'edit' || mode === 'delete') loadBillPick();
  }, [loadBillPick, mode]);

  const applyBilledPartyPick = useCallback(
    (partyCode) => {
      const v = String(partyCode ?? '').trim();
      setCode(v);
      const row = parties.find((p) => String(p.CODE ?? p.code) === String(v));
      const due = Number(row?.DUE ?? row?.due ?? 0) || 0;
      const defD = Number(ctx?.G_DEF_DAYS ?? 0) || 0;
      setDays(due === 0 ? defD : due);
      setDelvCode(v);
      const gst = String(row?.GST_NO ?? row?.gst_no ?? '').trim();
      setPartyGst(gst);
      setTdsOnAmt(0);
      setBilledSearch('');
      setBilledFinderOpen(false);
      setShippedFinderOpen(false);
      setBrokerHi(0);
      if (saleReturn && modeRef.current === 'new') {
        setReturnPromptErr('');
        setReturnPromptOpen(true);
        void loadReturnSourceBills(v);
        return;
      }
      if (!String(bCode ?? '').trim()) {
        setBrokerSearch('');
        setBrokerFinderOpen(true);
        pendingBrokerFocusRef.current = true;
        scheduleFocusBroker();
      }
    },
    [parties, ctx, bCode, scheduleFocusBroker, saleReturn]
  );

  const loadReturnSourceBills = useCallback(
    async (partyCode) => {
      if (!saleReturn || !compCode || !compUid || !partyCode) return;
      setReturnSourceLoading(true);
      setReturnPromptErr('');
      try {
        const { data } = await axios.get(`${apiBase}/api/sale-return-source-bills`, {
          params: { comp_code: compCode, comp_uid: compUid, code: partyCode },
          ...reqOpts,
        });
        setReturnSourceRows(Array.isArray(data) ? data : []);
      } catch (e) {
        setReturnSourceRows([]);
        setReturnPromptErr(e?.response?.data?.error || e.message || 'Could not load sale bills for this party.');
      } finally {
        setReturnSourceLoading(false);
      }
    },
    [apiBase, compCode, compUid, saleReturn]
  );

  const returnBillChoices = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const r of returnSourceRows) {
      const bn = String(r.BILL_NO ?? r.bill_no ?? '').trim();
      const ymd = toInputDateString(r.BILL_DATE ?? r.bill_date);
      const bt = String(r.B_TYPE ?? r.b_type ?? 'N').trim().slice(0, 1) || 'N';
      const key = `${bn}|${ymd}|${bt}`;
      if (!bn || seen.has(key)) continue;
      seen.add(key);
      out.push({ bill_no: bn, bill_date: ymd, b_type: bt, type: r.TYPE ?? r.type });
    }
    return out;
  }, [returnSourceRows]);

  const tryOpenNewParty = useCallback(
    (target, schedule, lockSchedule = true) => {
      const p = masterPartyPerm;
      if (!p?.canOpen) {
        alert('Access Denied');
        return;
      }
      if (!p?.canAdd) {
        alert('You Can Not Add');
        return;
      }
      setMasterPartyModal({ target, schedule, lockSchedule });
    },
    [masterPartyPerm]
  );

  const tryOpenEditAccount = useCallback(
    async (target, accountCode) => {
      const pc = String(accountCode ?? '').trim();
      if (!pc) return;
      const p = masterPartyPerm;
      if (!p?.canOpen) {
        alert('Access Denied');
        return;
      }
      if (!p?.canEdit) {
        alert('You Can Not Edit');
        return;
      }
      try {
        const editRow = await fetchMasterAccountRow(apiBase, { compCode, compUid, code: pc });
        setMasterPartyModal({ target, editRow, lockSchedule: false });
      } catch (e) {
        alert(e?.response?.data?.error || e.message || 'Could not open account');
      }
    },
    [apiBase, compCode, compUid, masterPartyPerm]
  );

  const handleMasterPartyCreated = useCallback(
    (row) => {
      const target = masterPartyModal?.target;
      setMasterPartyModal(null);
      const entry = {
        CODE: row.CODE ?? row.code,
        NAME: row.NAME ?? row.name,
        CITY: row.CITY ?? row.city,
        GST_NO: row.GST_NO ?? row.gst_no,
        PAN: row.PAN ?? row.pan,
        SELF_BROK: row.SELF_BROK ?? 'N',
      };
      const pc = String(entry.CODE ?? '').trim();
      if (target === 'broker') {
        setBrokers((prev) => upsertMasterParty(prev, entry));
        setBCode(pc);
        setBrokerFinderOpen(false);
        setBrokerSearch('');
        return;
      }
      if (target === 'billed') {
        setParties((prev) => upsertMasterParty(prev, entry));
        setCode(pc);
        const defD = Number(ctx?.G_DEF_DAYS ?? 0) || 0;
        setDays(defD);
        setDelvCode(pc);
        setPartyGst(String(entry.GST_NO ?? '').trim());
        setTdsOnAmt(0);
        setBilledSearch('');
        setBilledFinderOpen(false);
        setShippedFinderOpen(false);
        setBrokerHi(0);
        if (saleReturn && modeRef.current === 'new') {
          setReturnPromptErr('');
          setReturnPromptOpen(true);
          void loadReturnSourceBills(pc);
        } else if (!String(bCode ?? '').trim()) {
          setBrokerSearch('');
          setBrokerFinderOpen(true);
          pendingBrokerFocusRef.current = true;
          scheduleFocusBroker();
        }
      } else if (target === 'shipped') {
        setParties((prev) => upsertMasterParty(prev, entry));
        setDelvCode(pc === String(code) ? '' : pc);
        setShippedFinderOpen(false);
        setShippedSearch('');
      }
    },
    [masterPartyModal, code, ctx, bCode, scheduleFocusBroker, saleReturn, loadReturnSourceBills]
  );

  const handleMasterPartyUpdated = useCallback(
    (row) => {
      const target = masterPartyModal?.target;
      setMasterPartyModal(null);
      const entry = {
        CODE: row.CODE ?? row.code,
        NAME: row.NAME ?? row.name,
        CITY: row.CITY ?? row.city,
        GST_NO: row.GST_NO ?? row.gst_no,
        PAN: row.PAN ?? row.pan,
        SELF_BROK: row.SELF_BROK ?? row.self_brok ?? 'N',
        L_C: row.L_C ?? row.l_c,
      };
      if (target === 'broker') {
        setBrokers((prev) => upsertMasterParty(prev, entry));
        return;
      }
      setParties((prev) => upsertMasterParty(prev, entry));
      if (target === 'billed' || String(entry.CODE ?? '') === String(code)) {
        setPartyGst(String(entry.GST_NO ?? '').trim());
      }
    },
    [masterPartyModal, code]
  );

  const applyItemToLine = (idx, itemCode) => {
    const it = lookups.items.find(
      (x) => String(x.ITEM_CODE ?? x.item_code ?? '').trim() === String(itemCode).trim()
    );
    setLines((prev) => {
      const next = [...prev];
      const row = { ...next[idx] };
      row.item_code = String(itemCode).trim();
      row.item_name = String(it?.ITEM_NAME ?? it?.item_name ?? '');
      row.s_code = it?.S_CODE != null ? String(it.S_CODE) : row.s_code;
      const tp = Number(it?.TAX_PER ?? it?.tax_per ?? 0) || 0;
      const pg = String(partyGst || '').slice(0, 2);
      const cg = String(compGst || '').slice(0, 2);
      if (tp !== 0 && pg && cg && pg === cg) {
        row.cgst_per = tp / 2;
        row.sgst_per = tp / 2;
        row.igst_per = 0;
      } else if (tp !== 0) {
        row.cgst_per = 0;
        row.sgst_per = 0;
        row.igst_per = tp;
      } else {
        row.cgst_per = 0;
        row.sgst_per = 0;
        row.igst_per = 0;
      }
      row.cgst_per = clampTaxPer(row.cgst_per);
      row.sgst_per = clampTaxPer(row.sgst_per);
      row.igst_per = clampTaxPer(row.igst_per);
      row.bk_rate = roundBkRate4(Number(it?.BK_RATE ?? it?.bk_rate ?? 0) || 0);
      row.unit_wgt = Number(it?.UNIT_WGT ?? it?.unit_wgt ?? 0) || 0;
      const autoW = computeLineWeight(row.qnty, row.status, row.unit_wgt, ctx?.G_AMT_CAL, row.weight);
      if (autoW != null) row.weight = autoW;
      const L = { ...row };
      const q = Number(L.qnty) || 0;
      const r = roundRate2(L.rate);
      const w = Number(L.weight) || 0;
      const cal = parseCal(L.cal);
      const gkAmt = String(ctx?.G_AMT_CAL ?? '').trim().toUpperCase();
      const amt =
        cal === 2
          ? Math.round(q * r * 100) / 100
          : gkAmt === 'K'
            ? Math.round((w * r) / 100 * 100) / 100
            : Math.round(w * r * 100) / 100;
      L.amount = Number.isFinite(amt) ? amt : 0;
      const disPer = Number(L.dis_per) || 0;
      L.dis_amt = Math.round(L.amount * (disPer / 100) * 100) / 100;
      const taxBase = Math.max(0, L.amount - L.dis_amt);
      L.taxable = taxBase;
      L.cgst_amt = Math.round(taxBase * (Number(L.cgst_per) || 0) * 0.01 * 100) / 100;
      L.sgst_amt = Math.round(taxBase * (Number(L.sgst_per) || 0) * 0.01 * 100) / 100;
      L.igst_amt = Math.round(taxBase * (Number(L.igst_per) || 0) * 0.01 * 100) / 100;
      const bkw = String(L.bk_bw || 'A').toUpperCase();
      const br = roundBkRate4(L.bk_rate);
      if (bkw === 'B') L.bk_amt = Math.round(q * br * 100) / 100;
      else if (bkw === 'W') L.bk_amt = Math.round(w * br * 100) / 100;
      else L.bk_amt = Math.round(L.amount * (br / 100) * 100) / 100;
      L.weight_manual = false;
      next[idx] = L;
      return next;
    });
  };

  const showSaleBillNotice = useCallback((text) => {
    setErr('');
    setMsg(text);
  }, []);

  const recalcLine = (idx, patch) => {
    setLines((prev) => {
      const next = [...prev];
      const L = { ...next[idx], ...patch };
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'weight_manual')) {
        L.weight_manual = !!patch.weight_manual;
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'weight')) {
        L.weight = clampSaleWeight(patch.weight);
        if (!Object.prototype.hasOwnProperty.call(patch, 'weight_manual')) {
          L.weight_manual = Number(patch.weight) > 0;
        }
      }
      if (patch && Object.prototype.hasOwnProperty.call(patch, 'qnty')) {
        const refQ = Number(L._so_ref_qty) || 0;
        const refW = Number(L._so_ref_wgt) || 0;
        const newQ = Number(patch.qnty) || 0;
        if (String(L.so_no ?? '').trim() && refQ > 0 && refW > 0) {
          L.weight = clampSaleWeight((refW / refQ) * newQ);
          L.weight_manual = false;
        } else if (!Object.prototype.hasOwnProperty.call(patch, 'weight')) {
          L.weight_manual = false;
        }
      } else if (
        patch &&
        (Object.prototype.hasOwnProperty.call(patch, 'status') ||
          Object.prototype.hasOwnProperty.call(patch, 'item_code')) &&
        !Object.prototype.hasOwnProperty.call(patch, 'weight')
      ) {
        L.weight_manual = false;
      }
      L.cgst_per = clampTaxPer(L.cgst_per);
      L.sgst_per = clampTaxPer(L.sgst_per);
      L.igst_per = clampTaxPer(L.igst_per);
      L.bk_rate = roundBkRate4(L.bk_rate);
      const skipAutoWeight = L.weight_manual === true;
      if (!skipAutoWeight) {
        const uw = Number(L.unit_wgt) || 0;
        const aw = computeLineWeight(L.qnty, L.status, uw, ctx?.G_AMT_CAL, L.weight);
        if (aw != null) L.weight = aw;
      }
      const q = Number(L.qnty) || 0;
      const r = roundRate2(L.rate);
      const w = Number(L.weight) || 0;
      const cal = parseCal(L.cal);
      const gkAmt = String(ctx?.G_AMT_CAL ?? '').trim().toUpperCase();
      const amt =
        cal === 2
          ? Math.round(q * r * 100) / 100
          : gkAmt === 'K'
            ? Math.round((w * r) / 100 * 100) / 100
            : Math.round(w * r * 100) / 100;
      L.amount = Number.isFinite(amt) ? amt : 0;
      const disPer = Number(L.dis_per) || 0;
      L.dis_amt = Math.round(L.amount * (disPer / 100) * 100) / 100;
      const taxBase = Math.max(0, L.amount - L.dis_amt);
      L.taxable = taxBase;
      L.cgst_amt = Math.round(taxBase * (Number(L.cgst_per) || 0) * 0.01 * 100) / 100;
      L.sgst_amt = Math.round(taxBase * (Number(L.sgst_per) || 0) * 0.01 * 100) / 100;
      L.igst_amt = Math.round(taxBase * (Number(L.igst_per) || 0) * 0.01 * 100) / 100;
      const bkw = String(L.bk_bw || 'A').toUpperCase();
      const br = roundBkRate4(L.bk_rate);
      if (bkw === 'B') L.bk_amt = Math.round(q * br * 100) / 100;
      else if (bkw === 'W') L.bk_amt = Math.round(w * br * 100) / 100;
      else L.bk_amt = Math.round(L.amount * (br / 100) * 100) / 100;
      next[idx] = L;
      return next;
    });
  };

  const canEditLines = useMemo(() => {
    const c = perm || {};
    const accessOnlyBrowse = !!c.canOpen && !c.canAdd && !c.canEdit && !c.canDelete;
    return (
      !accessOnlyBrowse &&
      ((mode === 'new' && !!c.canAdd) ||
        (mode === 'edit' && !!c.canEdit) ||
        (mode === 'delete' && !!c.canDelete))
    );
  }, [mode, perm]);

  const challanPickColumns = useMemo(
    () => [
      { key: 'ch', label: 'Ch no', render: (r) => displayLineInt6(r.CH_NO) },
      { key: 'tp', label: 'Tp', render: (r) => String(r.CH_TYPE ?? '').trim() },
      { key: 'dt', label: 'Ch date', render: (r) => formatPickDate(r.CH_DATE) },
      { key: 'it', label: 'Item', render: (r) => String(r.ITEM_CODE ?? '').trim() },
      { key: 'mk', label: 'Marka', render: (r) => String(r.MARKA ?? '').trim() },
      { key: 'st', label: 'BKH', render: (r) => String(r.STATUS ?? '').trim() },
      { key: 'rt', label: 'Rate', render: (r) => Number(r.RATE ?? 0).toFixed(2) },
      { key: 'dq', label: 'Disp', render: (r) => Number(r.D_QNTY ?? 0) },
      { key: 'bq', label: 'Billd', render: (r) => Number(r.B_QNTY ?? 0) },
      { key: 'bal', label: 'Bal', render: (r) => Number(r.BAL_QNTY ?? 0) },
      { key: 'pl', label: 'Plant', render: (r) => String(r.PLANT_CODE ?? '').trim() },
    ],
    []
  );

  const soPickColumns = useMemo(
    () => [
      { key: 'so', label: 'SO no', render: (r) => displayLineInt6(r.SO_NO) },
      { key: 'dt', label: 'SO date', render: (r) => formatPickDate(r.SO_DATE) },
      { key: 'it', label: 'Item', render: (r) => String(r.ITEM_CODE ?? '').trim() },
      { key: 'st', label: 'BKH', render: (r) => String(r.STATUS ?? '').trim() },
      { key: 'rt', label: 'Rate', render: (r) => Number(r.RATE ?? 0).toFixed(2) },
      { key: 'mk', label: 'Marka', render: (r) => String(r.MARKA ?? '').trim() },
      { key: 'bq', label: 'Bal qty', render: (r) => Number(r.BQTY ?? 0) },
      { key: 'bw', label: 'Bal wgt', render: (r) => Number(r.BWGT ?? 0).toFixed(3) },
      { key: 'rm', label: 'Remarks', render: (r) => String(r.REMARKS ?? '').trim() },
    ],
    []
  );

  const applyChallanPick = useCallback(
    (lineIdx, row) => {
      const bal = Number(row.BAL_QNTY ?? row.BQTY ?? 0) || 0;
      if (bal <= 0) {
        setErr('Challan has no pending balance — switch to Pending view or pick another row.');
        return;
      }
      const ic = String(row.ITEM_CODE ?? '').trim();
      applyItemToLine(lineIdx, ic);
      window.setTimeout(() => {
        recalcLine(lineIdx, {
          ch_no: displayLineInt6(row.CH_NO),
          ch_type: String(row.CH_TYPE ?? '').trim().slice(0, 1),
          marka: String(row.MARKA ?? '').trim(),
          plant_code: String(row.PLANT_CODE ?? '').trim(),
          qnty: Number(row.BAL_QNTY ?? 0) || 0,
          status: String(row.STATUS ?? 'B').trim().slice(0, 1) || 'B',
          rate: roundRate2(Number(row.RATE ?? 0) || 0),
        });
        window.setTimeout(() => focusSaleBillLineQnty(lineIdx), 20);
      }, 0);
      setChallanPick((p) => ({ ...p, open: false }));
    },
    [ctx?.G_AMT_CAL, compGst, lookups.items, partyGst]
  );

  const applySoPick = useCallback(
    (lineIdx, row) => {
      const ic = String(row.ITEM_CODE ?? '').trim();
      const bqty = Number(row.BQTY ?? 0) || 0;
      const bwgt = Number(row.BWGT ?? 0) || 0;
      applyItemToLine(lineIdx, ic);
      window.setTimeout(() => {
        const patch = {
          so_no: displayLineInt6(row.SO_NO),
          marka: String(row.MARKA ?? '').trim(),
          qnty: bqty,
          status: String(row.STATUS ?? 'B').trim().slice(0, 1) || 'B',
          rate: roundRate2(Number(row.RATE ?? 0) || 0),
          weight_manual: false,
          _so_ref_qty: bqty,
          _so_ref_wgt: bwgt,
        };
        if (bwgt > 0) {
          patch.weight = bwgt;
          patch.weight_manual = true;
        }
        recalcLine(lineIdx, patch);
        window.setTimeout(() => focusSaleBillLineQnty(lineIdx), 20);
      }, 0);
      setSoPick((p) => ({ ...p, open: false }));
    },
    [ctx?.G_AMT_CAL, compGst, lookups.items, partyGst]
  );

  const fetchChallanPickRows = useCallback(
    async (lineIdx, cp) => {
      const bc = String(bCode ?? '').trim();
      if (!bc) {
        setErr('Select broker (B code) before pending challan (F1).');
        return;
      }
      setChallanPick((p) => ({ ...p, open: true, lineIdx, cp, loading: true, hi: 0 }));
      try {
        const { data } = await axios.get(`${apiBase}/api/sale-bill-pending-challans`, {
          params: { comp_code: compCode, comp_uid: compUid, b_code: bc, cp: cp || 'P' },
          ...reqOpts,
        });
        setChallanPick((p) => ({ ...p, rows: Array.isArray(data) ? data : [], loading: false, cp: cp || 'P' }));
      } catch (e) {
        setChallanPick((p) => ({ ...p, open: false, loading: false }));
        setErr(e?.response?.data?.error || e.message || 'Pending challan load failed');
      }
    },
    [apiBase, bCode, compCode, compUid]
  );

  const openChallanPick = useCallback(
    async (lineIdx) => {
      if (!canEditLines) return;
      await fetchChallanPickRows(lineIdx, challanPick.cp || 'P');
    },
    [canEditLines, challanPick.cp, fetchChallanPickRows]
  );

  const openSoPick = useCallback(
    async (lineIdx) => {
      if (!canEditLines) return;
      const brokerMode = String(ctx?.G_SO_CODE_BROKER ?? '').trim().toUpperCase();
      if (brokerMode === 'B' && !String(bCode ?? '').trim()) {
        setErr('Select broker before pending order (F1).');
        return;
      }
      if (brokerMode === 'C' && !String(code ?? '').trim()) {
        setErr('Select billed-to party before pending order (F1).');
        return;
      }
      if (!brokerMode && !String(code ?? '').trim() && !String(bCode ?? '').trim()) {
        setErr('Select party and/or broker before pending order (F1).');
        return;
      }
      setSoPick({ open: true, lineIdx, rows: [], loading: true, hi: 0 });
      try {
        const partyCode = String(code ?? '').trim();
        const { data } = await axios.get(`${apiBase}/api/sale-bill-pending-orders`, {
          params: {
            comp_code: compCode,
            comp_uid: compUid,
            code: partyCode || undefined,
            b_code: String(bCode ?? '').trim() || undefined,
          },
          ...reqOpts,
        });
        const rows = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : [];
        const brokerModeApi = String(data?.so_code_broker ?? brokerMode).trim().toUpperCase();
        setSoPick((p) => ({ ...p, rows, loading: false, brokerMode: brokerModeApi }));
        if (rows.length === 0 && brokerModeApi === 'C' && !partyCode) {
          setErr('Select billed-to party — pending SO uses customer code (SO_CODE_BROKER = C).');
        }
      } catch (e) {
        setSoPick((p) => ({ ...p, open: false, loading: false }));
        setErr(e?.response?.data?.error || e.message || 'Pending order load failed');
      }
    },
    [apiBase, bCode, canEditLines, code, compCode, compUid, ctx?.G_SO_CODE_BROKER]
  );

  const totals = useMemo(() => {
    let amount = 0;
    let dis = 0;
    let cg = 0;
    let sg = 0;
    let ig = 0;
    lines.forEach((L) => {
      amount += Number(L.amount) || 0;
      dis += Number(L.dis_amt) || 0;
      cg += Number(L.cgst_amt) || 0;
      sg += Number(L.sgst_amt) || 0;
      ig += Number(L.igst_amt) || 0;
    });
    const net =
      amount +
      cg +
      sg +
      ig +
      clampSaleCharge(Number(labour) || 0) +
      clampSaleCharge(Number(freight) || 0) +
      clampSaleCharge(Number(ins) || 0) +
      clampSaleCharge(Number(othExp) || 0) -
      dis;
    return { amount, dis, cg, sg, ig, net };
  }, [lines, labour, freight, ins, othExp]);

  /** Net of lines + labour/freight/ins − discount, **excluding** oth/roff (used to compute round-off). */
  const netBeforeOth = useMemo(() => {
    let amount = 0;
    let dis = 0;
    let cg = 0;
    let sg = 0;
    let ig = 0;
    lines.forEach((L) => {
      amount += Number(L.amount) || 0;
      dis += Number(L.dis_amt) || 0;
      cg += Number(L.cgst_amt) || 0;
      sg += Number(L.sgst_amt) || 0;
      ig += Number(L.igst_amt) || 0;
    });
    return (
      amount +
      cg +
      sg +
      ig +
      clampSaleCharge(Number(labour) || 0) +
      clampSaleCharge(Number(freight) || 0) +
      clampSaleCharge(Number(ins) || 0) -
      dis
    );
  }, [lines, labour, freight, ins]);

  useEffect(() => {
    const base = Number(tdsOnAmt) || 0;
    const p = Number(tdsPer) || 0;
    const raw = Math.round(base * (p / 100) * 100) / 100;
    const frac = Math.abs(raw - Math.floor(raw));
    const adj = frac > 0.5 ? Math.ceil(raw) : Math.floor(raw);
    setTdsAmt(Number.isFinite(adj) ? adj : 0);
  }, [tdsOnAmt, tdsPer]);

  const billAmtRounded = useMemo(() => {
    let b = totals.net;
    if (String(ctx?.G_ROUNDOFF ?? '').trim().toUpperCase() === 'Y') {
      b = Math.round(b);
    }
    return b;
  }, [ctx, totals.net]);

  const othAutoFromRoundoff = String(ctx?.G_ROUNDOFF ?? '').trim().toUpperCase() === 'Y';

  useEffect(() => {
    if (!othAutoFromRoundoff) return;
    const roff = clampSaleOthSigned(Math.round(netBeforeOth) - netBeforeOth);
    setOthExp(roff);
    setOthExpText(null);
  }, [othAutoFromRoundoff, netBeforeOth]);

  /** Clear line/header fields (not bill no) — shared by Next bill / Prev bill / Edit→New. */
  const resetEmptySaleBillForm = useCallback(() => {
    setPostedNewBill(false);
    setCode('');
    setDelvCode('');
    setBCode('');
    setBilledSearch('');
    setShippedSearch('');
    setBrokerSearch('');
    setBilledFinderOpen(true);
    setShippedFinderOpen(false);
    setBrokerFinderOpen(false);
    setPartyGst('');
    setDays(0);
    setLabour(0);
    setFreight(0);
    setIns(0);
    setOthExp(0);
    setAddCode('');
    const roffC = String(ctx?.G_ROFF_CODE ?? ctx?.g_roff_code ?? '').trim();
    if (roffC) setAddCode(roffC);
    setLabourText(null);
    setFreightText(null);
    setInsText(null);
    setOthExpText(null);
    setLineWeightEdit(null);
    setTdsOnAmt(0);
    setTdsPer(0);
    setTdsAmt(0);
    setTruckNo('');
    setTpt('');
    setGrNo('');
    setLines([emptyLine(String(ctx?.G_PLANT_CODE ?? '').trim())]);
    setErr('');
    setMsg('');
    setPickListDateYmd('');
    setPickListBillNo('');
    setBillDateYmd(toInputDateString(new Date()));
    setRbNo('');
    setRbDateYmd('');
    setRbType('N');
    setReturnPromptOpen(false);
    setReturnSourceRows([]);
    setReturnPromptErr('');
  }, [ctx?.G_PLANT_CODE, ctx?.G_ROFF_CODE, ctx?.g_roff_code]);

  const applySaleBillRowsFromApi = useCallback(
    (rows) => {
      if (!Array.isArray(rows) || rows.length === 0) return;
      const first = rows[0];
      const c0 = String(first.CODE ?? first.code ?? '');
      setCode(c0);
      const pr = parties.find((p) => String(p.CODE ?? p.code) === c0);
      setPartyGst(String(pr?.GST_NO ?? pr?.gst_no ?? '').trim());
      const rawDelv = first.DELV_CODE ?? first.delv_code;
      if (rawDelv == null || String(rawDelv).trim() === '') {
        setDelvCode('');
      } else {
        const ds = String(rawDelv);
        setDelvCode(ds === c0 ? '' : ds);
      }
      setBCode(first.B_CODE != null ? String(first.B_CODE) : '');
      setBilledSearch('');
      setShippedSearch('');
      setBrokerSearch('');
      setBilledFinderOpen(false);
      setShippedFinderOpen(false);
      const bk = first.B_CODE != null ? String(first.B_CODE).trim() : '';
      setBrokerFinderOpen(!bk);
      if (!bk) {
        pendingBrokerFocusRef.current = true;
        scheduleFocusBroker();
      }
      setLabourText(null);
      setFreightText(null);
      setInsText(null);
      setOthExpText(null);
      setLineWeightEdit(null);
      setDays(Number(first.DAYS ?? first.days ?? 0) || 0);
      setLabour(clampSaleCharge(Number(first.LABOUR ?? first.labour ?? 0) || 0));
      setFreight(clampSaleCharge(Number(first.FREIGHT ?? first.freight ?? 0) || 0));
      setIns(clampSaleCharge(Number(first.INS ?? first.ins ?? 0) || 0));
      setOthExp(clampSaleOthSigned(Number(first.OTH_EXP ?? first.oth_exp ?? 0) || 0));
      setAddCode(first.ADD_CODE != null ? String(first.ADD_CODE) : '');
      setTdsOnAmt(Number(first.TDS_ON_AMT ?? first.tds_on_amt ?? 0) || 0);
      setTdsPer(Number(first.TDS_PER ?? first.tds_per ?? 0) || 0);
      setTdsAmt(Number(first.TDS_AMT ?? first.tds_amt ?? 0) || 0);
      setTruckNo(String(first.TRUCK_NO ?? first.truck_no ?? ''));
      setTpt(String(first.TPT ?? first.tpt ?? ''));
      setGrNo(String(first.GR_NO ?? first.gr_no ?? ''));
      setSaleInvNo(String(first.SALE_INV_NO ?? first.sale_inv_no ?? ''));
      if (saleReturn) {
        const savedRbNo = first.RB_NO ?? first.rb_no;
        if (savedRbNo != null && String(savedRbNo).trim() !== '' && Number(savedRbNo) !== 0) {
          setRbNo(String(savedRbNo).trim());
        }
        const savedRbDate = toInputDateString(first.RB_DATE ?? first.rb_date);
        if (savedRbDate) setRbDateYmd(savedRbDate);
        const savedRbType = String(first.RB_TYPE ?? first.rb_type ?? '').trim();
        if (savedRbType) setRbType(savedRbType.slice(0, 1).toUpperCase());
      }
      setLines(
        rows.map((r, i) => {
          const ic = String(r.ITEM_CODE ?? r.item_code ?? '').trim();
          const it = lookups.items.find((x) => String(x.ITEM_CODE ?? x.item_code ?? '').trim() === ic);
          const uw = Number(it?.UNIT_WGT ?? it?.unit_wgt ?? 0) || 0;
          return {
            trn_no: Number(r.TRN_NO ?? r.trn_no ?? i + 1) || i + 1,
            ch_no: displayLineInt6(r.CH_NO ?? r.ch_no),
            ch_type: String(r.CH_TYPE ?? r.ch_type ?? '').trim().slice(0, 1),
            so_no: displayLineInt6(r.SO_NO ?? r.so_no),
            item_code: ic,
            item_name: '',
            s_code: r.S_CODE != null ? String(r.S_CODE) : '',
            marka: String(r.MARKA ?? r.marka ?? '').trim(),
            item_rem: String(r.ITEM_REM ?? r.item_rem ?? '').trim(),
            plant_code: String(r.PLANT_CODE ?? r.plant_code ?? '').trim(),
            qnty: Number(r.QNTY ?? r.qnty ?? 0) || 0,
            status: String(r.STATUS ?? r.status ?? 'B'),
            item_unit: String(r.ITEM_UNIT ?? r.item_unit ?? '').trim(),
            cal: String(r.CAL ?? r.cal ?? '1').replace(/\D/g, '').slice(0, 1) || '1',
            weight: clampSaleWeight(Number(r.WEIGHT ?? r.weight ?? 0) || 0),
            rate: roundRate2(Number(r.RATE ?? r.rate ?? 0) || 0),
            amount: Number(r.AMOUNT ?? r.amount ?? 0) || 0,
            dis_per: Number(r.DIS_PER ?? r.dis_per ?? 0) || 0,
            dis_amt: Number(r.DIS_AMT ?? r.dis_amt ?? 0) || 0,
            taxable: Number(r.TAXABLE ?? r.taxable ?? 0) || 0,
            cgst_per: Number(r.CGST_PER ?? r.cgst_per ?? 0) || 0,
            sgst_per: Number(r.SGST_PER ?? r.sgst_per ?? 0) || 0,
            igst_per: Number(r.IGST_PER ?? r.igst_per ?? 0) || 0,
            cgst_amt: Number(r.CGST_AMT ?? r.cgst_amt ?? 0) || 0,
            sgst_amt: Number(r.SGST_AMT ?? r.sgst_amt ?? 0) || 0,
            igst_amt: Number(r.IGST_AMT ?? r.igst_amt ?? 0) || 0,
            bk_rate: roundBkRate4(Number(r.BK_RATE ?? r.bk_rate ?? 0) || 0),
            bk_bw: String(r.BK_BW ?? r.bk_bw ?? 'A'),
            bk_amt: Number(r.BK_AMT ?? r.bk_amt ?? 0) || 0,
            unit_wgt: uw,
            weight_manual: false,
          };
        })
      );
    },
    [scheduleFocusBroker, lookups.items, parties, saleReturn]
  );

  const confirmReturnSourceBill = useCallback(async () => {
    const partyCode = String(code ?? '').trim();
    const bn = String(rbNo ?? '').trim();
    const bt = String(rbType ?? '').trim().slice(0, 1).toUpperCase();
    if (!partyCode) {
      setReturnPromptErr('Select billed-to party.');
      return;
    }
    if (!bn) {
      setReturnPromptErr('Enter the original bill no.');
      return;
    }
    if (!rbDateYmd) {
      setReturnPromptErr('Enter the original bill date.');
      return;
    }
    if (!bt) {
      setReturnPromptErr('Invalid B.Type for Return Bill NO.');
      return;
    }
    setReturnSourceLoading(true);
    setReturnPromptErr('');
    try {
      const { data } = await axios.get(`${apiBase}/api/sale-return-source-bills`, {
        params: {
          comp_code: compCode,
          comp_uid: compUid,
          code: partyCode,
          bill_no: bn,
          bill_date: toOracleDate(rbDateYmd),
          b_type: bt,
        },
        ...reqOpts,
      });
      const rows = Array.isArray(data) ? data : [];
      if (!rows.length) {
        setReturnPromptErr('Original sale bill not found for this party, bill date, bill no, and B.Type.');
        return;
      }
      setRbNo(bn);
      setRbType(bt);
      applySaleBillRowsFromApi(rows);
      setReturnPromptOpen(false);
    } catch (e) {
      setReturnPromptErr(e?.response?.data?.error || e.message || 'Could not load the original sale bill.');
    } finally {
      setReturnSourceLoading(false);
    }
  }, [apiBase, applySaleBillRowsFromApi, code, compCode, compUid, rbDateYmd, rbNo, rbType]);

  const tryLoadSaleBillByBillNoRelaxed = useCallback(
    async (bn) => {
      if (!compCode || !compUid || bn == null) return;
      const n = Number(bn);
      if (!Number.isFinite(n) || n < 1) return;
      try {
        setErr('');
        const { data } = await axios.get(`${apiBase}/api/sale-bill-raw`, {
          params: {
            comp_code: compCode,
            comp_uid: compUid,
            type: typeNum,
            bill_no: String(n),
            b_type: bType,
            relax_bill_date: '1',
          },
          ...reqOpts,
        });
        const rows = Array.isArray(data) ? data : [];
        const p = perm || {};
        if (rows.length === 0) {
          setPostedNewBill(false);
          if (modeRef.current === 'edit' || modeRef.current === 'delete') {
            skipClearOnEditToNewEffectRef.current = true;
          }
          setMode('new');
          return;
        }
        const bd = rows[0].BILL_DATE ?? rows[0].bill_date;
        const ymd = toInputDateString(bd);
        if (ymd) setBillDateYmd(ymd);
        setBillNo(String(rows[0].BILL_NO ?? rows[0].bill_no ?? n));
        applySaleBillRowsFromApi(rows);
        setPostedNewBill(false);
        if (p.canEdit) setMode('edit');
        else if (p.canDelete) setMode('delete');
        else if (p.canAdd) {
          setMode('new');
          setPostedNewBill(true);
        } else {
          setMode('new');
        }
      } catch (e) {
        setErr(e?.response?.data?.error || e.message || 'Load bill failed');
      }
    },
    [apiBase, applySaleBillRowsFromApi, bType, compCode, compUid, perm, typeNum]
  );

  const refreshPrevBillSlot = useCallback(async () => {
    if (!compCode || !compUid) return null;
    const gen = ++billSlotFetchGenRef.current;
    try {
      setErr('');
      const { data } = await axios.get(`${apiBase}/api/sale-bill-next-bill-no`, {
        params: { comp_code: compCode, comp_uid: compUid, type: typeNum, b_type: bType },
        ...reqOpts,
      });
      if (gen !== billSlotFetchGenRef.current) return null;
      const nextN = Number(data?.next_bill_no) || 1;
      const cur = Number(String(billNoRef.current ?? '').trim());
      const hasCur = Number.isFinite(cur) && cur > 0;
      /** On empty slot (last+1) or before first paint, use last posted = nextN − 1; else step down from current. */
      const prevN = !hasCur || cur === nextN ? Math.max(1, nextN - 1) : Math.max(1, cur - 1);
      setBillNo(String(prevN));
      const inv = await axios.get(`${apiBase}/api/sale-bill-inv-no-preview`, {
        params: { comp_code: compCode, comp_uid: compUid, type: typeNum, b_type: bType, bill_no: prevN },
        ...reqOpts,
      });
      if (gen !== billSlotFetchGenRef.current) return null;
      setSaleInvNo(String(inv.data?.sale_inv_no ?? ''));
      return prevN;
    } catch (e) {
      if (gen === billSlotFetchGenRef.current) {
        setErr(e?.response?.data?.error || e.message || 'Prev bill failed');
      }
      return null;
    }
  }, [apiBase, bType, compCode, compUid, typeNum]);

  /** Clear fields and next bill no — used after save and when switching Edit/Delete → New. */
  const clearSaleBillFormForNewEntry = useCallback(async () => {
    resetEmptySaleBillForm();
    const nb = await refreshNextBill();
    if (nb != null) await tryLoadSaleBillByBillNoRelaxed(nb);
  }, [refreshNextBill, resetEmptySaleBillForm, tryLoadSaleBillByBillNoRelaxed]);

  /** Clear fields and move to previous bill number slot (for new entry). */
  const clearSaleBillFormForPrevEntry = useCallback(async () => {
    resetEmptySaleBillForm();
    const pn = await refreshPrevBillSlot();
    if (pn != null) await tryLoadSaleBillByBillNoRelaxed(pn);
  }, [refreshPrevBillSlot, resetEmptySaleBillForm, tryLoadSaleBillByBillNoRelaxed]);

  const prevModeRef = useRef(mode);
  useEffect(() => {
    const prev = prevModeRef.current;
    if (mode === 'new' && (prev === 'edit' || prev === 'delete')) {
      if (skipClearOnEditToNewEffectRef.current) {
        skipClearOnEditToNewEffectRef.current = false;
      } else {
        void clearSaleBillFormForNewEntry();
      }
    }
    prevModeRef.current = mode;
  }, [mode, clearSaleBillFormForNewEntry]);

  const openPrintBill = () => {
    const curOracle = billDateOracle;
    let bn = String(billNo || '').trim();
    let bt = String(bType || 'N').trim();
    let tn = typeNum;
    let od = curOracle;
    if ((!bn || !od) && lastPostedBillRef.current) {
      bn = String(lastPostedBillRef.current.billNo || '').trim();
      bt = String(lastPostedBillRef.current.bType || 'N').trim();
      tn = lastPostedBillRef.current.typeNum ?? 1;
      od = lastPostedBillRef.current.oracleDt || '';
    }
    if (!bn || !od) {
      setErr('Set bill date and bill number, save a bill, or use Print after a successful save.');
      return;
    }
    const printType = SALE_LIST_NUMTYPE_TO_PRINT[tn] || 'SL';
    setBillPrintParams({
      type: printType,
      oracleTypeNum: tn,
      billNo: bn,
      bType: bt,
      oracleDt: od,
      compYear,
      label: `${docTitle} — ${tn} / ${bn} / ${od}`,
    });
    setPrintOpen(true);
  };

  const handleSave = async (saveMode) => {
    setMsg('');
    setErr('');
    if (!userName) {
      showSaleBillNotice('User name missing — sign in again.');
      return;
    }
    if (!code) {
      showSaleBillNotice('Select billed-to party.');
      return;
    }
    if (!String(bCode ?? '').trim()) {
      showSaleBillNotice('Broker (B code) is required. Select broker from schedule 11.2.');
      return;
    }
    if (saleReturn && saveMode !== 'delete') {
      if (!String(rbNo ?? '').trim()) {
        showSaleBillNotice('Enter the original bill no.');
        return;
      }
      if (!rbDateYmd) {
        showSaleBillNotice('Enter the original bill date.');
        return;
      }
      if (!String(rbType ?? '').trim()) {
        showSaleBillNotice('Invalid B.Type for Return Bill NO.');
        return;
      }
    }
    if (fyMinYmd && fyMaxYmd && billDateYmd && (billDateYmd < fyMinYmd || billDateYmd > fyMaxYmd)) {
      showSaleBillNotice(
        `Bill date must be between ${toDisplayDate(fyMinYmd)} and ${toDisplayDate(fyMaxYmd)} (financial year).`
      );
      return;
    }
    try {
      const header = {
        code: Number(code),
        delv_code: delvCode ? Number(delvCode) : Number(code),
        b_code: bCode !== '' && bCode != null ? Number(bCode) : undefined,
        days,
        labour: clampSaleCharge(Number(labour) || 0),
        freight: clampSaleCharge(Number(freight) || 0),
        ins: clampSaleCharge(Number(ins) || 0),
        oth_exp: clampSaleOthSigned(Number(othExp) || 0),
        add_code: addCode ? Number(addCode) : undefined,
        bill_amt: billAmtRounded,
        tds_on_amt: tdsOnAmt,
        tds_per: tdsPer,
        tds_amt: tdsAmt,
        truck_no: truckNo,
        tpt,
        gr_no: grNo,
      };
      const payload = {
        comp_code: compCode,
        comp_uid: compUid,
        comp_year: compYear || undefined,
        user_name: userName,
        mode: saveMode,
        type: typeNum,
        vr_type: vrType,
        b_type: bType,
        bill_date: billDateOracle,
        bill_no: String(billNo ?? '').trim() || undefined,
        ...(saleReturn
          ? {
              rb_no: String(rbNo ?? '').trim(),
              rb_date: toOracleDate(rbDateYmd),
              rb_type: String(rbType ?? 'N').trim().slice(0, 1).toUpperCase() || 'N',
            }
          : {}),
        header,
        lines: lines.map((L, i) => ({
          trn_no: i + 1,
          ch_no: parseLineInt6Input(L.ch_no) || undefined,
          ch_type: String(L.ch_type ?? '').trim().slice(0, 1) || undefined,
          so_no: parseLineInt6Input(L.so_no) || undefined,
          item_code: L.item_code,
          s_code: L.s_code !== '' && L.s_code != null && !Number.isNaN(Number(L.s_code)) ? Number(L.s_code) : undefined,
          marka: L.marka,
          item_rem: L.item_rem,
          plant_code: L.plant_code,
          qnty: Number(L.qnty) || 0,
          status: L.status,
          item_unit: L.item_unit,
          cal: parseCal(L.cal),
          weight: clampSaleWeight(Number(L.weight) || 0),
          rate: roundRate2(Number(L.rate) || 0),
          amount: Number(L.amount) || 0,
          dis_per: Number(L.dis_per) || 0,
          dis_amt: Number(L.dis_amt) || 0,
          taxable: Number(L.taxable) || 0,
          cgst_per: Number(L.cgst_per) || 0,
          sgst_per: Number(L.sgst_per) || 0,
          igst_per: Number(L.igst_per) || 0,
          cgst_amt: Number(L.cgst_amt) || 0,
          sgst_amt: Number(L.sgst_amt) || 0,
          igst_amt: Number(L.igst_amt) || 0,
          bk_rate: roundBkRate4(Number(L.bk_rate) || 0),
          bk_bw: L.bk_bw || 'A',
          bk_amt: Number(L.bk_amt) || 0,
        })),
      };
      const { data } = await axios.post(`${apiBase}/api/sale-bill-save`, payload, reqOpts);
      const apiNote = data?.note != null && String(data.note).trim() !== '' ? String(data.note).trim() : '';
      const savedNo = String(data?.bill_no ?? billNo ?? '').trim();
      const savedOracle = billDateOracle;
      lastPostedBillRef.current = {
        billNo: savedNo,
        oracleDt: savedOracle,
        bType: String(bType || 'N').trim(),
        typeNum,
      };
      if (saveMode === 'add' || saveMode === 'edit') {
        setBillNo(savedNo);
        const inv = data?.sale_inv_no != null ? String(data.sale_inv_no).trim() : '';
        if (inv) setSaleInvNo(inv);
        if (saveMode === 'add') setPostedNewBill(true);
        if (apiNote) {
          setMsg(`${apiNote} Use Print bill, or Prev bill / Next bill when you are ready for a new voucher.`);
        } else if (saveMode === 'add') {
          setMsg('Bill saved. Use Print bill, or Prev bill / Next bill when you are ready for a new voucher.');
        } else {
          setMsg('Bill updated. Use Print bill, or Prev bill / Next bill when you are ready for a new voucher.');
        }
      } else {
        setPostedNewBill(false);
        setMsg(apiNote || 'Bill deleted.');
      }
      await loadBillPick();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    }
  };

  const loadExistingBill = async (row) => {
    setErr('');
    setPostedNewBill(false);
    try {
      const bn = row.BILL_NO ?? row.bill_no;
      const bd = row.BILL_DATE ?? row.bill_date;
      const ymd = toInputDateString(bd);
      setBillDateYmd(ymd || billDateYmd);
      setBillNo(String(bn));
      const { data } = await axios.get(`${apiBase}/api/sale-bill-raw`, {
        params: {
          comp_code: compCode,
          comp_uid: compUid,
          type: typeNum,
          bill_no: bn,
          bill_date: toOracleDate(ymd),
          b_type: bType,
        },
        ...reqOpts,
      });
      const rows = Array.isArray(data) ? data : [];
      if (rows.length === 0) {
        setErr('No SALE lines for this bill.');
        return;
      }
      applySaleBillRowsFromApi(rows);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Load bill failed');
    }
  };

  if (loading) {
    return (
      <div className="slide slide-21-sale-bill slide-21-sale-bill--loading">
        <div className="sale-bill-loading-card">
          <h2 className="sale-bill-page__title">{docTitle}</h2>
          <p className="sale-bill-loading-card__text">Loading permissions and lookups…</p>
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  const can = perm || {};
  /** ACCESS only (F1 bit 0): browse and print, no add/edit/delete. */
  const accessOnlyBrowse = !!can.canOpen && !can.canAdd && !can.canEdit && !can.canDelete;
  /** Prev/Next bill slot navigation: new entry, edit/delete workflows, or ACCESS-only viewing. */
  const showBillSlotNav =
    (mode === 'new' && (!!can.canAdd || accessOnlyBrowse)) ||
    (mode === 'edit' && !!can.canEdit) ||
    (mode === 'delete' && !!can.canDelete);
  const canPickMode = !!(can.canOpen || can.canAdd || can.canEdit || can.canDelete);
  const canEditSaleBillFields = canEditLines;

  return (
    <div
      className={`slide slide-21-sale-bill sale-bill-page${isMobileView ? ' slide-21-sale-bill--mobile' : ''}`}
      onKeyDown={handleEnterAsTab}
      role="presentation"
    >
      <SaleBillPostingModal
        open={postingOpen}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        billDateYmd={billDateYmd}
        billNo={billNo}
        bType={bType}
        vrType={vrType}
        title={docTitle}
        onClose={() => setPostingOpen(false)}
      />
      <SaleBillPrintModal
        open={printOpen}
        onClose={() => {
          setPrintOpen(false);
          setBillPrintParams(null);
        }}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        billParams={billPrintParams}
        companyName={formData.comp_name ?? formData.COMP_NAME ?? ''}
      />
      <SaleEntryScreenHeader
        title={docTitle}
        topBar={
          <SaleEntryTopBar
            formData={formData}
            ctx={ctx}
            userName={userName}
            can={can}
            showPermissions={!isMobileView}
            helpReportId={saleReturn ? 'sale-return-entry' : 'sale-bill-entry'}
          />
        }
        extra={
          !can.canOpen && !can.canAdd && !can.canEdit && !can.canDelete ? (
            <p className="sale-bill-page__perms deploy-update-msg deploy-update-msg--err" role="status">
              Access denied (F1)
            </p>
          ) : null
        }
      >
      <footer className="sale-bill-footer slide-21-sale-bill-ignore-enter" role="toolbar" aria-label={saleReturn ? 'Goods return actions' : 'Sale bill actions'}>
        <div className="sale-bill-footer-inner">
        <SaleBillFooterButton className="btn btn-secondary" icon="←" onClick={onPrev} aria-label="Back" title="Back">
          ← Back
        </SaleBillFooterButton>
        <SaleBillFooterButton className="btn btn-secondary" icon="⌂" onClick={onReset} aria-label="Home" title="Home">
          Home
        </SaleBillFooterButton>
        <SaleBillFooterButton className="btn btn-secondary" icon="⎙" onClick={openPrintBill} aria-label="Print bill" title="Print bill">
          Print bill
        </SaleBillFooterButton>
        <SaleBillFooterButton
          className="btn btn-secondary"
          icon="📒"
          onClick={() => setPostingOpen(true)}
          disabled={!String(billNo ?? '').trim() || !billDateYmd || (mode === 'new' && !postedNewBill)}
          aria-label="Posting"
          title="Show ledger, stock, and bills posting"
        >
          Posting
        </SaleBillFooterButton>
        {showBillSlotNav ? (
          <SaleBillFooterButton
            className="btn btn-secondary"
            icon="◀"
            aria-label="Previous bill"
            title="Previous bill"
            onClick={() => {
              void clearSaleBillFormForPrevEntry();
            }}
          >
            Prev bill
          </SaleBillFooterButton>
        ) : null}
        {showBillSlotNav ? (
          <SaleBillFooterButton
            className="btn btn-secondary"
            icon="▶"
            aria-label="Next bill"
            title="Next bill"
            onClick={() => {
              void clearSaleBillFormForNewEntry();
            }}
          >
            Next bill
          </SaleBillFooterButton>
        ) : null}
        {mode === 'new' && can.canAdd ? (
          <SaleBillFooterButton
            className="btn btn-primary sale-bill-footer-btn--primary"
            icon="✓"
            disabled={postedNewBill && !can.canEdit}
            title={
              postedNewBill && !can.canEdit
                ? 'Use Next bill or Prev bill for a new voucher, or enable Edit (F1) to change this bill.'
                : postedNewBill
                  ? 'Update bill'
                  : 'Save new bill'
            }
            aria-label={postedNewBill ? 'Update bill' : 'Save new bill'}
            onClick={() => handleSave(postedNewBill ? 'edit' : 'add')}
          >
            {postedNewBill ? 'Update bill' : 'Save new bill'}
          </SaleBillFooterButton>
        ) : null}
        {mode === 'edit' && can.canEdit ? (
          <SaleBillFooterButton
            className="btn btn-primary sale-bill-footer-btn--primary"
            icon="✓"
            aria-label="Update bill"
            title="Update bill"
            onClick={() => handleSave('edit')}
          >
            Update bill
          </SaleBillFooterButton>
        ) : null}
        {mode === 'delete' && can.canDelete ? (
          <SaleBillFooterButton
            className="btn btn-primary sale-bill-footer-btn--primary sale-bill-footer-btn--danger"
            icon="✕"
            aria-label="Delete bill"
            title="Delete bill"
            onClick={() => {
              if (window.confirm('Delete SALE, LEDGER, STOCK, and BILLS rows for this bill key?')) handleSave('delete');
            }}
          >
            Delete bill
          </SaleBillFooterButton>
        ) : null}
        </div>
      </footer>
      </SaleEntryScreenHeader>

      {err ? (
        <p className="deploy-update-msg deploy-update-msg--err">{err}</p>
      ) : null}
      {mastersLoading ? (
        <p className="sale-bill-masters-loading-hint">Loading party, broker and item lists in background…</p>
      ) : null}

      <section className="sale-bill-section sale-bill-section--toolbar sale-bill-section--card">
        <div className="sale-bill-toolbar">
          <div className="sale-bill-toolbar-inner">
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Mode</span>
            <select value={mode} onChange={(e) => setMode(e.target.value)} disabled={!canPickMode}>
              <option value="new" disabled={!can.canAdd}>
                New (add)
              </option>
              <option value="edit" disabled={!can.canEdit}>
                Edit
              </option>
              <option value="delete" disabled={!can.canDelete}>
                Delete
              </option>
            </select>
          </label>
          {saleReturn ? (
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Type</span>
              <input value="Goods return (TYPE 4, VR W)" readOnly disabled />
            </label>
          ) : (
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Invoice</span>
            <select
              value={invoiceKind}
              onChange={(e) => setInvoiceKind(e.target.value)}
              disabled={!canEditSaleBillFields || mode !== 'new'}
            >
              <option value="retail">Retail (TYPE 1, VR S)</option>
              <option value="tax">Tax (TYPE 3, VR Y)</option>
            </select>
          </label>
          )}
          <label className="sale-bill-field sale-bill-field--narrow">
            <span className="sale-bill-field__label">B type</span>
            <input
              type="text"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              className="sale-bill-input-btype"
              value={bType}
              onChange={(e) => {
                const c = singleCharFromInput(e.target.value);
                setBType((c || 'N').slice(0, 1));
              }}
              onFocus={selectAllOnFocus}
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Bill date</span>
            <input
              type="date"
              value={billDateYmd}
              min={fyMinYmd || undefined}
              max={fyMaxYmd || undefined}
              onChange={(e) => setBillDateYmd(normalizeHtmlDateValue(e.target.value))}
              onBlur={() => {
                if (
                  fyMinYmd &&
                  fyMaxYmd &&
                  billDateYmd &&
                  (billDateYmd < fyMinYmd || billDateYmd > fyMaxYmd)
                ) {
                  showSaleBillNotice(
                    `Bill date must be between ${toDisplayDate(fyMinYmd)} and ${toDisplayDate(fyMaxYmd)} (financial year).`
                  );
                }
              }}
              disabled={!canEditSaleBillFields}
            />
          </label>
          <div className="sale-bill-toolbar__refs">
            <label className="sale-bill-ref-pill sale-bill-ref-pill--input">
              <span className="sale-bill-ref-pill__k">{billNoLabel}</span>
              <input
                className="form-input sale-bill-bill-no-input"
                value={billNo}
                disabled={!canEditSaleBillFields}
                onChange={(e) => setBillNo(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </label>
            <span className="sale-bill-ref-pill">
              Sale inv <strong>{saleInvNo || '—'}</strong>
            </span>
          </div>
          {saleReturn ? (
            <>
              <label className="sale-bill-field">
                <span className="sale-bill-field__label">Orig. bill date</span>
                <input
                  type="date"
                  value={rbDateYmd}
                  onChange={(e) => setRbDateYmd(normalizeHtmlDateValue(e.target.value))}
                  disabled={!canEditSaleBillFields}
                />
              </label>
              <label className="sale-bill-field sale-bill-field--narrow">
                <span className="sale-bill-field__label">Orig. bill no</span>
                <input
                  value={rbNo}
                  onChange={(e) => setRbNo(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  disabled={!canEditSaleBillFields}
                />
              </label>
              <label className="sale-bill-field sale-bill-field--narrow">
                <span className="sale-bill-field__label">Orig. B type</span>
                <input
                  value={rbType}
                  onChange={(e) => setRbType((e.target.value || 'N').slice(-1).toUpperCase())}
                  disabled={!canEditSaleBillFields}
                />
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!canEditSaleBillFields || !code}
                onClick={() => {
                  setReturnPromptErr('');
                  setReturnPromptOpen(true);
                  if (code) void loadReturnSourceBills(code);
                }}
              >
                Original bill
              </button>
            </>
          ) : null}
          </div>
        </div>
      </section>

      {(mode === 'edit' || mode === 'delete') && (
        <section className="sale-bill-section sale-bill-section--pick sale-bill-section--card">
          <h3 className="sale-bill-section__title">Find bill to edit or delete</h3>
          <p className="sale-bill-section__hint">Filter by a single date and/or bill number, then refresh. Pick a row from the list.</p>
          <div className="sale-bill-filter-row">
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Bills on date</span>
              <input
                type="date"
                value={pickListDateYmd}
                min={fyMinYmd || undefined}
                max={fyMaxYmd || undefined}
                onChange={(e) => setPickListDateYmd(normalizeHtmlDateValue(e.target.value))}
                title="Within financial year; leave empty for full period list"
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Or bill no</span>
              <input
                type="text"
                value={pickListBillNo}
                onChange={(e) => setPickListBillNo(e.target.value)}
                placeholder="e.g. 16616"
                title="Filter list to this bill no"
              />
            </label>
            <div className="sale-bill-filter-row__actions">
              <button type="button" className="btn btn-secondary" onClick={() => loadBillPick()}>
                Refresh list
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setPickListDateYmd('');
                  setPickListBillNo('');
                  loadBillPick({ dateYmd: '', billNo: '' });
                }}
              >
                Clear filters
              </button>
            </div>
          </div>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Pick bill ({pickListRangeLabel})</span>
            <select
              className="sale-bill-select-wide"
              key={`${billPick.length}-${pickListDateYmd}-${pickListBillNo}`}
              defaultValue=""
              onChange={(e) => {
                const idx = Number(e.target.value);
                if (!Number.isFinite(idx) || idx < 0) return;
                const row = billPick[idx];
                if (row) loadExistingBill(row);
              }}
            >
              <option value="">— choose —</option>
              {billPick.map((r, i) => (
                <option key={`${r.BILL_NO}-${r.BILL_DATE}-${r.CODE ?? r.code}-${i}`} value={i}>
                  {toDisplayDate(toInputDateString(r.BILL_DATE ?? r.bill_date))} · Bill {r.BILL_NO ?? r.bill_no} ·{' '}
                  {r.NAME ?? r.name}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}

      <section className="sale-bill-section sale-bill-section--card">
        <h3 className="sale-bill-section__title">Party & broker</h3>
        <div className="sale-bill-party-grid">
          <div className="sale-bill-party-col">
            <div className="sale-bill-field sale-bill-field--block">
              <span className="sale-bill-field__label sale-bill-field__label-row" id="sb-billed-search-lbl">
                <span>Billed to (schedule 8.1)</span>
                <span className="master-party-icon-group">
                  {code ? (
                    <PartyEditButton
                      onClick={() => void tryOpenEditAccount('billed', code)}
                      title="Edit billed-to account"
                    />
                  ) : null}
                  <PartyAddButton
                    onClick={() => tryOpenNewParty('billed', 8.1)}
                    disabled={!canEditSaleBillFields}
                    title="Add new billed-to party"
                  />
                </span>
              </span>
              {code && billedPartyInfo ? (
                <p className="account-selected-hint sale-bill-search-current" id="sb-billed-current">
                  <strong>{billedPartyInfo.NAME ?? billedPartyInfo.name}</strong>{' '}
                  <span className="sale-bill-search-current-code">[{code}]</span>
                  <span className="sale-bill-search-current-hint">
                    {billedFinderOpen
                      ? ' — pick from the list below, or Cancel to keep this party.'
                      : ' — click Change to search for a different party.'}
                  </span>
                </p>
              ) : null}
              {code && billedPartyInfo && !billedFinderOpen ? (
                <div className="sale-bill-picker-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEditSaleBillFields}
                    onClick={() => {
                      setBilledFinderOpen(true);
                      setBilledSearch('');
                    }}
                  >
                    Change billed party
                  </button>
                </div>
              ) : null}
              {(!code || billedFinderOpen) ? (
              <div className="account-search-group">
                <input
                  id="sb-billed-search"
                  type="search"
                  className="form-input sale-bill-search-input"
                  autoComplete="off"
                  placeholder="Search name, city, or code…"
                  aria-labelledby="sb-billed-search-lbl"
                  aria-controls="sb-billed-list"
                  value={billedSearch}
                  disabled={!canEditSaleBillFields}
                  onChange={(e) => setBilledSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (filteredBilledParties.length === 0) return;
                      const max = Math.max(0, filteredBilledParties.length - 1);
                      setBilledHi((h) => Math.min(max, h + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setBilledHi((h) => Math.max(0, h - 1));
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      const r = filteredBilledParties[safeBilledHi];
                      if (r) {
                        applyBilledPartyPick(String(r.CODE ?? r.code ?? '').trim());
                        setBilledSearch('');
                        return;
                      }
                      const q = billedSearch.trim();
                      if (q) {
                        const exact = parties.find(
                          (p) => String(p.CODE ?? p.code ?? '').trim().toLowerCase() === q.toLowerCase()
                        );
                        if (exact) {
                          applyBilledPartyPick(String(exact.CODE ?? exact.code ?? '').trim());
                          setBilledSearch('');
                        }
                      }
                    }
                  }}
                />
                {billedSearch.trim() ? (
                <div className="account-search-results party-search-results" id="sb-billed-list" role="listbox" aria-label="Billed-to matches">
                  <div className="account-search-header party-search-header" aria-hidden="true">
                    <span>Code</span>
                    <span>Name</span>
                    <span>City</span>
                  </div>
                  {filteredBilledParties.length === 0 ? (
                    <div className="account-search-empty">No matches — try different letters.</div>
                  ) : (
                    filteredBilledParties.map((row, index) => {
                      const pc = String(row.CODE ?? row.code ?? '');
                      const rowHi = safeBilledHi === index;
                      const rowSel = String(code) === pc;
                      return (
                        <button
                          key={pc}
                          type="button"
                          role="option"
                          aria-selected={rowSel}
                          disabled={!canEditSaleBillFields}
                          className={`account-search-row party-search-row${rowHi ? ' is-highlight' : ''}${rowSel ? ' is-active' : ''}`}
                          onMouseEnter={() => setBilledHi(index)}
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            applyBilledPartyPick(pc);
                            setBilledSearch('');
                          }}
                        >
                          <span className="account-search-code">{highlightMatch(pc, billedSearch)}</span>
                          <span className="account-search-name">{highlightMatch(row.NAME ?? row.name, billedSearch)}</span>
                          <span className="account-search-city">{row.CITY ?? row.city ?? '—'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
                ) : (
                  <p className="sale-bill-section__hint dc-party-search-hint">Type code, name, or city to search.</p>
                )}
                {billedFinderOpen && code ? (
                  <div className="sale-bill-picker-actions sale-bill-picker-actions--after-list">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!canEditSaleBillFields}
                      onClick={() => {
                        setBilledFinderOpen(false);
                        setBilledSearch('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                ) : null}
              </div>
              ) : null}
            </div>
            {billedPartyInfo ? (
              <div className="sale-bill-party-card">
                <div className="sale-bill-party-card__name">{billedPartyInfo.NAME ?? billedPartyInfo.name}</div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">City</span>
                  <span>{String(billedPartyInfo.CITY ?? billedPartyInfo.city ?? '').trim() || '—'}</span>
                </div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">GST</span>
                  <span>{String(billedPartyInfo.GST_NO ?? billedPartyInfo.gst_no ?? '').trim() || '—'}</span>
                </div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">PAN</span>
                  <span>{String(billedPartyInfo.PAN ?? billedPartyInfo.pan ?? '').trim() || '—'}</span>
                </div>
              </div>
            ) : null}
          </div>
          <div className="sale-bill-party-col">
            <div className="sale-bill-field sale-bill-field--block">
              <span className="sale-bill-field__label sale-bill-field__label-row" id="sb-shipped-search-lbl">
                <span>Shipped to (DELV_CODE)</span>
                <span className="master-party-icon-group">
                  {code ? (
                    <PartyEditButton
                      onClick={() => void tryOpenEditAccount('shipped', shippedSameAsBilled ? code : delvCode)}
                      title="Edit shipped-to account"
                    />
                  ) : null}
                  <PartyAddButton
                    onClick={() => tryOpenNewParty('shipped', 8.1)}
                    disabled={!canEditSaleBillFields}
                    title="Add new shipped-to party"
                  />
                </span>
              </span>
              {code ? (
                <div className="sale-bill-shipped-toolbar">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEditSaleBillFields || shippedSameAsBilled}
                    onClick={() => {
                      setDelvCode('');
                      setShippedSearch('');
                      setShippedFinderOpen(false);
                    }}
                  >
                    Same as billed-to
                  </button>
                  {shippedSameAsBilled && !shippedFinderOpen ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!canEditSaleBillFields}
                      onClick={() => {
                        setShippedFinderOpen(true);
                        setShippedSearch('');
                      }}
                    >
                      Different consignee
                    </button>
                  ) : null}
                  {!shippedSameAsBilled && !shippedFinderOpen ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!canEditSaleBillFields}
                      onClick={() => {
                        setShippedFinderOpen(true);
                        setShippedSearch('');
                      }}
                    >
                      Change consignee
                    </button>
                  ) : null}
                  {shippedSameAsBilled && !shippedFinderOpen ? (
                    <span className="sale-bill-shipped-same-note">Deliver to same address as billed-to party.</span>
                  ) : null}
                </div>
              ) : null}
              {delvCode && !shippedSameAsBilled && shippedPartyInfo ? (
                <p className="account-selected-hint sale-bill-search-current" id="sb-shipped-current">
                  <strong>{shippedPartyInfo.NAME ?? shippedPartyInfo.name}</strong>{' '}
                  <span className="sale-bill-search-current-code">[{delvCode}]</span>
                  <span className="sale-bill-search-current-hint">
                    {shippedFinderOpen
                      ? ' — pick below or Cancel.'
                      : ' — click Change consignee to search again.'}
                  </span>
                </p>
              ) : null}
              {code && shippedFinderOpen ? (
              <div className="account-search-group">
                <input
                  id="sb-shipped-search"
                  type="search"
                  className="form-input sale-bill-search-input"
                  autoComplete="off"
                  placeholder="Search consignee name, city, or code…"
                  aria-labelledby="sb-shipped-search-lbl"
                  aria-controls="sb-shipped-list"
                  value={shippedSearch}
                  disabled={!canEditSaleBillFields || !code}
                  onChange={(e) => setShippedSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (filteredShippedParties.length === 0) return;
                      const max = Math.max(0, filteredShippedParties.length - 1);
                      setShippedHi((h) => Math.min(max, h + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setShippedHi((h) => Math.max(0, h - 1));
                    } else if (e.key === 'Enter') {
                      const r = filteredShippedParties[safeShippedHi];
                      if (r) {
                        e.preventDefault();
                        e.stopPropagation();
                        const pc = String(r.CODE ?? r.code ?? '').trim();
                        setDelvCode(pc === String(code) ? '' : pc);
                        setShippedSearch('');
                        setShippedFinderOpen(false);
                      }
                    }
                  }}
                />
                {shippedSearch.trim() ? (
                <div className="account-search-results party-search-results" id="sb-shipped-list" role="listbox" aria-label="Shipped-to matches">
                  <div className="account-search-header party-search-header" aria-hidden="true">
                    <span>Code</span>
                    <span>Name</span>
                    <span>City</span>
                  </div>
                  {filteredShippedParties.length === 0 ? (
                    <div className="account-search-empty">No matches — try different letters.</div>
                  ) : (
                    filteredShippedParties.map((row, index) => {
                      const pc = String(row.CODE ?? row.code ?? '');
                      const rowHi = safeShippedHi === index;
                      const rowSel = shippedSameAsBilled ? false : String(delvCode) === pc;
                      return (
                        <button
                          key={`sh-${pc}`}
                          type="button"
                          role="option"
                          aria-selected={rowSel}
                          disabled={!canEditSaleBillFields}
                          className={`account-search-row party-search-row${rowHi ? ' is-highlight' : ''}${rowSel ? ' is-active' : ''}`}
                          onMouseEnter={() => setShippedHi(index)}
                          onClick={() => {
                            setDelvCode(pc === String(code) ? '' : pc);
                            setShippedSearch('');
                            setShippedFinderOpen(false);
                          }}
                        >
                          <span className="account-search-code">{highlightMatch(pc, shippedSearch)}</span>
                          <span className="account-search-name">{highlightMatch(row.NAME ?? row.name, shippedSearch)}</span>
                          <span className="account-search-city">{row.CITY ?? row.city ?? '—'}</span>
                        </button>
                      );
                    })
                  )}
                </div>
                ) : (
                  <p className="sale-bill-section__hint dc-party-search-hint">Type code, name, or city to search.</p>
                )}
                <div className="sale-bill-picker-actions sale-bill-picker-actions--after-list">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEditSaleBillFields}
                    onClick={() => {
                      setShippedFinderOpen(false);
                      setShippedSearch('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
              ) : null}
            </div>
            {shippedPartyInfo ? (
              <div className="sale-bill-party-card">
                <div className="sale-bill-party-card__name">{shippedPartyInfo.NAME ?? shippedPartyInfo.name}</div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">City</span>
                  <span>{String(shippedPartyInfo.CITY ?? shippedPartyInfo.city ?? '').trim() || '—'}</span>
                </div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">GST</span>
                  <span>{String(shippedPartyInfo.GST_NO ?? shippedPartyInfo.gst_no ?? '').trim() || '—'}</span>
                </div>
                <div className="sale-bill-party-card__row">
                  <span className="sale-bill-party-card__k">PAN</span>
                  <span>{String(shippedPartyInfo.PAN ?? shippedPartyInfo.pan ?? '').trim() || '—'}</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="sale-bill-broker-row">
          <label className="sale-bill-field sale-bill-field--grow">
            <span className="sale-bill-field__label sale-bill-field__label-row" id="sb-broker-search-lbl">
              <span>
                Broker (schedule 11.2) <span className="sale-bill-field__req">*</span>
              </span>
              <span className="master-party-icon-group">
                {bCode ? (
                  <PartyEditButton
                    onClick={() => {
                      if (brokerPickLockRef.current) return;
                      void tryOpenEditAccount('broker', bCode);
                    }}
                    title="Edit broker account"
                  />
                ) : null}
                <PartyAddButton
                  onClick={() => {
                    if (brokerPickLockRef.current) return;
                    tryOpenNewParty('broker', 11.2);
                  }}
                  disabled={!canEditSaleBillFields || (!!brokerSearch.trim() && !bCode)}
                  title="Add new broker"
                />
              </span>
            </span>
            {bCode && !brokerFinderOpen ? (
              <div className="sale-bill-broker-summary">
                <p className="account-selected-hint sale-bill-search-current sale-bill-search-current--no-margin">
                  <strong>{brokers.find((b) => String(b.CODE ?? b.code) === String(bCode))?.NAME ?? '—'}</strong>{' '}
                  <span className="sale-bill-search-current-code">[{bCode}]</span>
                  <span className="sale-bill-search-current-hint"> — click Change broker to search again.</span>
                </p>
                <div className="sale-bill-picker-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEditSaleBillFields}
                    onClick={() => {
                      setBrokerFinderOpen(true);
                      setBrokerSearch('');
                      focusBrokerSearch();
                    }}
                  >
                    Change broker
                  </button>
                </div>
              </div>
            ) : null}
            {brokerFinderOpen || (code && !bCode) ? (
            <div className="account-search-group">
              <input
                ref={brokerSearchRef}
                id="sb-broker-search"
                type="search"
                className="form-input sale-bill-search-input"
                autoComplete="off"
                placeholder="Search broker name, city, or code…"
                aria-labelledby="sb-broker-search-lbl"
                aria-controls="sb-broker-list"
                value={brokerSearch}
                disabled={!canEditSaleBillFields}
                onChange={(e) => setBrokerSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (filteredBrokersList.length === 0) return;
                    const max = Math.max(0, filteredBrokersList.length - 1);
                    setBrokerHi((h) => Math.min(max, h + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setBrokerHi((h) => Math.max(0, h - 1));
                    } else if (e.key === 'Enter') {
                      const r = filteredBrokersList[safeBrokerHi];
                      if (r) {
                        e.preventDefault();
                        e.stopPropagation();
                        applyBrokerPick(String(r.CODE ?? r.code ?? '').trim());
                      }
                    }
                }}
              />
              {brokerSearch.trim() ? (
              <div className="account-search-results broker-search-results" id="sb-broker-list" role="listbox" aria-label="Broker matches">
                <div className="account-search-header broker-search-header" aria-hidden="true">
                  <span>Code</span>
                  <span>Name</span>
                </div>
                {filteredBrokersList.length === 0 ? (
                  <div className="account-search-empty">No matches — try different letters.</div>
                ) : (
                  filteredBrokersList.map((row, index) => {
                    const pc = String(row.CODE ?? row.code ?? '');
                    const rowHi = safeBrokerHi === index;
                    const rowSel = String(bCode) === pc;
                    return (
                      <button
                        key={`br-${pc}`}
                        type="button"
                        role="option"
                        aria-selected={rowSel}
                        disabled={!canEditSaleBillFields}
                        className={`account-search-row broker-search-row${rowHi ? ' is-highlight' : ''}${rowSel ? ' is-active' : ''}`}
                            onMouseEnter={() => setBrokerHi(index)}
                            onPointerDown={(e) => e.preventDefault()}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              applyBrokerPick(pc);
                            }}
                      >
                        <span className="account-search-code">{highlightMatch(pc, brokerSearch)}</span>
                        <span className="account-search-name">{highlightMatch(row.NAME ?? row.name, brokerSearch)}</span>
                      </button>
                    );
                  })
                )}
              </div>
              ) : (
                <p className="sale-bill-section__hint dc-party-search-hint">Type code, name, or city to search.</p>
              )}
              {bCode ? (
                <div className="sale-bill-picker-actions sale-bill-picker-actions--after-list">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEditSaleBillFields}
                    onClick={() => {
                      setBrokerFinderOpen(false);
                      setBrokerSearch('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </div>
            ) : null}
          </label>
          <label className="sale-bill-field sale-bill-field--narrow">
            <span className="sale-bill-field__label">Due days</span>
            <input
              type="text"
              inputMode="numeric"
              value={dispNum(days)}
              onChange={(e) => setDays(parseNumInput(e.target.value))}
              disabled={!canEditSaleBillFields}
            />
          </label>
        </div>
      </section>

      <section className="sale-bill-section sale-bill-section--card sale-bill-section--lines">
        <h3 className="sale-bill-section__title">
          Line items
          <span className="sale-bill-line-count">{lines.length}</span>
        </h3>
        <div className="sale-bill-lines-wrap">
          <table className="report-table sale-bill-lines-table">
          <thead>
            <tr>
              <th>#</th>
              <th title="Pending challan — Pick or F1">Challan</th>
              <th title="Challan type">Type</th>
              <th title="Pending order — Pick or F1">SO</th>
              <th>Item</th>
              <th>Marka</th>
              {String(ctx?.G_ITEM_REM ?? '').trim().toUpperCase() === 'Y' ? <th>Item rem</th> : null}
              <th>Plant</th>
              <th>Qty</th>
              <th title="B Bags, K Katta, H Thalis">St</th>
              {String(ctx?.G_ITEM_REM ?? '').trim().toUpperCase() === 'Y' ? <th>Item unit</th> : null}
              <th title="Max 9999999999.999">Weight</th>
              <th title="Up to 9999999.99, two decimal places">Rate</th>
              <th title="1 = on weight, 2 = per unit">Cal</th>
              <th>Amount</th>
              <th>Dis %</th>
              <th title="CGST percent">CGST %</th>
              <th title="CGST amount">CGST</th>
              <th title="SGST percent">SGST %</th>
              <th title="SGST amount">SGST</th>
              <th title="IGST percent">IGST %</th>
              <th title="IGST amount">IGST</th>
              <th title="Up to 99.9999, four decimal places">Bk rate</th>
              <th title="B = qty, W = weight, A = amount %">B/W</th>
              <th>Bk amt</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((L, idx) => (
              <tr key={idx}>
                <td className="sale-bill-line-idx" data-label="Line">{idx + 1}</td>
                <td data-label="Challan">
                  <div className="sale-bill-line-pick-cell">
                    <input
                      type="text"
                      inputMode="numeric"
                      className="sale-bill-line-ch-so sale-bill-line-pick-cell__input"
                      title="Challan no — tap Pick (mobile) or F1 on PC for pending challans"
                      value={displayLineInt6(L.ch_no)}
                      onChange={(e) => recalcLine(idx, { ch_no: parseLineInt6Input(e.target.value) })}
                      onKeyDown={(e) => {
                        if (e.key === 'F1') {
                          e.preventDefault();
                          void openChallanPick(idx);
                        }
                      }}
                      disabled={!canEditSaleBillFields}
                    />
                    <button
                      type="button"
                      className="sale-bill-line-pick-btn slide-21-sale-bill-ignore-enter"
                      title="Pending challans"
                      aria-label="Open pending challans"
                      disabled={!canEditSaleBillFields}
                      onClick={() => void openChallanPick(idx)}
                    >
                      Pick
                    </button>
                  </div>
                </td>
                <td data-label="Type">
                  <input
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    className="sale-bill-line-ch-type"
                    maxLength={1}
                    value={L.ch_type}
                    onChange={(e) => {
                      const c = singleCharFromInput(e.target.value);
                      recalcLine(idx, { ch_type: c.slice(0, 1) });
                    }}
                    onFocus={selectAllOnFocus}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td data-label="SO">
                  <div className="sale-bill-line-pick-cell">
                    <input
                      type="text"
                      inputMode="numeric"
                      className="sale-bill-line-ch-so sale-bill-line-pick-cell__input"
                      title="SO no — tap Pick (mobile) or F1 on PC for pending orders"
                      value={displayLineInt6(L.so_no)}
                      onChange={(e) => recalcLine(idx, { so_no: parseLineInt6Input(e.target.value) })}
                      onKeyDown={(e) => {
                        if (e.key === 'F1') {
                          e.preventDefault();
                          void openSoPick(idx);
                        }
                      }}
                      disabled={!canEditSaleBillFields}
                    />
                    <button
                      type="button"
                      className="sale-bill-line-pick-btn slide-21-sale-bill-ignore-enter"
                      title="Pending sale orders"
                      aria-label="Open pending sale orders"
                      disabled={!canEditSaleBillFields}
                      onClick={() => void openSoPick(idx)}
                    >
                      Pick
                    </button>
                  </div>
                </td>
                <td className="sale-bill-line-span" data-label="Item">
                  <select
                    value={L.item_code}
                    onChange={(e) => {
                      applyItemToLine(idx, e.target.value);
                    }}
                    disabled={!canEditSaleBillFields || (mode === 'edit' && !can.canEdit) || mastersLoading}
                  >
                    <option value="">{mastersLoading ? 'Loading items…' : '— item —'}</option>
                    {lookups.items.map((it) => (
                      <option key={String(it.ITEM_CODE ?? it.item_code)} value={String(it.ITEM_CODE ?? it.item_code).trim()}>
                        {it.ITEM_NAME ?? it.item_name}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Marka">
                  <select
                    value={L.marka}
                    onChange={(e) => recalcLine(idx, { marka: e.target.value })}
                    disabled={!canEditSaleBillFields}
                  >
                    <option value="">—</option>
                    {(lookups.markas || []).map((m) => {
                      const mk = String(m.MARKA ?? m.marka ?? '').trim();
                      return mk ? (
                        <option key={mk} value={mk}>
                          {mk}
                        </option>
                      ) : null;
                    })}
                  </select>
                </td>
                {String(ctx?.G_ITEM_REM ?? '').trim().toUpperCase() === 'Y' ? (
                  <td className="sale-bill-line-span" data-label="Item rem">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      className="sale-bill-line-item-rem"
                      style={{ width: '8rem' }}
                      value={L.item_rem || ''}
                      onChange={(e) => recalcLine(idx, { item_rem: e.target.value })}
                      disabled={!canEditSaleBillFields}
                    />
                  </td>
                ) : null}
                <td data-label="Plant">
                  <select
                    value={L.plant_code}
                    onChange={(e) => recalcLine(idx, { plant_code: e.target.value })}
                    disabled={!canEditSaleBillFields}
                  >
                    <option value="">—</option>
                    {(lookups.plants || []).map((p) => (
                      <option key={String(p.PLANT_CODE ?? p.plant_code)} value={String(p.PLANT_CODE ?? p.plant_code).trim()}>
                        {p.PLANT_NAME ?? p.plant_name}
                      </option>
                    ))}
                  </select>
                </td>
                <td data-label="Qty">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '4.5rem' }}
                    data-sale-line-qty={idx}
                    value={dispNum(L.qnty)}
                    onChange={(e) => recalcLine(idx, { qnty: parseNumInput(e.target.value) })}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td data-label="Status">
                  <input
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    style={{ width: '2rem' }}
                    value={L.status}
                    onChange={(e) => {
                      const c = singleCharFromInput(e.target.value);
                      recalcLine(idx, { status: (c || 'B').slice(0, 1) });
                    }}
                    onFocus={selectAllOnFocus}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                {String(ctx?.G_ITEM_REM ?? '').trim().toUpperCase() === 'Y' ? (
                  <td data-label="Item unit">
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      className="sale-bill-line-item-unit"
                      style={{ width: '4.5rem' }}
                      value={L.item_unit || ''}
                      onChange={(e) => recalcLine(idx, { item_unit: e.target.value })}
                      disabled={!canEditSaleBillFields}
                    />
                  </td>
                ) : null}
                <td data-label="Weight">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '8.75rem' }}
                    value={lineWeightEdit && lineWeightEdit.idx === idx ? lineWeightEdit.text : committedWeightStr(L.weight)}
                    onFocus={() => {
                      if (!canEditSaleBillFields) return;
                      setLineWeightEdit({ idx, text: committedWeightStr(L.weight) });
                    }}
                    onChange={(e) => {
                      if (!canEditSaleBillFields) return;
                      const t = sanitizeNonNegDecimal(e.target.value, 10, 3);
                      setLineWeightEdit({ idx, text: t });
                      recalcLine(idx, { weight: clampSaleWeight(parseNumInput(t)) });
                    }}
                    onBlur={() => {
                      if (lineWeightEdit?.idx !== idx) return;
                      const w = clampSaleWeight(parseNumInput(lineWeightEdit.text));
                      recalcLine(idx, { weight: w });
                      setLineWeightEdit(null);
                    }}
                    title="Weight: max 9999999999.999 (three decimals)"
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td data-label="Rate">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="9999999.99"
                    className="sale-bill-rate-input"
                    placeholder="0.00"
                    value={Number(L.rate) === 0 ? '' : roundRate2(L.rate)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '' || raw === '-') {
                        recalcLine(idx, { rate: 0 });
                        return;
                      }
                      const v = parseFloat(raw);
                      if (!Number.isFinite(v)) return;
                      recalcLine(idx, { rate: v });
                    }}
                    onBlur={() => recalcLine(idx, { rate: roundRate2(L.rate) })}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td data-label="Cal">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    style={{ width: '2.25rem' }}
                    value={L.cal}
                    onChange={(e) => {
                      const d = String(e.target.value ?? '').replace(/\D/g, '');
                      const digit = d.length > 1 ? d.slice(-1) : d.slice(0, 1);
                      recalcLine(idx, { cal: digit || '1' });
                    }}
                    onFocus={selectAllOnFocus}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td className="num sale-bill-line-money" data-label="Amount">{fmtCellAmt(L.amount)}</td>
                <td data-label="Dis %">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '3.5rem' }}
                    value={dispNum(L.dis_per)}
                    onChange={(e) => recalcLine(idx, { dis_per: parseNumInput(e.target.value) })}
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td data-label="CGST %">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '3.25rem' }}
                    value={dispNum(L.cgst_per)}
                    onChange={(e) => recalcLine(idx, { cgst_per: parseNumInput(e.target.value) })}
                    disabled={!canEditSaleBillFields}
                    title="CGST_PER"
                  />
                </td>
                <td className="num sale-bill-line-money" data-label="CGST">{fmtAmtAlways(L.cgst_amt)}</td>
                <td data-label="SGST %">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '3.25rem' }}
                    value={dispNum(L.sgst_per)}
                    onChange={(e) => recalcLine(idx, { sgst_per: parseNumInput(e.target.value) })}
                    disabled={!canEditSaleBillFields}
                    title="SGST_PER"
                  />
                </td>
                <td className="num sale-bill-line-money" data-label="SGST">{fmtAmtAlways(L.sgst_amt)}</td>
                <td data-label="IGST %">
                  <input
                    type="text"
                    inputMode="decimal"
                    style={{ width: '3.25rem' }}
                    value={dispNum(L.igst_per)}
                    onChange={(e) => recalcLine(idx, { igst_per: parseNumInput(e.target.value) })}
                    disabled={!canEditSaleBillFields}
                    title="IGST_PER"
                  />
                </td>
                <td className="num sale-bill-line-money" data-label="IGST">{fmtAmtAlways(L.igst_amt)}</td>
                <td data-label="Bk rate">
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    className="sale-bill-rate-input sale-bill-rate-input--narrow"
                    placeholder="0.0000"
                    value={
                      lineBkRateEdit && lineBkRateEdit.idx === idx
                        ? lineBkRateEdit.text
                        : committedBkRateStr(L.bk_rate)
                    }
                    onFocus={() => {
                      if (!canEditSaleBillFields) return;
                      setLineBkRateEdit({ idx, text: committedBkRateStr(L.bk_rate) });
                    }}
                    onChange={(e) => {
                      if (!canEditSaleBillFields) return;
                      const t = sanitizeNonNegDecimal(e.target.value, 2, 4);
                      setLineBkRateEdit({ idx, text: t });
                      recalcLine(idx, { bk_rate: parseBkRateInput(t) });
                    }}
                    onBlur={() => {
                      if (lineBkRateEdit?.idx !== idx) return;
                      const br = parseBkRateInput(lineBkRateEdit.text);
                      recalcLine(idx, { bk_rate: br });
                      setLineBkRateEdit(null);
                    }}
                    disabled={!canEditSaleBillFields}
                    title="Bk rate: up to 99.9999 (four decimals), e.g. .3125 or .8250"
                  />
                </td>
                <td data-label="B/W">
                  <input
                    type="text"
                    inputMode="text"
                    autoComplete="off"
                    spellCheck={false}
                    style={{ width: '2.25rem' }}
                    value={L.bk_bw}
                    onChange={(e) => {
                      const c = singleCharFromInput(e.target.value) || 'A';
                      const v = ['B', 'W', 'A'].includes(c) ? c : 'A';
                      recalcLine(idx, { bk_bw: v });
                    }}
                    onFocus={selectAllOnFocus}
                    title="B = qty, W = weight, A = amount %"
                    disabled={!canEditSaleBillFields}
                  />
                </td>
                <td className="num sale-bill-line-money" data-label="Bk amt">{fmtAmtAlways(L.bk_amt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        {can.canAdd || can.canEdit ? (
          <button
            type="button"
            className="btn btn-secondary sale-bill-add-line"
            onClick={() =>
              setLines((p) => {
                const pc = String(ctx?.G_PLANT_CODE ?? '').trim();
                return [...p, { ...emptyLine(pc), trn_no: p.length + 1 }];
              })
            }
          >
            + Line
          </button>
        ) : null}
      </section>

      <section className="sale-bill-section sale-bill-section--card">
        <h3 className="sale-bill-section__title">Totals & charges</h3>
        <div className="sale-bill-totals-summary">
          <span>Amount <strong>{totals.amount.toFixed(2)}</strong></span>
          <span>Discount <strong>{totals.dis.toFixed(2)}</strong></span>
          <span>CGST <strong>{totals.cg.toFixed(2)}</strong></span>
          <span>SGST <strong>{totals.sg.toFixed(2)}</strong></span>
          <span>IGST <strong>{totals.ig.toFixed(2)}</strong></span>
        </div>
        <div className="sale-bill-totals-grid">
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Labour</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={labourText !== null ? labourText : committedChargeStr(labour)}
              onFocus={() => {
                if (!canEditSaleBillFields) return;
                setLabourText(committedChargeStr(labour));
              }}
              onChange={(e) => {
                if (!canEditSaleBillFields) return;
                const t = sanitizeNonNegDecimal(e.target.value, 10, 2);
                setLabourText(t);
                setLabour(clampSaleCharge(parseNumInput(t)));
              }}
              onBlur={() => {
                if (labourText === null) return;
                setLabour(clampSaleCharge(parseNumInput(labourText)));
                setLabourText(null);
              }}
              title="Labour: max 9999999999.99 (two decimals)"
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Freight</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={freightText !== null ? freightText : committedChargeStr(freight)}
              onFocus={() => {
                if (!canEditSaleBillFields) return;
                setFreightText(committedChargeStr(freight));
              }}
              onChange={(e) => {
                if (!canEditSaleBillFields) return;
                const t = sanitizeNonNegDecimal(e.target.value, 10, 2);
                setFreightText(t);
                setFreight(clampSaleCharge(parseNumInput(t)));
              }}
              onBlur={() => {
                if (freightText === null) return;
                setFreight(clampSaleCharge(parseNumInput(freightText)));
                setFreightText(null);
              }}
              title="Freight: max 9999999999.99 (two decimals)"
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Insurance</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={insText !== null ? insText : committedChargeStr(ins)}
              onFocus={() => {
                if (!canEditSaleBillFields) return;
                setInsText(committedChargeStr(ins));
              }}
              onChange={(e) => {
                if (!canEditSaleBillFields) return;
                const t = sanitizeNonNegDecimal(e.target.value, 10, 2);
                setInsText(t);
                setIns(clampSaleCharge(parseNumInput(t)));
              }}
              onBlur={() => {
                if (insText === null) return;
                setIns(clampSaleCharge(parseNumInput(insText)));
                setInsText(null);
              }}
              title="Insurance: max 9999999999.99 (two decimals)"
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Oth / roff</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              readOnly={othAutoFromRoundoff}
              value={othExpText !== null ? othExpText : committedOthStr(othExp)}
              onFocus={() => {
                if (!canEditSaleBillFields || othAutoFromRoundoff) return;
                setOthExpText(committedOthStr(othExp));
              }}
              onChange={(e) => {
                if (!canEditSaleBillFields || othAutoFromRoundoff) return;
                const t = sanitizeSignedOthDecimal(e.target.value, 10, 2);
                setOthExpText(t);
                setOthExp(clampSaleOthSigned(parseNumInput(t)));
              }}
              onBlur={() => {
                if (othExpText === null || othAutoFromRoundoff) return;
                setOthExp(clampSaleOthSigned(parseNumInput(othExpText)));
                setOthExpText(null);
              }}
              title={
                othAutoFromRoundoff
                  ? 'Auto round-off (COMPDET G_ROUNDOFF = Y): whole rupees vs lines + labour + freight + ins − discount.'
                  : 'Other / round-off (may be negative); max ±9999999999.99'
              }
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Add code</span>
            <input
              value={addCode}
              onChange={(e) => setAddCode(e.target.value)}
              placeholder={String(ctx?.G_ROFF_CODE ?? ctx?.g_roff_code ?? '').trim() || 'optional'}
              title="Default from COMPDET roff_code (G_ROFF_CODE); used with oth/roff posting."
              disabled={!canEditSaleBillFields}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Bill amt (computed)</span>
            <input readOnly className="sale-bill-input-readonly" value={billAmtRounded === 0 ? '' : billAmtRounded.toFixed(2)} />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">TDS on</span>
            <input
              type="text"
              inputMode="decimal"
              value={dispNum(tdsOnAmt)}
              onChange={(e) => setTdsOnAmt(parseNumInput(e.target.value))}
              disabled={!canEditSaleBillFields}
              onFocus={(e) => {
                if ((Number(tdsOnAmt) || 0) === 0 && Number(billAmtRounded) !== 0) {
                  setTdsOnAmt(billAmtRounded);
                }
                const el = e.target;
                window.setTimeout(() => {
                  try {
                    el.select();
                  } catch (_) {}
                }, 0);
              }}
            />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">TDS %</span>
            <input type="text" inputMode="decimal" value={dispNum(tdsPer)} onChange={(e) => setTdsPer(parseNumInput(e.target.value))} disabled={!canEditSaleBillFields} />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">TDS amt</span>
            <input readOnly className="sale-bill-input-readonly" value={tdsAmt === 0 ? '' : tdsAmt.toFixed(2)} />
          </label>
        </div>
        <p className="sale-bill-net-payable">
          Net payable <span>{(billAmtRounded - tdsAmt).toFixed(2)}</span>
        </p>
        <h4 className="sale-bill-subsection">Transport</h4>
        <div className="sale-bill-transport-row">
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Truck</span>
            <input value={truckNo} onChange={(e) => setTruckNo(e.target.value)} disabled={!canEditSaleBillFields} />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">TPT</span>
            <input value={tpt} onChange={(e) => setTpt(e.target.value)} disabled={!canEditSaleBillFields} />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">GR</span>
            <input value={grNo} onChange={(e) => setGrNo(e.target.value)} disabled={!canEditSaleBillFields} />
          </label>
        </div>
      </section>

      <SaleBillLinePickModal
        open={challanPick.open}
        title={challanPick.cp === 'C' ? 'Dispatch challans (all)' : 'Pending challans'}
        hint="Broker challan balance (ISSUE disp − SALE billed). Tap Pick beside Ch no (mobile) or F1 on PC."
        loading={challanPick.loading}
        rows={challanPick.rows}
        columns={challanPickColumns}
        hi={challanPick.hi}
        onHi={(i) => setChallanPick((p) => ({ ...p, hi: i }))}
        onClose={() => setChallanPick((p) => ({ ...p, open: false }))}
        onPick={(row) => applyChallanPick(challanPick.lineIdx, row)}
        filterBar={
          <label className="sale-bill-pick-filter">
            <span>Show</span>
            <select
              className="form-input"
              value={challanPick.cp || 'P'}
              disabled={challanPick.loading}
              onChange={(e) => void fetchChallanPickRows(challanPick.lineIdx, e.target.value)}
            >
              <option value="P">Pending (Bal &gt; 0)</option>
              <option value="C">Complete (all)</option>
            </select>
          </label>
        }
        emptyMessage={
          challanPick.cp === 'C'
            ? 'No challan rows for this broker.'
            : 'No pending challan balance for this broker.'
        }
      />
      <SaleBillLinePickModal
        open={soPick.open}
        title="Pending sale orders"
        hint={
          soPick.brokerMode === 'C'
            ? `Open SO for billed-to party [${code || '—'}] (SO_CODE_BROKER = C). Tap Pick beside SO no (mobile) or F1 on PC.`
            : soPick.brokerMode === 'B'
              ? `Open SO for broker [${bCode || '—'}] (SO_CODE_BROKER = B). Tap Pick beside SO no (mobile) or F1 on PC.`
              : 'Open SO balance (SORDER − SALE billed). Tap Pick beside SO no (mobile) or F1 on PC.'
        }
        loading={soPick.loading}
        rows={soPick.rows}
        columns={soPickColumns}
        hi={soPick.hi}
        onHi={(i) => setSoPick((p) => ({ ...p, hi: i }))}
        onClose={() => setSoPick((p) => ({ ...p, open: false }))}
        onPick={(row) => applySoPick(soPick.lineIdx, row)}
        emptyMessage={
          soPick.brokerMode === 'C'
            ? `No open SO for billed-to [${code || '—'}]. Choose the same party as on the order (e.g. AMAN KUMAR in sopnd).`
            : soPick.brokerMode === 'B'
              ? `No open SO for broker [${bCode || '—'}].`
              : undefined
        }
      />
      {createPortal(
        msg ? (
          <div
            className="sale-bill-save-toast-overlay"
            role="alert"
            aria-live="assertive"
            onClick={() => setMsg('')}
          >
            <div
              className="sale-bill-save-toast-card"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="sale-bill-save-toast-title"
            >
              <p id="sale-bill-save-toast-title" className="sale-bill-save-toast-text">
                {msg}
              </p>
              <button type="button" className="btn btn-primary sale-bill-save-toast-ok" onClick={() => setMsg('')}>
                OK
              </button>
            </div>
          </div>
        ) : null,
        document.body
      )}
      {saleReturn && returnPromptOpen
        ? createPortal(
            <div className="sale-bill-save-toast-overlay" role="presentation">
              <div
                className="sale-bill-save-toast-card sale-return-bill-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="sale-return-bill-title"
                onClick={(e) => e.stopPropagation()}
              >
                <h3 id="sale-return-bill-title" className="sale-return-bill-card__title">
                  Original sale bill
                </h3>
                <p className="sale-return-bill-card__hint">
                  After the party, enter bill date, bill no, and B type. Or pick a bill from the list.
                </p>
                <div className="sale-return-bill-card__fields">
                  <label>
                    Bill date
                    <input
                      type="date"
                      value={rbDateYmd}
                      onChange={(e) => setRbDateYmd(normalizeHtmlDateValue(e.target.value))}
                    />
                  </label>
                  <label>
                    Bill no
                    <input
                      value={rbNo}
                      onChange={(e) => setRbNo(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    />
                  </label>
                  <label>
                    B type
                    <input
                      value={rbType}
                      onChange={(e) => setRbType((e.target.value || 'N').slice(-1).toUpperCase())}
                    />
                  </label>
                </div>
                {returnPromptErr ? <p className="sale-return-bill-card__err">{returnPromptErr}</p> : null}
                <div className="sale-return-bill-card__list" role="listbox" aria-label="Sale bills for this party">
                  {returnSourceLoading ? <p>Loading sale bills…</p> : null}
                  {!returnSourceLoading && returnBillChoices.length === 0 ? (
                    <p>No retail or tax sale bill found for this party.</p>
                  ) : null}
                  {returnBillChoices.map((b) => (
                    <button
                      key={`${b.bill_no}-${b.bill_date}-${b.b_type}`}
                      type="button"
                      className="sale-return-bill-card__row"
                      onClick={() => {
                        setRbNo(b.bill_no);
                        setRbDateYmd(b.bill_date);
                        setRbType(b.b_type);
                        setReturnPromptErr('');
                      }}
                    >
                      <span>{b.bill_no}</span>
                      <span>{toDisplayDate(b.bill_date)}</span>
                      <span>{b.b_type}</span>
                      <span>TYPE {b.type}</span>
                    </button>
                  ))}
                </div>
                <div className="sale-return-bill-card__actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setReturnPromptOpen(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={returnSourceLoading}
                    onClick={() => void confirmReturnSourceBill()}
                  >
                    Use bill
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
      <MasterPartyCreateModal
        open={!!masterPartyModal}
        onClose={() => setMasterPartyModal(null)}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        compYear={Number(compYear) || 0}
        userName={userName}
        defaultSchedule={masterPartyModal?.schedule}
        lockSchedule={masterPartyModal?.editRow ? false : masterPartyModal?.lockSchedule !== false}
        editRow={masterPartyModal?.editRow || null}
        onCreated={handleMasterPartyCreated}
        onUpdated={handleMasterPartyUpdated}
      />
    </div>
  );
}
