import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import axios from 'axios';
import { formatLedgerDateDisplay } from '../utils/dateFormat';
import { rupeesToWords } from '../utils/rupeesInWords';
import {
  saleBillDocTitleFromVfpType,
  saleBillOracleTypeIsCreditNote,
  saleBillOriginalInvoiceRef,
  saleBillStatusUnitLabel,
  saleBillRateHeaderLabel,
  saleBillRateCalCaption,
  saleBillLineCal,
  saleBillWeightHeaderLabel,
} from '../utils/saleBillDocTitle';
import { signedQrCodeToDataUrl, dataUrlToObjectUrl } from '../utils/qrDataUrl';
import { buildReportHtml, generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';
import { showSaleBillLessBrokerage } from '../utils/saleBillBroker';
import { downloadExcelWorkbook } from '../utils/excelExport';
import { runWindalSaleBillPrint } from '../utils/windalBrowserPrint';
import {
  isSaleBillHindi,
  rupeesToWordsHindi,
  saleBillDocTitleLang,
  saleBillPartyNameLang,
  saleBillAddressLang,
  saleBillRateCalLang,
  saleBillRateHeaderLang,
  saleBillTaxNameLang,
  saleBillText,
  saleBillUnitLang,
  saleBillWeightHeaderLang,
} from '../utils/saleBillPrintLang';
import {
  rowFieldCI,
  rowFieldAny,
  saleBillEinvoiceText,
  stripLeadingRegistrationJunk,
  saleBillTaxPercentForHeader,
} from '../utils/rowFieldCI';

function signedQrRaw(row) {
  if (!row) return null;
  const preferKeys = [
    'SIGNED_QR_CODE',
    'signed_Qr_code',
    'signed_qr_code',
    'Signed_Qr_Code',
    'SIGNED_QR_code',
  ];
  for (const k of preferKeys) {
    const v = row[k];
    if (v == null || v === '') continue;
    if (typeof v === 'object' && v.type === 'Buffer' && Array.isArray(v.data)) return v;
    if (typeof v === 'string' && v.trim()) return v;
  }
  const ci = rowFieldCI(row, 'signed_qr_code');
  if (ci) return ci;
  for (const k of Object.keys(row)) {
    const kl = k.toLowerCase();
    if (kl.includes('hsn')) continue;
    if (
      (kl.includes('signed') && kl.includes('qr')) ||
      (kl.includes('einvoice') && kl.includes('qr')) ||
      (kl.includes('qr') && (kl.includes('code') || kl.includes('image') || kl.includes('sign')))
    ) {
      const val = row[k];
      if (val == null || val === '') continue;
      if (typeof val === 'object' && val.type === 'Buffer' && Array.isArray(val.data)) return val;
      if (String(val).trim() !== '') return val;
    }
  }
  return null;
}

function v(row, upper, lower) {
  if (!row) return '';
  const x = row[upper] ?? row[lower];
  return x != null && x !== '' ? String(x) : '';
}

function n(row, upper, lower) {
  const x = row?.[upper] ?? row?.[lower];
  if (x == null || x === '') return 0;
  const p = parseFloat(x);
  return Number.isNaN(p) ? 0 : p;
}

/** VFP: prefer RATE_QW when non-zero, else RATE. */
function effectiveSaleBillLineRate(row) {
  if (!row) return 0;
  const dr = row.DISPLAY_RATE ?? row.display_rate;
  if (dr != null && dr !== '') {
    const p = parseFloat(dr);
    if (!Number.isNaN(p)) return p;
  }
  const rq = n(row, 'RATE_QW', 'rate_qw');
  if (Math.abs(rq) > 0.000001) return rq;
  return n(row, 'RATE', 'rate');
}

function fmtAmt(val) {
  const x = parseFloat(val) || 0;
  return x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtQty(val) {
  const x = parseFloat(val);
  if (Number.isNaN(x)) return '0';
  return x.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

function printImageSrc(raw, apiBase = '') {
  if (raw == null || raw === '') return '';
  if (typeof raw === 'object' && raw.type === 'Buffer' && Array.isArray(raw.data)) {
    raw = btoa(String.fromCharCode(...raw.data));
  }
  const s = String(raw).trim();
  if (!s) return '';
  if (/^data:image\//i.test(s) || /^https?:\/\//i.test(s) || /^blob:/i.test(s)) return s;
  if (/^[A-Za-z0-9+/=\r\n]+$/.test(s) && s.length > 24) {
    const compact = s.replace(/\s+/g, '');
    return `data:image/png;base64,${compact}`;
  }
  if (/[./\\]/.test(s) || /\.(png|jpg|jpeg|webp|gif|bmp|svg)$/i.test(s)) {
    return `${apiBase || ''}/api/print-image?path=${encodeURIComponent(s)}`;
  }
  return '';
}

function cleanPrintText(raw) {
  if (raw == null) return '';
  const s = String(raw).trim();
  return s;
}

/** Sale bill particulars = item name + marka (marka appended only when present). */
function saleBillParticulars(row) {
  const name = v(row, 'ITEM_NAME', 'item_name');
  const marka = String(v(row, 'MARKA', 'marka') || '').trim();
  return marka && marka !== '.' ? `${name} ${marka}`.trim() : name;
}

function saleUnitLabelForPrint(row, showItemUnit) {
  if (showItemUnit) {
    const itemUnit = String(v(row, 'ITEM_UNIT', 'item_unit') || '').trim();
    if (itemUnit) return itemUnit;
  }
  const raw = String(v(row, 'STATUS', 'status') || '').trim().toUpperCase();
  if (raw.charAt(0) === 'H') return 'Thalis/Pkts.';
  const mapped = saleBillStatusUnitLabel(raw);
  return mapped || raw;
}

function saleBillItemRemark(row) {
  return String(v(row, 'ITEM_REM', 'item_rem') || '').trim();
}

function normalizeWhatsappDigits(raw) {
  if (raw == null || raw === '') return '';
  let d = String(raw).replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && /^[6-9]/.test(d)) return `91${d}`;
  return d;
}

export default function SaleBillPrintModal({
  open,
  onClose,
  apiBase,
  compCode,
  compUid,
  billParams,
  companyName = '',
  /** When other stacked UI (e.g. stock ledger panel) is open, raise above it. */
  backdropZIndex,
  /** Multi-bill queue from Sale Bill Printing list — preview each bill before Print / PDF / WhatsApp. */
  bulkQueue = null,
  /**
   * Sale Bill Printing: preview is already on screen. These buttons cover the whole opened set
   * (Print, PDF one, PDF separate, WhatsApp one, WhatsApp separate).
   */
  outputActions = null,
}) {
  const [header, setHeader] = useState(null);
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [mobilePdfPreview, setMobilePdfPreview] = useState(() => window.innerWidth <= 768);
  const [waMenuOpen, setWaMenuOpen] = useState(false);
  const [printLang, setPrintLang] = useState('en');
  const hi = isSaleBillHindi(printLang);
  const L = (english, hindi) => saleBillText(printLang, english, hindi);
  const waMenuRef = useRef(null);
  useEffect(() => {
    const onResize = () => setMobilePdfPreview(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /** Invalidates stale fetches so StrictMode / reopen never leaves loading stuck forever. */
  const billFetchGenRef = useRef(0);

  useEffect(() => {
    if (open) setPrintLang('en');
  }, [open]);

  useEffect(() => {
    if (!open || !billParams) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, billParams, onClose]);

  useEffect(() => {
    if (!open || !billParams || !compCode || !compUid) {
      setLoading(false);
      return;
    }
    const gen = ++billFetchGenRef.current;
    const abortCtl = new AbortController();
    setLoading(true);
    setErr('');
    setHeader(null);
    setLines([]);
    const headerParams = { comp_code: compCode, comp_uid: compUid };
    const cy = String(billParams.compYear ?? '').trim();
    if (cy) headerParams.comp_year = cy;

    const printReq = {
      comp_code: compCode,
      comp_uid: compUid,
      type: billParams.type ?? '',
      bill_no: billParams.billNo,
      b_type: billParams.bType,
      bill_date: billParams.oracleDt,
    };
    if (billParams.relaxBillDate) printReq.relax_bill_date = '1';
    const ots = String(billParams.oracleTypesCsv ?? '').trim();
    if (ots) printReq.oracle_types = ots;
    else if (billParams.oracleTypeNum != null && String(billParams.oracleTypeNum).trim() !== '')
      printReq.oracle_types = String(billParams.oracleTypeNum).trim();
    const manualFin = String(billParams.saleInvFinYear ?? '').trim();
    if (manualFin) printReq.fin_year = manualFin;
    if (cy) printReq.comp_year = cy;

    /** Sale-bill-print can run several Oracle probes; keep above worst-case server timeouts. */
    const reqOpts = { withCredentials: true, timeout: 420000, signal: abortCtl.signal };

    axios
      .get(`${apiBase}/api/compdet-print-header`, { params: headerParams, ...reqOpts })
      .then((hRes) => {
        if (gen !== billFetchGenRef.current) return;
        setHeader(hRes.data || null);
      })
      .catch(() => {
        if (gen !== billFetchGenRef.current) return;
        setHeader(null);
      });

    (async () => {
      try {
        const lRes = await axios.get(`${apiBase}/api/sale-bill-print`, { params: printReq, ...reqOpts });
        if (gen !== billFetchGenRef.current) return;
        setLines(Array.isArray(lRes.data) ? lRes.data : []);
      } catch (e) {
        if (gen !== billFetchGenRef.current) return;
        const ax = e && typeof e === 'object' ? e : {};
        const axCode = String(ax.code || '');
        const axMsg = String(ax.message || '');
        if (axCode === 'ERR_CANCELED' || ax.name === 'CanceledError' || axMsg.toLowerCase().includes('canceled')) {
          return;
        }
        setErr(ax.response?.data?.error || axMsg || 'Failed to load bill');
      } finally {
        if (gen === billFetchGenRef.current) setLoading(false);
      }
    })();

    return () => {
      billFetchGenRef.current += 1;
      abortCtl.abort();
    };
  }, [open, billParams, apiBase, compCode, compUid]);

  const first = lines[0];
  const irnNoDisp = first ? saleBillEinvoiceText(first, ['IRN_NO', 'irn_no']) : '';
  const ackNoDisp = first ? saleBillEinvoiceText(first, ['ACK_NO', 'ack_no']) : '';
  const ewayNoDisp = first ? saleBillEinvoiceText(first, ['EWAY_NO', 'eway_no']) : '';
  const hasEinvoiceRow = !!(irnNoDisp || ackNoDisp || ewayNoDisp);
  const totals = useMemo(() => {
    let sumAmt = 0;
    let sumTax = 0;
    let sumC = 0;
    let sumS = 0;
    let sumI = 0;
    let sumBk = 0;
    let sumDami = 0;
    for (const r of lines) {
      sumAmt += n(r, 'AMOUNT', 'amount');
      sumTax += n(r, 'TAXABLE', 'taxable');
      sumC += n(r, 'CGST_AMT', 'cgst_amt');
      sumS += n(r, 'SGST_AMT', 'sgst_amt');
      sumI += n(r, 'IGST_AMT', 'igst_amt');
      sumBk += n(r, 'BK_AMT', 'bk_amt');
      sumDami += n(r, 'DAMI', 'dami');
    }
    const freight = first ? n(first, 'FREIGHT', 'freight') : 0;
    const billAmt = first ? n(first, 'BILL_AMT', 'bill_amt') : 0;
    const labourBill = first ? n(first, 'LABOUR', 'labour') : 0;
    const insuranceBill = first ? n(first, 'INS', 'ins') : 0;
    const othExpBill = first ? n(first, 'OTH_EXP', 'oth_exp') : 0;
    const othNameBill = first ? rowFieldCI(first, 'oth_name') : '';
    const tdsAmt = first ? n(first, 'TDS_AMT', 'tds_amt') : 0;
    const tdsPerBill = first ? n(first, 'TDS_PER', 'tds_per') : 0;
    const tdsOnBill = first ? n(first, 'TDS_ON_AMT', 'tds_on_amt') : 0;
    const tcsAmt = first ? n(first, 'TCS_AMT', 'tcs_amt') : 0;
    const tcsPerBill = first ? n(first, 'TCS_PER', 'tcs_per') : 0;
    const disPerBill = first ? n(first, 'DIS_PER', 'dis_per') : 0;
    const labAmtBill = first ? n(first, 'LAB_AMT', 'lab_amt') : 0;
    const bardAmtBill = first ? n(first, 'BARD_AMT', 'bard_amt') : 0;
    const fgtAmtBill = first ? n(first, 'FGT_AMT', 'fgt_amt') : 0;
    const insAmtBill = first ? n(first, 'INS_AMT', 'ins_amt') : 0;
    const othAmtBill = first ? n(first, 'OTH_AMT', 'oth_amt') : 0;
    const expenseItems = first
      ? [
          {
            label: rowFieldCI(first, 'oth_exp_name1') || 'Other expense 1',
            amount: n(first, 'OTH_EXP1', 'oth_exp1'),
          },
          {
            label: rowFieldCI(first, 'oth_exp_name2') || 'Other expense 2',
            amount: n(first, 'OTH_EXP2', 'oth_exp2'),
          },
          {
            label: rowFieldCI(first, 'oth_exp_name3') || 'Other expense 3',
            amount: n(first, 'OTH_EXP3', 'oth_exp3'),
          },
          {
            label: rowFieldCI(first, 'oth_exp_name4') || 'Other expense 4',
            amount: n(first, 'OTH_EXP4', 'oth_exp4'),
          },
        ].filter((item) => Math.abs(item.amount) > 0.0001)
      : [];
    let disAmt = 0;
    let othExp5 = 0;
    for (const r of lines) {
      disAmt += n(r, 'DIS_AMT', 'dis_amt');
      othExp5 += n(r, 'OTH_EXP5', 'oth_exp5');
    }
    const netPayable = billAmt - tdsAmt;
    return {
      sumAmt,
      sumTax,
      sumC,
      sumS,
      sumI,
      sumBk,
      sumDami,
      freight,
      billAmt,
      labourBill,
      insuranceBill,
      othExpBill,
      othNameBill,
      tdsAmt,
      tdsPerBill,
      tdsOnBill,
      tcsAmt,
      tcsPerBill,
      disPerBill,
      labAmtBill,
      bardAmtBill,
      fgtAmtBill,
      insAmtBill,
      othAmtBill,
      disAmt,
      othExp5,
      expenseItems,
      netPayable,
    };
  }, [lines, first]);

  const saleTypeFromBillParams = useMemo(() => {
    if (!billParams?.type) return '';
    return String(billParams.type).trim().toUpperCase();
  }, [billParams]);

  const saleTypeFromFirstLine = useMemo(() => {
    if (!first) return '';
    const t = rowFieldCI(first, 'type');
    if (t) return String(t).trim().toUpperCase();
    const raw = first.TYPE ?? first.type;
    return raw != null && String(raw).trim() !== '' ? String(raw).trim().toUpperCase() : '';
  }, [first]);

  const oracleSaleTypeNum = useMemo(() => {
    const raw = first ? first.TYPE ?? first.type : null;
    const num = typeof raw === 'number' ? raw : parseInt(String(raw ?? '').trim(), 10);
    if (Number.isFinite(num) && num >= 1 && num <= 9) return num;
    const fromParams = parseInt(String(billParams?.oracleTypeNum ?? '').trim(), 10);
    if (Number.isFinite(fromParams) && fromParams >= 1 && fromParams <= 9) return fromParams;
    return null;
  }, [first, billParams?.oracleTypeNum]);

  const isCreditNoteSale =
    saleTypeFromBillParams === 'CN' ||
    saleTypeFromFirstLine === 'CN' ||
    saleBillOracleTypeIsCreditNote(oracleSaleTypeNum);

  const docTitle = useMemo(() => {
    const taxSum = totals.sumC + totals.sumS + totals.sumI;
    const vfp = saleBillDocTitleFromVfpType(oracleSaleTypeNum, {
      monO: billParams?.monO,
      billTaxSum: taxSum,
    });
    if (vfp) return vfp;
    if (isCreditNoteSale) return 'CREDIT NOTE';
    if (taxSum === 0) return 'BILL OF SUPPLY';
    return 'TAX INVOICE';
  }, [oracleSaleTypeNum, billParams?.monO, isCreditNoteSale, totals]);

  const isBillOfSupplyNoTax = useMemo(() => {
    const taxTotal = Math.abs(totals.sumC) + Math.abs(totals.sumS) + Math.abs(totals.sumI);
    if (taxTotal >= 0.0001) return false;
    return docTitle === 'BILL OF SUPPLY' || docTitle === 'CREDIT NOTE';
  }, [docTitle, totals]);

  /** Discount column in line grid only when bill has tax (CGST+SGST+IGST ≠ 0); if tax is zero, discount appears in summary only. */
  const showDiscountColumn = !isBillOfSupplyNoTax;
  const printGWeightFromAsk = String(billParams?.printGrossDane || '').trim().toUpperCase();
  const printPackingFromAsk = String(billParams?.printPacking || '').trim().toUpperCase();
  const printGWeightDefault =
    String(rowFieldCI(first || {}, 'print_g_weight') || rowFieldCI(first || {}, 'g_weight') || '')
      .trim()
      .toUpperCase() === 'Y';
  const printGWeight = printGWeightFromAsk === 'Y' ? true : printGWeightFromAsk === 'N' ? false : printGWeightDefault;
  const printPackingDefault = String(rowFieldCI(first || {}, 'print_packing') || '').trim().toUpperCase() === 'Y';
  const printPacking =
    printPackingFromAsk === 'Y' ? true : printPackingFromAsk === 'N' ? false : printPackingDefault || printGWeight;
  /** Weight and cal-1 rate headings follow COMPDET.AMT_CAL from the main DAL hub. 'K' → kg, otherwise qtl. */
  const compAmtCal = String(
    rowFieldCI(header || {}, 'g_amt_cal') ||
      rowFieldCI(header || {}, 'amt_cal') ||
      rowFieldCI(first || {}, 'g_amt_cal') ||
      ''
  )
    .trim()
    .toUpperCase();
  const gWeightHeader = saleBillWeightHeaderLang(saleBillWeightHeaderLabel(compAmtCal), printLang);
  const dWeightHeader = gWeightHeader;
  const rateHeader = saleBillRateHeaderLang(saleBillRateHeaderLabel(lines, compAmtCal), printLang);
  const rateCalMixed = lines.some((row) => saleBillLineCal(row) === 2) && lines.some((row) => saleBillLineCal(row) !== 2);
  /** COMPDET.ITEM_REM = 'Y' on the main DAL hub: print SALE.ITEM_REM under the item name and SALE.ITEM_UNIT in the unit column. */
  const printItemRem = [rowFieldCI(header || {}, 'g_item_rem'), rowFieldCI(header || {}, 'item_rem'), rowFieldCI(first || {}, 'g_item_rem')]
    .some((flag) => String(flag ?? '').trim().toUpperCase() === 'Y');

  const amountInWords = useMemo(() => {
    const amt = totals.netPayable != null ? totals.netPayable : totals.billAmt || totals.sumAmt || 0;
    return hi ? rupeesToWordsHindi(amt) : rupeesToWords(amt);
  }, [totals, hi]);

  const qrSourceRow = useMemo(() => {
    if (!lines.length) return null;
    const hit = lines.find((r) => signedQrRaw(r));
    return hit ?? lines[0];
  }, [lines]);

  const qrDataUrl = useMemo(() => signedQrCodeToDataUrl(signedQrRaw(qrSourceRow)), [qrSourceRow]);

  const [qrObjectUrl, setQrObjectUrl] = useState(null);
  useEffect(() => {
    let created = null;
    if (qrDataUrl && typeof qrDataUrl === 'string' && qrDataUrl.startsWith('data:image/')) {
      created = dataUrlToObjectUrl(qrDataUrl);
      if (created) setQrObjectUrl(created);
      else setQrObjectUrl(null);
    } else {
      setQrObjectUrl(null);
    }
    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [qrDataUrl]);

  const qrImgSrc = qrObjectUrl || qrDataUrl;

  const pdfData = useMemo(() => {
    if (!lines.length || !first) return null;
    return {
      lines,
      header,
      first,
      docTitle,
      totals,
      qrDataUrl,
    };
  }, [lines, header, first, docTitle, totals, qrDataUrl]);

  const compDisplayName = useMemo(() => {
    const h0 = header || {};
    const fromDet = rowFieldCI(h0, 'g_compname') || rowFieldCI(h0, 'comp_name');
    const fromForm = String(companyName || '').trim();
    return (fromDet || fromForm || 'Company').trim();
  }, [header, companyName]);

  const compNameFontRem = useMemo(() => {
    const nameLen = String(compDisplayName || '').length;
    const base = isBillOfSupplyNoTax ? 2.1 : 1.9;
    if (nameLen <= 22) return base;
    const reduced = base - (nameLen - 22) * 0.035;
    return Math.max(1.05, Math.round(reduced * 100) / 100);
  }, [compDisplayName, isBillOfSupplyNoTax]);

  const pdfMeta = useMemo(
    () => {
      const partyTel =
        (first ? rowFieldCI(first, 'tel_no_o') : '') ||
        (first ? rowFieldCI(first, 'tel_no') : '') ||
        (first ? rowFieldCI(first, 'mobile') : '') ||
        '';
      const dispatchTel =
        (first ? rowFieldCI(first, 'delv_tel_no_o') : '') ||
        (first ? rowFieldCI(first, 'god_tel_no_1') : '') ||
        (first ? rowFieldCI(first, 'god_tel_no_2') : '') ||
        '';
      const companyTel =
        rowFieldAny(header || {}, ['comp_tel1', 'comptel1', 'tel1', 'phone1']) ||
        rowFieldAny(header || {}, ['comp_tel2', 'comptel2', 'tel2', 'phone2']) ||
        '';
      const brokerTel =
        (first ? rowFieldCI(first, 'b_tel_no') : '') ||
        (first ? rowFieldCI(first, 'b_tel_no_o') : '') ||
        '';
      return {
        companyName: compDisplayName,
        apiBase,
        printGrossDane: billParams?.printGrossDane,
        printPacking: billParams?.printPacking,
        lang: printLang,
        invoiceNo: first
          ? isCreditNoteSale
            ? rowFieldCI(first, 'bill_no') || rowFieldCI(first, 'sale_inv_no') || 'bill'
            : rowFieldCI(first, 'sale_inv_no') || rowFieldCI(first, 'bill_no') || 'bill'
          : 'bill',
        /** WhatsApp share: default target = customer; broker via picker when both exist. */
        shareWhatsAppPhone: partyTel || brokerTel || dispatchTel || companyTel,
        /** Force wa.me direct chat so contact picker is skipped. */
        preferWhatsAppDirectToNumber: true,
        partyTel,
        brokerTel,
        dispatchTel,
      };
    },
    [apiBase, billParams?.printGrossDane, billParams?.printPacking, compDisplayName, first, header, isCreditNoteSale, printLang]
  );

  const whatsAppRecipients = useMemo(() => {
    if (!first) return [];
    const partyName = cleanPrintText(rowFieldCI(first, 'name')) || 'Customer';
    const brokerName = cleanPrintText(rowFieldCI(first, 'bk_name')) || 'Broker';
    const bCode = String(rowFieldCI(first, 'b_code') ?? '').trim();
    const partyDigits = normalizeWhatsappDigits(pdfMeta.partyTel || '');
    const brokerDigits = normalizeWhatsappDigits(pdfMeta.brokerTel || '');
    const list = [];
    if (partyDigits.length >= 10) {
      list.push({
        id: 'party',
        role: 'customer',
        label: partyName,
        digits: partyDigits,
        phoneRaw: pdfMeta.partyTel || partyDigits,
      });
    }
    if (bCode && brokerDigits.length >= 10) {
      if (!list.some((r) => r.digits === brokerDigits)) {
        list.push({
          id: 'broker',
          role: 'broker',
          label: brokerName,
          digits: brokerDigits,
          phoneRaw: pdfMeta.brokerTel || brokerDigits,
        });
      }
    }
    return list;
  }, [first, pdfMeta.partyTel, pdfMeta.brokerTel]);

  useEffect(() => {
    if (!waMenuOpen) return;
    const onDoc = (e) => {
      if (waMenuRef.current && !waMenuRef.current.contains(e.target)) setWaMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('touchstart', onDoc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('touchstart', onDoc);
    };
  }, [waMenuOpen]);

  useEffect(() => {
    if (!open) setWaMenuOpen(false);
  }, [open]);

  const handleDownloadPdf = useCallback(() => {
    if (!pdfData) return;
    generatePDF('sale-bill', pdfData, pdfMeta).catch((e) => alert(String(e?.message || e)));
  }, [pdfData, pdfMeta]);

  const handleDownloadExcel = useCallback(() => {
    if (!lines.length) return;
    try {
      const sheets = [{ name: 'Lines', data: lines }];
      if (header && typeof header === 'object' && Object.keys(header).length) {
        sheets.unshift({ name: 'Company', data: [header] });
      }
      downloadExcelWorkbook(sheets, `${compDisplayName}_SaleBill`);
    } catch (e) {
      alert(String(e?.message || e));
    }
  }, [lines, header, compDisplayName]);

  const handleBrowserPrint = useCallback(() => {
    if (!lines.length) return;
    runWindalSaleBillPrint();
  }, [lines.length]);

  const buildWhatsAppShareText = useCallback(() => {
    const refNo = first
      ? isCreditNoteSale
        ? rowFieldCI(first, 'bill_no') || '—'
        : rowFieldCI(first, 'sale_inv_no') || '—'
      : '—';
    const head = isCreditNoteSale ? 'Credit note — ' : 'Sale bill — ';
    return [head + refNo, compDisplayName, formatLedgerDateDisplay(first?.BILL_DATE ?? first?.bill_date)].join('\n');
  }, [first, compDisplayName, isCreditNoteSale]);

  const runWhatsAppShare = useCallback(
    async (recipient, opts = {}) => {
      if (!pdfData) return;
      const digits = recipient?.digits ? String(recipient.digits) : '';
      if (digits.length >= 10 && !opts.skipConfirm) {
        const who =
          recipient?.role === 'broker'
            ? `Broker ${recipient.label}`
            : recipient?.role === 'customer'
              ? `Customer ${recipient.label}`
              : recipient?.label || 'Contact';
        const proceed = window.confirm(`Attach the sale bill PDF in WhatsApp to ${who} (+${digits}). Continue?`);
        if (!proceed) return;
      } else if (!digits && !opts.skipConfirm) {
        const proceed = window.confirm('No bill phone found. Attach the sale bill PDF in WhatsApp?');
        if (!proceed) return;
      }
      const shareText = buildWhatsAppShareText();
      await sharePdfWithWhatsApp('sale-bill', pdfData, pdfMeta, shareText, {
        phoneDigits: recipient?.phoneRaw || recipient?.digits || '',
        skipPdfDownload: !!opts.skipPdfDownload,
      });
    },
    [pdfData, pdfMeta, buildWhatsAppShareText]
  );

  const handleShareWhatsAppBoth = useCallback(async () => {
    setWaMenuOpen(false);
    const customer = whatsAppRecipients.find((r) => r.id === 'party');
    const broker = whatsAppRecipients.find((r) => r.id === 'broker');
    if (!customer || !broker) return;
    try {
      await runWhatsAppShare(customer);
      const proceed = window.confirm(
        `Customer chat opened and PDF saved.\n\nAlso open WhatsApp for broker ${broker.label}? (+${broker.digits})`
      );
      if (!proceed) return;
      await runWhatsAppShare(broker, { skipConfirm: true, skipPdfDownload: true });
    } catch (e) {
      alert(String(e?.message || e));
    }
  }, [whatsAppRecipients, runWhatsAppShare]);

  const handleShareWhatsApp = useCallback(() => {
    if (!pdfData) return;
    if (whatsAppRecipients.length === 0) {
      runWhatsAppShare(null).catch((e) => alert(String(e?.message || e)));
      return;
    }
    if (whatsAppRecipients.length === 1) {
      runWhatsAppShare(whatsAppRecipients[0]).catch((e) => alert(String(e?.message || e)));
      return;
    }
    setWaMenuOpen((v) => !v);
  }, [pdfData, whatsAppRecipients, runWhatsAppShare]);

  const pickWhatsAppRecipient = useCallback(
    (recipient) => {
      setWaMenuOpen(false);
      runWhatsAppShare(recipient).catch((e) => alert(String(e?.message || e)));
    },
    [runWhatsAppShare]
  );

  const mobilePreviewHtml = useMemo(() => {
    if (!mobilePdfPreview || !pdfData) return '';
    const body = buildReportHtml('sale-bill', pdfData, pdfMeta);
    return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      html, body { margin: 0; padding: 0; background: #fff; }
      body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; }
      .report-doc { box-sizing: border-box; }
    </style>
  </head>
  <body>${body}</body>
</html>`;
  }, [mobilePdfPreview, pdfData, pdfMeta]);

  if (!open || !billParams) return null;

  const h = header || {};
  const compAdd1 = rowFieldAny(h, ['comp_add1', 'compadd1', 'address1']);
  const compAdd2 = rowFieldAny(h, ['comp_add2', 'compadd2', 'address2']);
  const compAdd3 = rowFieldAny(h, ['comp_add3', 'compadd3', 'address3']);
  const tel1 = rowFieldAny(h, ['comp_tel1', 'comptel1', 'tel1', 'phone1']);
  const tel2 = rowFieldAny(h, ['comp_tel2', 'comptel2', 'tel2', 'phone2']);
  const gstNo = rowFieldAny(h, ['gst_no', 'gstno', 'comp_gst', 'gstin']);
  const compPan = rowFieldAny(h, ['comp_pan', 'pan', 'company_pan']);
  /** Company FSSAI: compdet.fssai_no preferred; fallback comp_tin / iec_no; strip stray leading punctuation. */
  const companyFssai = stripLeadingRegistrationJunk(
    rowFieldAny(h, ['fssai_no']) || rowFieldAny(h, ['comp_tin', 'iec_no'])
  );
  const compLlpin = cleanPrintText(rowFieldAny(h, ['llpin']));
  const compCin = cleanPrintText(rowFieldAny(h, ['cin_no', 'CIN_NO', 'G_CIN_NO', 'g_cin_no']));
  const compMsme = stripLeadingRegistrationJunk(
    rowFieldAny(h, ['msme_no', 'MSME_no', 'MSME_NO', 'G_MSME_NO', 'g_msme_no'])
  );
  /** compdet.udyam_no (+ enriched G_UDYAM_NO): strip stray “-” prefix sometimes stored in Fox-era data */
  const compUdyam = stripLeadingRegistrationJunk(rowFieldAny(h, ['udyam_no', 'G_UDYAM_NO', 'g_udyam_no', 'udyam_reg_no']));
  const email = cleanPrintText(rowFieldAny(h, ['comp_email', 'G_EMAIL', 'g_email', 'email']));
  const website = cleanPrintText(rowFieldAny(h, ['website', 'web_site', 'comp_website', 'site', 'url']));
  const headingLines = [];
  if (compAdd1) headingLines.push(saleBillAddressLang(compAdd1, printLang));
  if (compAdd2) headingLines.push(saleBillAddressLang(compAdd2, printLang));
  if (compAdd3) headingLines.push(saleBillAddressLang(compAdd3, printLang));
  const phoneLine = [tel1, tel2].filter(Boolean).join(' ');
  if (phoneLine) headingLines.push(`${L('Tel', 'दूरभाष')}: ${phoneLine}`);
  const gstPanLine = [
    gstNo ? `${L('GST No', 'जीएसटी नं.')}: ${gstNo}` : '',
    compPan ? `${L('PAN', 'पैन')}: ${compPan}` : '',
  ]
    .filter(Boolean)
    .join('    |    ');
  if (gstPanLine) headingLines.push(gstPanLine);
  if (companyFssai) headingLines.push(`${L('Fssai No.', 'एफएसएसएआई नं.')}: ${companyFssai}`);
  if (compLlpin) headingLines.push(`${L('LLPIN', 'एलएलपीआईएन')}: ${compLlpin}`);
  if (compUdyam) headingLines.push(`${L('Udyam No.', 'उद्यम नं.')}: ${compUdyam}`);
  const tailHeadingLines = [];
  if (email) tailHeadingLines.push(`${L('Email', 'ईमेल')}: ${email}`);
  if (compCin) tailHeadingLines.push(`${L('CIN', 'सीआईएन')}: ${compCin}`);
  if (compMsme) tailHeadingLines.push(`${L('MSME No.', 'एमएसएमई नं.')}: ${compMsme}`);
  if (website) tailHeadingLines.push(`${L('Website', 'वेबसाइट')}: ${website}`);
  const maxHeadingLines = 8;
  const keepFromMain = Math.max(0, maxHeadingLines - tailHeadingLines.length);
  const mainHeadingLines = [...headingLines.slice(0, keepFromMain), ...tailHeadingLines].slice(0, maxHeadingLines);
  const bankAcNo = rowFieldAny(h, ['G_BANK_AC_NO', 'g_bank_ac_no', 'bank_ac_no', 'BANK_AC_NO']);
  const bankAcNo1 = rowFieldAny(h, ['G_BANK_AC_NO2', 'g_bank_ac_no2', 'bank_ac_no2', 'BANK_AC_NO2', 'bank_ac_no1', 'BANK_AC_NO1']);
  const truckNo = first ? v(first, 'TRUCK_NO', 'truck_no') : '';
  const tpt = first ? v(first, 'TPT', 'tpt') : '';
  const grNo = first ? v(first, 'GR_NO', 'gr_no') : '';
  const driver = first ? v(first, 'DRIVER', 'driver') : '';
  const detail = first ? v(first, 'DETAIL', 'detail') : '';
  const saleLogoSrc = printImageSrc(
    rowFieldCI(first || {}, 'sale_logo') || rowFieldCI(header || {}, 'sale_logo'),
    apiBase
  );
  const saleLogo2Src = printImageSrc(
    rowFieldCI(first || {}, 'sale_logo2') || rowFieldCI(header || {}, 'sale_logo2'),
    apiBase
  );
  const signatureImgSrc = printImageSrc(
    rowFieldCI(first || {}, 'signature_file') || rowFieldCI(header || {}, 'signature_file'),
    apiBase
  );
  /** Dispatch From: merged from SALE_B_TYPE where SALE.B_TYPE = GOD_B_TYPE (Fox G), PLANT fallback, GODOWN last — not gated on defvalue god_print_in_sale */
  const dispatchAdd1 = first ? rowFieldCI(first, 'god_add1') : '';
  const dispatchAdd2 = first ? rowFieldCI(first, 'god_add2') : '';
  const dispatchTel1 = first ? rowFieldCI(first, 'god_tel_no_1') : '';
  const dispatchTel2 = first ? rowFieldCI(first, 'god_tel_no_2') : '';
  const dispatchFssai = first ? rowFieldCI(first, 'god_fssai_no') : '';
  const dispatchGst = first ? rowFieldCI(first, 'god_gst_no') : '';
  const dispatchGodState = first ? rowFieldCI(first, 'god_state') : '';
  const terms = first
    ? ['cond1', 'cond2', 'cond3', 'cond4', 'cond5', 'cond6', 'cond7'].map((k) => rowFieldCI(first, k)).filter(Boolean)
    : [];
  const showDispatchBlock = !!(
    dispatchAdd1 ||
    dispatchAdd2 ||
    dispatchTel1 ||
    dispatchTel2 ||
    dispatchFssai ||
    dispatchGst ||
    dispatchGodState
  );
  const formatTaxLabel = (name, perRaw) => {
    const per = Number(perRaw);
    if (!Number.isFinite(per) || Math.abs(per) < 0.0001) return name;
    const clean = Number.isInteger(per) ? String(per) : per.toFixed(2).replace(/\.?0+$/, '');
    return `${name} (${clean}%)`;
  };
  const cgstLabel = formatTaxLabel(saleBillTaxNameLang('CGST', printLang), saleBillTaxPercentForHeader(lines, first, 'cgst_per'));
  const sgstLabel = formatTaxLabel(saleBillTaxNameLang('SGST', printLang), saleBillTaxPercentForHeader(lines, first, 'sgst_per'));
  const igstLabel = formatTaxLabel(saleBillTaxNameLang('IGST', printLang), saleBillTaxPercentForHeader(lines, first, 'igst_per'));
  const docTitleShow = saleBillDocTitleLang(docTitle, printLang);

  return (
    <div
      className="sale-bill-modal-backdrop sale-bill-print-backdrop"
      role="presentation"
      onClick={onClose}
      style={backdropZIndex != null ? { zIndex: backdropZIndex } : undefined}
    >
      <div
        className="sale-bill-modal sale-bill-print-modal"
        role="dialog"
        aria-labelledby="sale-bill-print-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sale-bill-modal-head no-print">
          <div className="sale-bill-modal-head__title-row">
            <h3 id="sale-bill-print-title">{billParams.label || 'Sale bill'}</h3>
            {bulkQueue ? (
              <span className="sale-bill-bulk-badge">
                Bill {bulkQueue.current} of {bulkQueue.total}
              </span>
            ) : null}
          </div>
          <div className="sale-bill-print-actions">
            <div className="sale-bill-lang-tabs" role="tablist" aria-label="Bill language">
              <button
                type="button"
                role="tab"
                aria-selected={!hi}
                className={`sale-bill-lang-tab${!hi ? ' is-active' : ''}`}
                onClick={() => setPrintLang('en')}
              >
                English
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={hi}
                className={`sale-bill-lang-tab${hi ? ' is-active' : ''}`}
                onClick={() => setPrintLang('hi')}
              >
                Hindi
              </button>
            </div>
            {outputActions ? (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={outputActions.busy || !outputActions.count}
                  onClick={() => outputActions.onAction('print', undefined, printLang)}
                >
                  Print
                </button>
                <button
                  type="button"
                  className="btn btn-export"
                  disabled={outputActions.busy || !outputActions.count}
                  onClick={() => outputActions.onAction('pdf', 'single', printLang)}
                >
                  PDF one
                </button>
                <button
                  type="button"
                  className="btn btn-export"
                  disabled={outputActions.busy || !outputActions.count}
                  onClick={() => outputActions.onAction('pdf', 'separate', printLang)}
                >
                  PDF separate
                </button>
                <button
                  type="button"
                  className="btn btn-whatsapp"
                  disabled={outputActions.busy || !outputActions.count}
                  onClick={() => outputActions.onAction('whatsapp', 'single', printLang)}
                >
                  WhatsApp one
                </button>
                <button
                  type="button"
                  className="btn btn-whatsapp"
                  disabled={outputActions.busy || !outputActions.count}
                  onClick={() => outputActions.onAction('whatsapp', 'separate', printLang)}
                >
                  WhatsApp separate
                </button>
              </>
            ) : (
              <>
            <button type="button" className="btn btn-secondary" disabled={!lines.length} onClick={handleBrowserPrint}>
              Print
            </button>
            <button
              type="button"
              className="btn btn-export"
              disabled={!pdfData}
              onClick={handleDownloadPdf}
            >
              Pdf
            </button>
            <button type="button" className="btn btn-excel" disabled={!lines.length} onClick={handleDownloadExcel}>
              📊 Excel
            </button>
            <div
              ref={waMenuRef}
              className={`sale-bill-wa-dropdown${waMenuOpen ? ' sale-bill-wa-dropdown--open' : ''}`}
            >
              <button
                type="button"
                className="btn btn-whatsapp"
                disabled={!pdfData}
                onClick={handleShareWhatsApp}
                aria-expanded={waMenuOpen}
                aria-haspopup={whatsAppRecipients.length > 1 ? 'menu' : undefined}
              >
                💬 WhatsApp
                {whatsAppRecipients.length > 1 ? <span className="sale-bill-wa-caret" aria-hidden> ▾</span> : null}
              </button>
              {waMenuOpen && whatsAppRecipients.length > 1 ? (
                <div className="sale-bill-wa-menu" role="menu">
                  {whatsAppRecipients.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      role="menuitem"
                      className="sale-bill-wa-menu-item"
                      onClick={() => pickWhatsAppRecipient(r)}
                    >
                      <span className="sale-bill-wa-menu-role">{r.role === 'broker' ? 'Broker' : 'Customer'}</span>
                      <span className="sale-bill-wa-menu-name">{r.label}</span>
                      <span className="sale-bill-wa-menu-tel">+{r.digits}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    role="menuitem"
                    className="sale-bill-wa-menu-item sale-bill-wa-menu-item--both"
                    onClick={() => handleShareWhatsAppBoth().catch((e) => alert(String(e?.message || e)))}
                  >
                    Both (customer, then broker)
                  </button>
                </div>
              ) : null}
            </div>
              </>
            )}
            <button type="button" className="sale-bill-modal-close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
          {outputActions?.busy ? (
            <div className="sale-bill-bulk-bar">
              <span className="sale-bill-bulk-bar__hint">{outputActions.label || 'Working…'}</span>
            </div>
          ) : null}
          {bulkQueue ? (
            <div className="sale-bill-bulk-bar">
              <span className="sale-bill-bulk-bar__hint">
                Preview on screen. Print, PDF one, PDF separate, WhatsApp one, and WhatsApp separate apply to all {bulkQueue.total} bills.
              </span>
              {bulkQueue.hasNext ? (
                <button
                  type="button"
                  className="btn btn-primary sale-bill-bulk-bar__next"
                  disabled={loading || !lines.length}
                  onClick={bulkQueue.onNext}
                >
                  Next bill → ({bulkQueue.current + 1}/{bulkQueue.total})
                </button>
              ) : (
                <span className="sale-bill-bulk-bar__done">Last bill in queue</span>
              )}
            </div>
          ) : null}
        </div>

        <div className="sale-bill-modal-body sale-bill-print-body">
          {loading ? <p className="sale-bill-modal-loading">Loading bill…</p> : null}
          {err ? (
            <p className="form-api-error" role="alert">
              {err}
            </p>
          ) : null}
          {!loading && !err && lines.length === 0 ? <p>No lines returned for this bill.</p> : null}

          {!loading && !err && lines.length > 0 ? (
            mobilePdfPreview ? (
              <iframe
                title="Sale bill mobile preview"
                className="sale-bill-mobile-pdf-preview"
                srcDoc={mobilePreviewHtml}
              />
            ) : (
            <div
              id="sale-bill-print-area"
              className={`sale-bill-print-doc${isBillOfSupplyNoTax ? ' sale-bill-print-doc--bill-of-supply' : ''}${hi ? ' sale-bill-print-doc--hi' : ''}`}
            >
              <div className="sale-bill-print-doc-banner">
                <div className={`sale-bill-print-logo${saleLogoSrc ? '' : ' sale-bill-print-logo--empty'}`}>
                  {saleLogoSrc ? <img src={saleLogoSrc} alt="Sale logo" /> : null}
                </div>
                <div className="sale-bill-print-banner-text">
                  <div className="sale-bill-print-doc-title">{docTitleShow}</div>
                  <div className="sale-bill-print-company">
                    {compDisplayName ? (
                      <div className="sale-bill-print-comp-name" style={{ fontSize: `${compNameFontRem}rem` }}>
                        {compDisplayName}
                      </div>
                    ) : null}
                    {mainHeadingLines.map((line, idx) => (
                      <div key={idx}>{line}</div>
                    ))}
                  </div>
                </div>
                <div className={`sale-bill-print-right-top${saleLogo2Src ? '' : ' sale-bill-print-right-top--empty'}`}>
                  {saleLogo2Src ? (
                    <div className="sale-bill-print-logo2 sale-bill-print-logo2--top">
                      <img src={saleLogo2Src} alt="Sale logo 2" />
                    </div>
                  ) : null}
                </div>
              </div>

              <div className={isCreditNoteSale ? 'sale-bill-print-inv-cn' : undefined}>
                <div className="sale-bill-print-inv-row">
                  {isCreditNoteSale ? (
                    <>
                      <span>
                        <strong>{L('Credit Note no.', 'क्रेडिट नोट नं.')}</strong> {rowFieldCI(first, 'bill_no') || '—'}
                      </span>
                      <span>
                        <strong>{L('Dated', 'दिनांक')}</strong> {formatLedgerDateDisplay(first.BILL_DATE ?? first.bill_date)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        <strong>{L('Invoice no.', 'खुदरा बिल नं.')}</strong> {rowFieldCI(first, 'sale_inv_no') || '—'}
                      </span>
                      <span>
                        <strong>{L('Dated', 'दिनांक')}</strong> {formatLedgerDateDisplay(first.BILL_DATE ?? first.bill_date)}
                      </span>
                    </>
                  )}
                </div>
                {isCreditNoteSale ? (
                  <div className="sale-bill-print-inv-row sale-bill-print-inv-cn-ref">
                    <span>
                      <strong>{L('Invoice no.', 'खुदरा बिल नं.')}</strong> {saleBillOriginalInvoiceRef(first).no || '—'}
                    </span>
                    <span>
                      <strong>{L('Type', 'प्रकार')}</strong> {saleBillOriginalInvoiceRef(first).type || '—'}
                    </span>
                    <span>
                      <strong>{L('Invoice date', 'खुदरा बिल दिनांक')}</strong>{' '}
                      {formatLedgerDateDisplay(saleBillOriginalInvoiceRef(first).date) || '—'}
                    </span>
                  </div>
                ) : null}
              </div>

              {hasEinvoiceRow ? (
                <div className="sale-bill-print-irn">
                  {irnNoDisp ? (
                    <div>{L('IRN', 'आईआरएन')}: {irnNoDisp}</div>
                  ) : null}
                  {ackNoDisp ? (
                    <div>{L('ACK', 'पावती')}: {ackNoDisp}</div>
                  ) : null}
                  {ewayNoDisp ? (
                    <div>{L('E-Way', 'ई-वे')}: {ewayNoDisp}</div>
                  ) : null}
                </div>
              ) : null}

              <div className={`sale-bill-print-two-col${showDispatchBlock ? ' sale-bill-print-three-col' : ''}`}>
                <div className="sale-bill-print-col">
                  <div className="sale-bill-print-col-h">{L('Buyer (billed to)', 'क्रेता (बिल प्राप्तकर्ता)')}</div>
                  <div className="sale-bill-party-name">{saleBillPartyNameLang(v(first, 'NAME', 'name'), printLang)}</div>
                  <div>{saleBillAddressLang(v(first, 'ADD1', 'add1'), printLang)}</div>
                  <div>{saleBillAddressLang(v(first, 'ADD2', 'add2'), printLang)}</div>
                  <div>{saleBillAddressLang(v(first, 'ADD3', 'add3'), printLang)}</div>
                  <div>{saleBillAddressLang(v(first, 'CITY', 'city'), printLang)}</div>
                  {v(first, 'TIN', 'tin') ? (
                    <div>{L('TIN', 'टिन')}: {v(first, 'TIN', 'tin')}</div>
                  ) : null}
                  {v(first, 'TEL_NO_O', 'tel_no_o') ? (
                    <div>{L('Tel', 'दूरभाष')}: {v(first, 'TEL_NO_O', 'tel_no_o')}</div>
                  ) : null}
                  {v(first, 'BILL_COND', 'bill_cond') ? (
                    <div className="sale-bill-print-bill-cond">{v(first, 'BILL_COND', 'bill_cond')}</div>
                  ) : null}
                  <div>{L('GST', 'जीएसटी')}: {v(first, 'GST_NO', 'gst_no')}</div>
                  <div>{L('PAN', 'पैन')}: {v(first, 'PAN', 'pan')}</div>
                </div>
                <div className="sale-bill-print-col">
                  <div className="sale-bill-print-col-h">{L('Shipped to', 'प्रेषित')}</div>
                  <div className="sale-bill-party-name">{saleBillPartyNameLang(v(first, 'DELV_NAME', 'delv_name'), printLang) || '—'}</div>
                  <div>{saleBillAddressLang(v(first, 'DELV_ADD1', 'delv_add1'), printLang) || '—'}</div>
                  <div>{saleBillAddressLang(v(first, 'DELV_ADD2', 'delv_add2'), printLang) || '—'}</div>
                  <div>{saleBillAddressLang(v(first, 'DELV_ADD3', 'delv_add3'), printLang) || ''}</div>
                  <div>{saleBillAddressLang(v(first, 'DELV_CITY', 'delv_city'), printLang) || '—'}</div>
                  {v(first, 'DELV_STATE', 'delv_state') ? (
                    <div>
                      {v(first, 'DELV_STATE_CODE', 'delv_state_code')
                        ? `${v(first, 'DELV_STATE_CODE', 'delv_state_code')} — `
                        : ''}
                      {saleBillAddressLang(v(first, 'DELV_STATE', 'delv_state'), printLang)}
                    </div>
                  ) : null}
                  {v(first, 'DELV_TEL_NO_O', 'delv_tel_no_o') ? (
                    <div>{L('Tel', 'दूरभाष')}: {v(first, 'DELV_TEL_NO_O', 'delv_tel_no_o')}</div>
                  ) : null}
                  {v(first, 'DELV_FSSAI_NO', 'delv_fssai_no') ? (
                    <div>{L('FSSAI', 'एफएसएसएआई')}: {v(first, 'DELV_FSSAI_NO', 'delv_fssai_no')}</div>
                  ) : null}
                  <div>{L('GST', 'जीएसटी')}: {v(first, 'DELV_GST_NO', 'delv_gst_no') || '—'}</div>
                  <div>{L('PAN', 'पैन')}: {v(first, 'DELV_PAN', 'delv_pan') || '—'}</div>
                </div>
                {showDispatchBlock ? (
                  <div className="sale-bill-print-col">
                    <div className="sale-bill-print-col-h">{L('Dispatch From', 'प्रेषण स्थान')}</div>
                    {dispatchAdd1 ? <div>{saleBillAddressLang(dispatchAdd1, printLang)}</div> : null}
                    {dispatchAdd2 ? <div>{saleBillAddressLang(dispatchAdd2, printLang)}</div> : null}
                    {dispatchGst ? <div>{L('GST No.', 'जीएसटी नं.')}: {dispatchGst}</div> : null}
                    {dispatchGodState ? <div>{L('State', 'राज्य')}: {saleBillAddressLang(dispatchGodState, printLang)}</div> : null}
                    {dispatchTel1 || dispatchTel2 ? (
                      <div>
                        {L('Tel', 'दूरभाष')}: {[dispatchTel1, dispatchTel2].filter(Boolean).join(', ')}
                      </div>
                    ) : null}
                    {dispatchFssai ? <div>{L('Fssai No.', 'एफएसएसएआई नं.')}: {dispatchFssai}</div> : null}
                  </div>
                ) : null}
              </div>

              <div className="sale-bill-print-broker">
                <strong>{L('Broker', 'दलाल')}:</strong>{' '}
                {[
                  saleBillPartyNameLang(v(first, 'BK_NAME', 'bk_name'), printLang),
                  v(first, 'B_CODE', 'b_code') || v(first, 'BK_CODE', 'bk_code'),
                  v(first, 'B_TEL_NO', 'b_tel_no') ? `${L('Tel', 'दूरभाष')} ${v(first, 'B_TEL_NO', 'b_tel_no')}` : '',
                ]
                  .filter(Boolean)
                  .join(' — ') || '—'}
              </div>

              <table className="sale-bill-print-table">
                <thead>
                  <tr>
                    <th style={{ width: 40, whiteSpace: 'nowrap' }}>{L('Sno', 'क्र.')}</th>
                    <th>{L('Particulars', 'विवरण')}</th>
                    {printPacking ? <th style={{ width: 54, whiteSpace: 'nowrap' }}>{L('Packing', 'पैकिंग')}</th> : null}
                    <th style={{ width: 76, whiteSpace: 'nowrap' }}>{L('Hsn Code', 'एचएसएन कोड')}</th>
                    <th style={{ width: 72, whiteSpace: 'nowrap' }}>{L('Unit', 'इकाई')}</th>
                    <th className="num">{L('Qty', 'मात्रा')}</th>
                    {printGWeight ? (
                      <th className="num">
                        {L('G.Weight', 'कुल वजन')}
                        <br />
                        <small>{gWeightHeader}</small>
                      </th>
                    ) : null}
                    {printGWeight ? (
                      <th className="num">
                        {L('Dane', 'दाने')}
                        <br />
                        <small>{dWeightHeader}</small>
                      </th>
                    ) : null}
                    <th className="num">
                      {L('Weight', 'वजन')}
                      <br />
                      <small>{gWeightHeader}</small>
                    </th>
                    <th className="num">
                      {L('Rate', 'दर')}
                      <br />
                      <small>{rateHeader}</small>
                    </th>
                    <th className="num">
                      {L('Amount', 'राशि')}
                      <br />
                      <small>{L('In Rs.', 'रु. में')}</small>
                    </th>
                    {showDiscountColumn ? (
                      <th className="num">
                        {L('Discount', 'छूट')}
                        <br />
                        <small>{L('In Rs.', 'रु. में')}</small>
                      </th>
                    ) : null}
                    {!isBillOfSupplyNoTax ? (
                      <th className="num">
                        {L('Taxable', 'कर योग्य')}
                        <br />
                        <small>{L('In Rs.', 'रु. में')}</small>
                      </th>
                    ) : null}
                    {!isBillOfSupplyNoTax ? (
                      <th className="num">
                        {cgstLabel}
                        <br />
                        <small>{L('In Rs.', 'रु. में')}</small>
                      </th>
                    ) : null}
                    {!isBillOfSupplyNoTax ? (
                      <th className="num">
                        {sgstLabel}
                        <br />
                        <small>{L('In Rs.', 'रु. में')}</small>
                      </th>
                    ) : null}
                    {!isBillOfSupplyNoTax ? (
                      <th className="num">
                        {igstLabel}
                        <br />
                        <small>{L('In Rs.', 'रु. में')}</small>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {lines.map((row, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>
                        <div>{saleBillParticulars(row)}</div>
                        {printItemRem && saleBillItemRemark(row) ? (
                          <div className="sale-bill-print-item-rem">{saleBillItemRemark(row)}</div>
                        ) : null}
                      </td>
                      {printPacking ? <td>{String(v(row, 'PACKING', 'packing') || '').slice(0, 3)}</td> : null}
                      <td>{String(v(row, 'HSN_CODE', 'hsn_code') || '').slice(0, 8)}</td>
                      <td>{saleBillUnitLang(saleUnitLabelForPrint(row, printItemRem), printLang)}</td>
                      <td className="num">{fmtQty(row.QNTY ?? row.qnty)}</td>
                      {printGWeight ? <td className="num">{fmtQty(row.G_WEIGHT ?? row.g_weight)}</td> : null}
                      {printGWeight ? <td className="num">{fmtQty(row.D_WEIGHT ?? row.d_weight)}</td> : null}
                      <td className="num">{fmtQty(row.WEIGHT ?? row.weight)}</td>
                      <td className="num">
                        {fmtAmt(effectiveSaleBillLineRate(row))}
                        {rateCalMixed ? (
                          <div className="sale-bill-print-rate-cal">
                            {saleBillRateCalLang(saleBillRateCalCaption(row, compAmtCal), printLang)}
                          </div>
                        ) : null}
                      </td>
                      <td className="num">{fmtAmt(row.AMOUNT ?? row.amount)}</td>
                      {showDiscountColumn ? <td className="num">{fmtAmt(row.DIS_AMT ?? row.dis_amt)}</td> : null}
                      {!isBillOfSupplyNoTax ? <td className="num">{fmtAmt(row.TAXABLE ?? row.taxable)}</td> : null}
                      {!isBillOfSupplyNoTax ? <td className="num">{fmtAmt(row.CGST_AMT ?? row.cgst_amt)}</td> : null}
                      {!isBillOfSupplyNoTax ? <td className="num">{fmtAmt(row.SGST_AMT ?? row.sgst_amt)}</td> : null}
                      {!isBillOfSupplyNoTax ? <td className="num">{fmtAmt(row.IGST_AMT ?? row.igst_amt)}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="sale-bill-print-sum-section">
                <div className={`sale-bill-print-sum-side sale-bill-print-sum-side--left${qrImgSrc ? '' : ' sale-bill-print-sum-side--empty'}`}>
                  {qrImgSrc ? (
                    <div className="sale-bill-print-qr sale-bill-print-qr--totals">
                      <img src={qrImgSrc} alt="Signed invoice QR" />
                    </div>
                  ) : null}
                </div>
                <div className="sale-bill-print-sum-block">
                  <table className="sale-bill-print-totals">
                    <tbody>
                      <tr>
                        <td>{L('Total amount', 'कुल राशि')}</td>
                        <td className="num">{fmtAmt(totals.sumAmt)}</td>
                      </tr>
                      {showSaleBillLessBrokerage(first, totals) ? (
                        <tr>
                          <td>{L('Less brokerage', 'घटा दलाली')}</td>
                          <td className="num">{fmtAmt(totals.sumBk)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.sumDami) > 0.0001 ? (
                        <tr>
                          <td>{L('Dami', 'दामी')}</td>
                          <td className="num">{fmtAmt(totals.sumDami)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.disAmt) > 0.0001 ? (
                        <tr>
                          <td>
                            {L('Discount', 'छूट')}
                            {Math.abs(totals.disPerBill) > 0.0001 ? ` @ ${fmtAmt(totals.disPerBill)}%` : ''}
                          </td>
                          <td className="num">{fmtAmt(totals.disAmt)}</td>
                        </tr>
                      ) : null}
                      {!isBillOfSupplyNoTax && Math.abs(totals.sumTax) > 0.0001 ? (
                        <tr>
                          <td>{L('Total taxable', 'कुल कर योग्य')}</td>
                          <td className="num">{fmtAmt(totals.sumTax)}</td>
                        </tr>
                      ) : null}
                      {!isBillOfSupplyNoTax && Math.abs(totals.sumC) > 0.0001 ? (
                        <tr>
                          <td>{cgstLabel}</td>
                          <td className="num">{fmtAmt(totals.sumC)}</td>
                        </tr>
                      ) : null}
                      {!isBillOfSupplyNoTax && Math.abs(totals.sumS) > 0.0001 ? (
                        <tr>
                          <td>{sgstLabel}</td>
                          <td className="num">{fmtAmt(totals.sumS)}</td>
                        </tr>
                      ) : null}
                      {!isBillOfSupplyNoTax && Math.abs(totals.sumI) > 0.0001 ? (
                        <tr>
                          <td>{igstLabel}</td>
                          <td className="num">{fmtAmt(totals.sumI)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.freight) > 0.0001 ? (
                        <tr>
                          <td>{L('Freight', 'भाड़ा')}</td>
                          <td className="num">{fmtAmt(totals.freight)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.labourBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Labour', 'मजदूरी')}</td>
                          <td className="num">{fmtAmt(totals.labourBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.insuranceBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Insurance', 'बीमा')}</td>
                          <td className="num">{fmtAmt(totals.insuranceBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.othExpBill) > 0.0001 ? (
                        <tr>
                          <td>{totals.othNameBill || L('Other expense', 'अन्य व्यय')}</td>
                          <td className="num">{fmtAmt(totals.othExpBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.labAmtBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Lab amount', 'मजदूरी राशि')}</td>
                          <td className="num">{fmtAmt(totals.labAmtBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.bardAmtBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Bardana', 'बारदाना')}</td>
                          <td className="num">{fmtAmt(totals.bardAmtBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.fgtAmtBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Freight (FGT)', 'भाड़ा')}</td>
                          <td className="num">{fmtAmt(totals.fgtAmtBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.insAmtBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Insurance (alloc.)', 'बीमा (आवंटित)')}</td>
                          <td className="num">{fmtAmt(totals.insAmtBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.othAmtBill) > 0.0001 ? (
                        <tr>
                          <td>{L('Other charges', 'अन्य शुल्क')}</td>
                          <td className="num">{fmtAmt(totals.othAmtBill)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.tcsAmt) > 0.0001 ? (
                        <tr>
                          <td>
                            {L('TCS', 'टीसीएस')}
                            {Math.abs(totals.tcsPerBill) > 0.0001 ? ` @ ${fmtAmt(totals.tcsPerBill)}%` : ''}
                          </td>
                          <td className="num">{fmtAmt(totals.tcsAmt)}</td>
                        </tr>
                      ) : null}
                      {totals.expenseItems.map((item, idx) => (
                        <tr key={idx}>
                          <td>{item.label}</td>
                          <td className="num">{fmtAmt(item.amount)}</td>
                        </tr>
                      ))}
                      {Math.abs(totals.othExp5) > 0.0001 ? (
                        <tr>
                          <td>{L('Round off', 'राउंड ऑफ')}</td>
                          <td className="num">{fmtAmt(totals.othExp5)}</td>
                        </tr>
                      ) : null}
                      <tr>
                        <td>
                          <strong>{L('Net amount', 'शुद्ध राशि')}</strong>
                        </td>
                        <td className="num">
                          <strong>{fmtAmt(totals.billAmt)}</strong>
                        </td>
                      </tr>
                      {Math.abs(totals.tdsAmt) > 0.0001 ? (
                        <tr>
                          <td>
                            {L('Less TDS', 'घटा टीडीएस')}
                            {Math.abs(totals.tdsPerBill) > 0.0001 ? ` @ ${fmtAmt(totals.tdsPerBill)}%` : ''}
                            {Math.abs(totals.tdsOnBill) > 0.0001 ? ` ${L('on', 'पर')} ${fmtAmt(totals.tdsOnBill)}` : ''}
                          </td>
                          <td className="num">{fmtAmt(totals.tdsAmt)}</td>
                        </tr>
                      ) : null}
                      {Math.abs(totals.tdsAmt) > 0.0001 ? (
                        <tr>
                          <td>
                            <strong>{L('Net amount payable', 'देय शुद्ध राशि')}</strong>
                          </td>
                          <td className="num">
                            <strong>{fmtAmt(totals.netPayable)}</strong>
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                  <div className="sale-bill-print-net-words-row">
                    <div className="sale-bill-print-words-inline">
                      <strong>{L('Rs in words:', 'रुपये शब्दों में:')}</strong> {amountInWords}
                    </div>
                    <div className="sale-bill-print-net-amount">
                      <div>
                        <strong>{L('Net amount payable', 'देय शुद्ध राशि')}</strong>
                      </div>
                      <div className="num sale-bill-print-net-figure">
                        <strong>{fmtAmt(totals.netPayable)}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {bankAcNo || bankAcNo1 ? (
                <div className="sale-bill-print-bank">
                  {bankAcNo ? <div>{bankAcNo}</div> : null}
                  {bankAcNo1 ? <div>{bankAcNo1}</div> : null}
                </div>
              ) : null}

              {truckNo || tpt || grNo || driver || detail ? (
                <div className="sale-bill-print-transport">
                  {truckNo ? (
                    <span className="sale-bill-print-transport-item">
                      <strong>{L('Truck no.:', 'ट्रक नं.:')}</strong> {truckNo}
                    </span>
                  ) : null}
                  {tpt ? (
                    <span className="sale-bill-print-transport-item">
                      <strong>{L('Tpt:', 'परिवहन:')}</strong> {tpt}
                    </span>
                  ) : null}
                  {driver ? (
                    <span className="sale-bill-print-transport-item">
                      <strong>{L('Driver:', 'चालक:')}</strong> {driver}
                    </span>
                  ) : null}
                  {grNo ? (
                    <span className="sale-bill-print-transport-item">
                      <strong>{L('GR no.:', 'जीआर नं.:')}</strong> {grNo}
                    </span>
                  ) : null}
                  {detail ? (
                    <div className="sale-bill-print-transport-detail">
                      <strong>{L('Remarks:', 'टिप्पणी:')}</strong> {detail}
                    </div>
                  ) : null}
                </div>
              ) : null}

              <hr className="sale-bill-print-footer-rule" />

              <div className="sale-bill-print-bottom-row">
                {terms.length > 0 ? (
                  <div className="sale-bill-print-terms">
                    <div className="sale-bill-print-col-h">{L('Terms & Conditions:', 'नियम एवं शर्तें:')}</div>
                    {terms.map((term, idx) => (
                      <div key={idx}>{term}</div>
                    ))}
                  </div>
                ) : (
                  <div />
                )}
                <div className="sale-bill-print-sign">
                  <div>{L('For', 'कृते')} {compDisplayName}</div>
                  <div className="sale-bill-print-sign-stamp-gap" aria-hidden="true" />
                  {signatureImgSrc ? (
                    <div className="sale-bill-print-signature">
                      <img src={signatureImgSrc} alt="Authorised signature" />
                    </div>
                  ) : null}
                  <div className="sale-bill-print-auth">{L('Authorised signatory', 'अधिकृत हस्ताक्षरकर्ता')}</div>
                </div>
              </div>
            </div>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
