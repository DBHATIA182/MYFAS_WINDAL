import React, { useEffect, useMemo, useState, useRef } from 'react';
import axios from 'axios';
import SaleBillPrintModal from '../components/SaleBillPrintModal';
import { toDisplayDate, toInputDateString, toOracleDate } from '../utils/dateFormat';
import { formatApiOrigin } from '../utils/apiLabel';
import SessionInfoLine, { SessionLineText } from '../components/SessionInfoLine';
import FasReportHeader from '../components/FasReportHeader';
import ReportHelpButton from '../components/ReportHelpButton';
import TrialBalanceSessionCard from '../components/TrialBalanceSessionCard';
import { filterCodeNameCityRows, SEARCH_NO_MATCH } from '../utils/masterSearchFilter';
import {
  fetchSaleBillBulkPayloads,
  bulkPrintSelectedSaleBills,
  bulkPdfSelectedSaleBills,
  bulkWhatsAppSelectedSaleBills,
} from '../utils/saleBillBulkActions';

/** Maps Oracle SALE.TYPE (1–9) to print/API letter bucket (same as sale list / Slide8). */
const SALE_LIST_NUMTYPE_TO_PRINT = {
  1: 'SL',
  2: 'CH',
  3: 'SL',
  4: 'SL',
  5: 'SL',
  6: 'SE',
  7: 'SL',
  8: 'CN',
  9: 'RC',
};

const SALE_BILL_PRINT_PTYPE_OPTIONS = [
  { value: '', label: 'Mixed — TYPE 1–9' },
  { value: '1', label: '1 — Retail invoice' },
  { value: '2', label: '2 — Consignment challan' },
  { value: '3', label: '3 — Tax invoice' },
  { value: '4', label: '4 — Goods return' },
  { value: '5', label: '5 — Goods return consignment' },
  { value: '6', label: '6 — Tax invoice others' },
  { value: '7', label: '7 — Debit note' },
  { value: '8', label: '8 — Credit note' },
  { value: '9', label: '9 — Reverse charge invoice' },
];

function saleBillRowKey(row, idx) {
  const typ = row.TYPE ?? row.type ?? '';
  const billNo = row.BILL_NO ?? row.bill_no ?? '';
  const bType = row.B_TYPE ?? row.b_type ?? '';
  const dt = toInputDateString(row.BILL_DATE ?? row.bill_date) ?? '';
  const key = `${typ}|${billNo}|${bType}|${dt}`;
  return key || `row-${idx}`;
}

function highlightMatch(text, q) {
  if (text == null) return null;
  const s = String(text);
  const query = q.trim();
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

const SBP_FIELD_FOCUS_ORDER = [
  'sbp-sdt',
  'sbp-edt',
  'sbp-sbno',
  'sbp-ebno',
  'sbp-saletype',
  'sbp-pagetype',
  'sbp-copyno',
  'sbp-b-type',
  'sbp-revchg',
  'sbp-print-gross-dane',
  'sbp-print-packing',
  'sbp-party-search',
  'sbp-broker-search',
];

function focusNextSbpField(currentId) {
  const idx = SBP_FIELD_FOCUS_ORDER.indexOf(currentId);
  if (idx === -1 || idx >= SBP_FIELD_FOCUS_ORDER.length - 1) return;
  document.getElementById(SBP_FIELD_FOCUS_ORDER[idx + 1])?.focus();
}

function SaleBillPrintFormShell({ className = '', header, footer = null, children }) {
  return (
    <div className={`slide slide-13 fas-tb-host${className ? ` ${className}` : ''}`}>
      <div className="fas-flow fas-tb-flow fas-tb-flow--form-app">
        <div className="fas-ledger-sticky-top">{header}</div>
        <div className="fas-flow-body fas-tb-body fas-tb-body--form-scroll">{children}</div>
        {footer ? <div className="fas-tb-form-footer-bar">{footer}</div> : null}
      </div>
    </div>
  );
}

export default function Slide13({ apiBase, formData, onPrev, onReset, viewMode = 'desktop' }) {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [billNoStart, setBillNoStart] = useState('');
  const [billNoEnd, setBillNoEnd] = useState('');
  const [salePtype, setSalePtype] = useState('');
  const [pageType, setPageType] = useState('1');
  const [copyNo, setCopyNo] = useState('0');
  const [bType, setBType] = useState('');
  const [revchg, setRevchg] = useState('');
  const [printGrossDane, setPrintGrossDane] = useState('N');
  const [printPacking, setPrintPacking] = useState('N');

  const [parties, setParties] = useState([]);
  const [brokers, setBrokers] = useState([]);
  const [lookupError, setLookupError] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [brokerSearch, setBrokerSearch] = useState('');
  const [partyHi, setPartyHi] = useState(0);
  const [brokerHi, setBrokerHi] = useState(0);
  const [selectedMcode, setSelectedMcode] = useState('');
  const [selectedBk, setSelectedBk] = useState('');

  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [showReport, setShowReport] = useState(false);

  const [billPrintOpen, setBillPrintOpen] = useState(false);
  const [billPrintParams, setBillPrintParams] = useState(null);
  const [selectedBillKeys, setSelectedBillKeys] = useState(() => new Set());
  const [printQueue, setPrintQueue] = useState([]);
  const [bulkPrinting, setBulkPrinting] = useState(false);
  const [bulkPrintTotal, setBulkPrintTotal] = useState(0);
  const [bulkPrintDone, setBulkPrintDone] = useState(0);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [bulkActionLabel, setBulkActionLabel] = useState('');
  const selectAllRef = useRef(null);

  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? '';
  const compYear = formData.comp_year ?? formData.COMP_YEAR ?? '';

  useEffect(() => {
    const sRaw = formData.comp_s_dt ?? formData.COMP_S_DT;
    const eRaw = formData.comp_e_dt ?? formData.COMP_E_DT;
    const s = toInputDateString(sRaw);
    const e = toInputDateString(eRaw);
    if (s) setStartDate(s);
    if (e) setEndDate(e);
  }, [formData.comp_s_dt, formData.comp_e_dt, formData.COMP_S_DT, formData.COMP_E_DT]);

  useEffect(() => {
    const load = async () => {
      if (!compCode || !compUid) return;
      setLookupError('');
      try {
        const params = { comp_code: compCode, comp_uid: compUid };
        const [pr, br] = await Promise.all([
          axios.get(`${apiBase}/api/salelist-parties`, { params, withCredentials: true, timeout: 120000 }),
          axios.get(`${apiBase}/api/salelist-brokers`, { params, withCredentials: true, timeout: 120000 }),
        ]);
        setParties(Array.isArray(pr.data) ? pr.data : []);
        setBrokers(Array.isArray(br.data) ? br.data : []);
      } catch (err) {
        console.error('Sale bill printing lookups:', err);
        const st = err.response?.status;
        setLookupError(
          st === 404
            ? `Parties/brokers routes missing on ${formatApiOrigin(apiBase)}. Run latest server.cjs.`
            : err.response?.data?.error || err.message || 'Request failed'
        );
      }
    };
    load();
  }, [apiBase, compCode, compUid]);

  const filteredParties = useMemo(
    () => filterCodeNameCityRows(parties, partySearch, 50),
    [parties, partySearch]
  );

  const filteredBrokers = useMemo(
    () => filterCodeNameCityRows(brokers, brokerSearch, 50),
    [brokers, brokerSearch]
  );

  useEffect(() => {
    setPartyHi(0);
  }, [partySearch]);
  useEffect(() => {
    setBrokerHi(0);
  }, [brokerSearch]);

  const safePartyHi = Math.min(partyHi, Math.max(0, filteredParties.length - 1));
  const safeBrokerHi = Math.min(brokerHi, Math.max(0, filteredBrokers.length - 1));
  const selectedPartyRow = parties.find((p) => String(p.CODE ?? p.code ?? '') === String(selectedMcode));
  const selectedBrokerRow = brokers.find((b) => String(b.CODE ?? b.code ?? '') === String(selectedBk));

  const printTypeForOracleNum = (num) => {
    if (!Number.isFinite(num)) return 'SL';
    return SALE_LIST_NUMTYPE_TO_PRINT[num] || 'SL';
  };

  const buildBillPrintParams = (row) => {
    const typ = row.TYPE ?? row.type;
    const billNoFromRow = row.BILL_NO ?? row.bill_no;
    const billDt = row.BILL_DATE ?? row.bill_date;
    const bTypeFromRow = row.B_TYPE ?? row.b_type ?? '';
    const ymd = toInputDateString(billDt);
    const oracleDt = toOracleDate(ymd);
    if (typ == null || typ === '' || billNoFromRow == null || !oracleDt) {
      if (!bulkPrinting) alert('Cannot open bill: missing type, bill no, or date.');
      return null;
    }
    const ptypeNum = typeof typ === 'number' ? typ : parseInt(String(typ ?? '').trim(), 10);
    const printType =
      Number.isFinite(ptypeNum) && ptypeNum >= 1 && ptypeNum <= 9 ? printTypeForOracleNum(ptypeNum) : String(typ).trim();

    return {
      type: printType,
      ...(Number.isFinite(ptypeNum) && ptypeNum >= 1 && ptypeNum <= 9 ? { oracleTypeNum: ptypeNum } : {}),
      billNo: String(billNoFromRow).trim(),
      bType: String(bTypeFromRow).trim(),
      oracleDt,
      compYear: String(compYear ?? '').trim(),
      printGrossDane: printGrossDane,
      printPacking: printPacking,
      pageType,
      copyNo,
      revchg: revchg || undefined,
      label: `Sale bill — ${typ} / ${billNoFromRow} / ${toDisplayDate(ymd)}`,
    };
  };

  const openSaleBill = (row, { previewOnly = true } = {}) => {
    const params = buildBillPrintParams(row);
    if (!params) return;
    if (previewOnly) {
      setBulkPrinting(false);
      setPrintQueue([]);
    }
    setBillPrintParams(params);
    setBillPrintOpen(true);
  };

  const toggleBillSelection = (key) => {
    setSelectedBillKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAllBills = () => {
    setSelectedBillKeys((prev) => {
      if (prev.size === rows.length) return new Set();
      return new Set(rows.map((row, idx) => saleBillRowKey(row, idx)));
    });
  };

  const startBulkPrint = (rowsToPrint) => {
    if (!rowsToPrint.length) {
      alert('Select at least one bill to print.');
      return;
    }
    if (!window.confirm(`Open ${rowsToPrint.length} bill(s) on screen for Print / Pdf / WhatsApp?`)) return;
    const [first, ...rest] = rowsToPrint;
    const params = buildBillPrintParams(first);
    if (!params) return;
    setBulkPrinting(true);
    setBulkPrintTotal(rowsToPrint.length);
    setBulkPrintDone(1);
    setPrintQueue(rest);
    setBillPrintParams(params);
    setBillPrintOpen(true);
  };

  const printSelectedBills = () => {
    const picked = rows.filter((row, idx) => selectedBillKeys.has(saleBillRowKey(row, idx)));
    startBulkPrint(picked);
  };

  const printAllBills = () => startBulkPrint(rows);

  const getSelectedBillRows = () =>
    rows.filter((row, idx) => selectedBillKeys.has(saleBillRowKey(row, idx)));

  const runBulkSelectedAction = async (action, pdfMode = 'single') => {
    const picked = getSelectedBillRows();
    if (!picked.length) {
      alert('Select at least one bill.');
      return;
    }
    const paramsList = picked.map((row) => buildBillPrintParams(row)).filter(Boolean);
    if (!paramsList.length) return;

    const actionLabel =
      action === 'print'
        ? 'Print'
        : action === 'pdf'
          ? pdfMode === 'separate'
            ? 'PDF (separate files)'
            : 'PDF (one file)'
          : pdfMode === 'separate'
            ? 'WhatsApp (separate)'
            : 'WhatsApp (one PDF)';

    if (!window.confirm(`${actionLabel} for ${paramsList.length} selected bill(s)?`)) return;

    setBulkActionBusy(true);
    setBulkActionLabel(`Loading 0/${paramsList.length}…`);
    try {
      const payloads = await fetchSaleBillBulkPayloads({
        apiBase,
        compCode,
        compUid,
        companyName: compName,
        billParamsList: paramsList,
        onProgress: (current, total) => setBulkActionLabel(`Loading ${current}/${total}…`),
      });
      setBulkActionLabel(actionLabel);
      const pdfProgress = (current, total) => setBulkActionLabel(`Building PDF ${current}/${total}…`);
      if (action === 'print') {
        await bulkPrintSelectedSaleBills(payloads, { companyName: compName });
      } else if (action === 'pdf') {
        await bulkPdfSelectedSaleBills(payloads, {
          mode: pdfMode,
          companyName: compName,
          onProgress: pdfProgress,
        });
      } else if (action === 'whatsapp') {
        await bulkWhatsAppSelectedSaleBills(payloads, {
          mode: pdfMode,
          companyName: compName,
          onProgress: pdfMode === 'single' ? pdfProgress : undefined,
        });
      }
    } catch (err) {
      alert(String(err?.response?.data?.error || err?.message || err || 'Bulk action failed'));
    } finally {
      setBulkActionBusy(false);
      setBulkActionLabel('');
    }
  };

  const handleBulkPrintAdvance = () => {
    setPrintQueue((prev) => {
      if (prev.length === 0) {
        setBulkPrinting(false);
        setBulkPrintTotal(0);
        setBulkPrintDone(0);
        setBillPrintOpen(false);
        setBillPrintParams(null);
        return [];
      }
      const [next, ...rest] = prev;
      const params = buildBillPrintParams(next);
      if (!params) {
        setBulkPrinting(false);
        setBulkPrintTotal(0);
        setBulkPrintDone(0);
        setBillPrintOpen(false);
        setBillPrintParams(null);
        return [];
      }
      setBulkPrintDone((n) => n + 1);
      setBillPrintParams(params);
      return rest;
    });
  };

  const allBillsSelected = rows.length > 0 && selectedBillKeys.size === rows.length;
  const someBillsSelected = selectedBillKeys.size > 0 && !allBillsSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someBillsSelected;
    }
  }, [someBillsSelected]);

  useEffect(() => {
    if (showReport && rows.length) {
      setSelectedBillKeys(new Set());
      setPrintQueue([]);
      setBulkPrinting(false);
      setBulkPrintTotal(0);
      setBulkPrintDone(0);
    }
  }, [showReport, rows]);

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!startDate || !endDate) {
      alert('Please set starting date and ending date.');
      return;
    }

    setLoading(true);
    try {
      const params = {
        comp_code: compCode,
        comp_uid: compUid,
        s_date: toOracleDate(startDate),
        e_date: toOracleDate(endDate),
      };
      if (salePtype.trim()) params.ptype = salePtype.trim();
      if (billNoStart.trim()) params.sb_no = billNoStart.trim();
      if (billNoEnd.trim()) params.eb_no = billNoEnd.trim();
      if (bType.trim()) params.b_type = bType.trim();
      if (selectedMcode.trim()) params.mcode = selectedMcode.trim();
      if (selectedBk.trim()) params.b_code = selectedBk.trim();
      if (revchg === 'Y' || revchg === 'N') params.revchg = revchg;

      const { data } = await axios.get(`${apiBase}/api/sale-bill-printing-list`, {
        params,
        withCredentials: true,
        timeout: 120000,
      });
      const list = Array.isArray(data) ? data : [];
      if (list.length === 0) {
        alert('No matching sale bills found. Widen dates or clear bill range / party / broker filters.');
        return;
      }
      setRows(list);
      setShowReport(true);
    } catch (error) {
      const msg = error.response?.data?.error || error.message || 'Request failed';
      alert('Error: ' + msg);
    } finally {
      setLoading(false);
    }
  };

  const handleFormKeyDown = (e) => {
    if (e.key !== 'Enter' || e.defaultPrevented) return;
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (target.id === 'sbp-party-search' || target.id === 'sbp-broker-search') return;

    e.preventDefault();
    focusNextSbpField(target.id);
  };

  const isDesktopView = viewMode === 'desktop';

  if (showReport && rows.length > 0) {
    return (
      <div className="slide slide-report slide-13-report">
        <SaleBillPrintModal
          open={billPrintOpen}
          onClose={() => {
            setBillPrintOpen(false);
            setBillPrintParams(null);
            setBulkPrinting(false);
            setPrintQueue([]);
            setBulkPrintTotal(0);
            setBulkPrintDone(0);
          }}
          apiBase={apiBase}
          compCode={compCode}
          compUid={compUid}
          billParams={billPrintParams}
          companyName={compName}
          bulkQueue={
            bulkPrinting && bulkPrintTotal > 0
              ? {
                  current: bulkPrintDone,
                  total: bulkPrintTotal,
                  hasNext: printQueue.length > 0,
                  onNext: handleBulkPrintAdvance,
                }
              : null
          }
        />
        <SessionInfoLine formData={formData} helpReportId="sale-bill-printing" />
        <div className="report-toolbar">
          <h2>Sale Bill Printing</h2>
          <div className="toolbar-actions">
            
            <button type="button" className="btn btn-toolbar-back" onClick={() => setShowReport(false)}>
              ← Back
            </button>
          </div>
        </div>

        <div className="report-info">
          <p>
            <strong>Dates</strong> {toDisplayDate(startDate)} – {toDisplayDate(endDate)}
            {billNoStart.trim() || billNoEnd.trim() ? (
              <>
                {' · '}
                <strong>Bill no</strong> {billNoStart.trim() || '—'} – {billNoEnd.trim() || '—'}
              </>
            ) : null}
            {' · '}
            <strong>SALETYPE</strong>{' '}
            {SALE_BILL_PRINT_PTYPE_OPTIONS.find((o) => o.value === salePtype)?.label ?? 'Mixed'}
            {' · '}
            <strong>PAGETYPE</strong> {pageType}
            {' · '}
            <strong>COPY NO</strong> {copyNo}
            {bType.trim() ? (
              <>
                {' · '}
                <strong>B type</strong> {bType.trim()}
              </>
            ) : null}
            {revchg ? (
              <>
                {' · '}
                <strong>REVCHG</strong> {revchg}
              </>
            ) : null}
            {' · '}
            <strong>Gross/Dane</strong> {printGrossDane} · <strong>Packing</strong> {printPacking}
          </p>
          <p>
            <SessionLineText formData={formData} />
            <br />
            Tick bills below. Use <strong>Print / Pdf / WhatsApp selected</strong> for one-go output, or <strong>Open selected</strong> to preview each bill on screen.
            {bulkPrinting ? (
              <>
                {' '}
                <strong>
                  Viewing {bulkPrintDone} of {bulkPrintTotal}
                </strong>
              </>
            ) : null}
          </p>
        </div>

        <div className="sbp-list-toolbar">
          <label className="sbp-list-toolbar__select">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allBillsSelected}
              onChange={toggleSelectAllBills}
              aria-label="Select all bills"
              disabled={bulkActionBusy}
            />
            <span>
              Select all ({selectedBillKeys.size}/{rows.length})
            </span>
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={printSelectedBills}
          >
            👁 Open selected ({selectedBillKeys.size})
          </button>
          <button type="button" className="btn btn-secondary" disabled={bulkPrinting || bulkActionBusy} onClick={printAllBills}>
            👁 Open all ({rows.length})
          </button>
        </div>

        <div className="sbp-list-toolbar sbp-list-toolbar--bulk-actions">
          <span className="sbp-list-toolbar__heading">Selected bills — one go</span>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={() => void runBulkSelectedAction('print')}
          >
            🖨 Print selected
          </button>
          <button
            type="button"
            className="btn btn-export"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={() => void runBulkSelectedAction('pdf', 'single')}
          >
            📄 Pdf — one file
          </button>
          <button
            type="button"
            className="btn btn-export"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={() => void runBulkSelectedAction('pdf', 'separate')}
          >
            📄 Pdf — separate
          </button>
          <button
            type="button"
            className="btn btn-whatsapp"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={() => void runBulkSelectedAction('whatsapp', 'single')}
          >
            💬 WhatsApp — one PDF
          </button>
          <button
            type="button"
            className="btn btn-whatsapp"
            disabled={selectedBillKeys.size === 0 || bulkPrinting || bulkActionBusy}
            onClick={() => void runBulkSelectedAction('whatsapp', 'separate')}
          >
            💬 WhatsApp — each bill
          </button>
          {bulkActionBusy ? <span className="sbp-bulk-action-status">{bulkActionLabel || 'Working…'}</span> : null}
        </div>

        <div className="report-display">
          <div className="table-responsive table-responsive--bill-ledger">
            <table className="report-table report-table--bill-ledger report-table--sale-print-list">
              <thead>
                <tr>
                  <th className="sbp-list-col-check" aria-label="Print">
                    <span className="sbp-list-col-check__label">Print</span>
                  </th>
                  <th>Type</th>
                  <th>Bill date</th>
                  <th>Bill no</th>
                  <th>B type</th>
                  <th>Code</th>
                  <th>Name</th>
                  <th>City</th>
                  <th className="text-right">Total tax</th>
                  <th className="text-right">Bill amt</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const rowKey = saleBillRowKey(row, idx);
                  const checked = selectedBillKeys.has(rowKey);
                  return (
                  <tr
                    key={rowKey}
                    className={`clickable-row${checked ? ' sbp-list-row--checked' : ''}`}
                    onClick={() => openSaleBill(row)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        openSaleBill(row);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                  >
                    <td className="sbp-list-col-check" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        aria-label={`Print bill ${row.BILL_NO ?? row.bill_no ?? idx + 1}`}
                        onChange={() => toggleBillSelection(rowKey)}
                      />
                    </td>
                    <td>{row.TYPE ?? row.type ?? '—'}</td>
                    <td>{toDisplayDate(toInputDateString(row.BILL_DATE ?? row.bill_date))}</td>
                    <td>{row.BILL_NO ?? row.bill_no ?? '—'}</td>
                    <td>{row.B_TYPE ?? row.b_type ?? '—'}</td>
                    <td>{row.CODE ?? row.code ?? '—'}</td>
                    <td>{row.NAME ?? row.name ?? '—'}</td>
                    <td>{row.CITY ?? row.city ?? '—'}</td>
                    <td className="text-right">
                      {(parseFloat(row.TOTAL_TAX ?? row.total_tax ?? 0) || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </td>
                    <td className="text-right">
                      {(parseFloat(row.BILL_AMT ?? row.bill_amt ?? 0) || 0).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                      })}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="button-group">
          <button type="button" className="btn btn-secondary" onClick={() => setShowReport(false)}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <SaleBillPrintFormShell
      className="fas-tb-host--form fas-sbp-host--form"
      footer={
        isDesktopView ? (
          <button
            type="button"
            className="fas-btn fas-btn-primary fas-tb-run-bottom"
            disabled={loading}
            onClick={() => void handleSubmit()}
          >
            {loading ? 'Loading…' : '▶ Show Bills'}
          </button>
        ) : null
      }
      header={
        <FasReportHeader
          title="Sale Bill Printing"
          onBack={onPrev}
          rightSlot={
            isDesktopView ? (
              <ReportHelpButton reportId="sale-bill-printing" />
            ) : (
              <button
                type="button"
                className="fas-report-header__run"
                disabled={loading}
                onClick={() => void handleSubmit()}
              >
                {loading ? 'Loading…' : '▶ Run'}
              </button>
            )
          }
        />
      }
    >
      <form
        id="sbp-params-form"
        onSubmit={handleSubmit}
        onKeyDown={handleFormKeyDown}
        className="fas-tb-form-shell fas-sbp-form-shell"
      >
        <TrialBalanceSessionCard compact formData={formData} helpReportId="sale-bill-printing" />

        {lookupError ? (
          <div className="form-api-error fas-sbp-form__lookup-error" role="alert">
            <strong>Lookups:</strong> {lookupError}
          </div>
        ) : null}

        <div className="fas-sbp-form__grid">
          <div className="fas-field-group">
            <div className="fas-field-label">From date</div>
            <div className="fas-field-input fas-tb-date-field">
              <span className="fas-field-icon" aria-hidden="true">
                📅
              </span>
              <input
                id="sbp-sdt"
                type="date"
                lang="en-GB"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="fas-field-group">
            <div className="fas-field-label">To date</div>
            <div className="fas-field-input fas-tb-date-field">
              <span className="fas-field-icon" aria-hidden="true">
                📅
              </span>
              <input
                id="sbp-edt"
                type="date"
                lang="en-GB"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="fas-field-group">
            <div className="fas-field-label">Start bill no</div>
            <div className="fas-field-input">
              <input
                id="sbp-sbno"
                type="text"
                inputMode="numeric"
                value={billNoStart}
                onChange={(e) => setBillNoStart(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>
          <div className="fas-field-group">
            <div className="fas-field-label">End bill no</div>
            <div className="fas-field-input">
              <input
                id="sbp-ebno"
                type="text"
                inputMode="numeric"
                value={billNoEnd}
                onChange={(e) => setBillNoEnd(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="fas-field-group">
            <div className="fas-field-label">SALETYPE</div>
            <div className="fas-field-input fas-select-wrap">
              <select id="sbp-saletype" value={salePtype} onChange={(e) => setSalePtype(e.target.value)}>
                {SALE_BILL_PRINT_PTYPE_OPTIONS.map((o) => (
                  <option key={o.value || 'mix'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="fas-field-group">
            <div className="fas-field-label">PAGETYPE</div>
            <div className="fas-field-input fas-select-wrap">
              <select
                id="sbp-pagetype"
                value={pageType}
                onChange={(e) => setPageType(e.target.value)}
                title="Fox: 1 = standard, 2 = line padding"
              >
                <option value="1">1 — Standard page</option>
                <option value="2">2 — Line padding</option>
              </select>
            </div>
          </div>

          <div className="fas-field-group">
            <div className="fas-field-label">COPY NO</div>
            <div className="fas-field-input fas-select-wrap">
              <select id="sbp-copyno" value={copyNo} onChange={(e) => setCopyNo(e.target.value)}>
                <option value="0">0 — All copies</option>
                <option value="1">1 — Original</option>
                <option value="2">2 — Duplicate</option>
                <option value="3">3 — Triplicate</option>
                <option value="4">4 — Quadruplicate</option>
              </select>
            </div>
          </div>
          <div className="fas-field-group">
            <div className="fas-field-label">BTYPE</div>
            <div className="fas-field-input">
              <input
                id="sbp-b-type"
                type="text"
                value={bType}
                onChange={(e) => setBType(e.target.value)}
                placeholder="Optional branch / godown"
              />
            </div>
          </div>

          <div className="fas-field-group">
            <div className="fas-field-label">REVCHG</div>
            <div className="fas-field-input fas-select-wrap">
              <select id="sbp-revchg" value={revchg} onChange={(e) => setRevchg(e.target.value)}>
                <option value="">— All</option>
                <option value="Y">Y — Reverse charge only</option>
                <option value="N">N — Exclude reverse charge</option>
              </select>
            </div>
          </div>
          <div className="fas-field-group">
            <div className="fas-field-label">Gross / Dane weight</div>
            <div className="fas-field-input fas-select-wrap">
              <select id="sbp-print-gross-dane" value={printGrossDane} onChange={(e) => setPrintGrossDane(e.target.value)}>
                <option value="N">No</option>
                <option value="Y">Yes</option>
              </select>
            </div>
          </div>

          <div className="fas-field-group">
            <div className="fas-field-label">Print packing</div>
            <div className="fas-field-input fas-select-wrap">
              <select id="sbp-print-packing" value={printPacking} onChange={(e) => setPrintPacking(e.target.value)}>
                <option value="N">No</option>
                <option value="Y">Yes</option>
              </select>
            </div>
          </div>

          <div className="fas-field-group fas-sbp-form__party">
            <div className="fas-field-label">Party code</div>
            <div className="fas-field-input">
              <input
                id="sbp-party-search"
                type="search"
                autoComplete="off"
                placeholder="Code, name, city…"
                value={partySearch}
                onChange={(e) => setPartySearch(e.target.value)}
                onKeyDown={(e) => {
                  if (selectedMcode) return;
                  const max = Math.max(0, filteredParties.length - 1);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (filteredParties.length === 0) return;
                    setPartyHi((h) => Math.min(max, h + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setPartyHi((h) => Math.max(0, h - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const r = filteredParties[safePartyHi];
                    if (r) {
                      setSelectedMcode(String(r.CODE ?? r.code ?? '').trim());
                      setPartySearch('');
                      focusNextSbpField('sbp-party-search');
                    } else {
                      focusNextSbpField('sbp-party-search');
                    }
                  }
                }}
              />
            </div>
            {selectedMcode ? (
              <p className="account-selected-hint">
                <strong>{selectedPartyRow?.NAME ?? '—'}</strong> (<code>{selectedMcode}</code>)
                <button
                  type="button"
                  className="btn-text-clear"
                  onClick={() => {
                    setSelectedMcode('');
                    setPartySearch('');
                  }}
                >
                  Clear
                </button>
              </p>
            ) : partySearch.trim() ? (
              <div className="account-search-results party-search-results" role="listbox">
                {filteredParties.length === 0 ? (
                  <div className="account-search-empty">{SEARCH_NO_MATCH}</div>
                ) : (
                  filteredParties.map((row, index) => {
                    const code = row.CODE ?? row.code;
                    const rowHi = safePartyHi === index;
                    return (
                      <button
                        key={String(code)}
                        type="button"
                        role="option"
                        className={`account-search-row party-search-row${rowHi ? ' is-highlight' : ''}`}
                        onMouseEnter={() => setPartyHi(index)}
                        onClick={() => {
                          setSelectedMcode(String(code).trim());
                          setPartySearch('');
                        }}
                      >
                        <span className="account-search-code">{highlightMatch(code, partySearch)}</span>
                        <span className="account-search-name">{highlightMatch(row.NAME ?? row.name, partySearch)}</span>
                        <span className="account-search-city">{row.CITY ?? row.city ?? '—'}</span>
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>

          <div className="fas-field-group fas-sbp-form__party">
            <div className="fas-field-label">Broker code</div>
            <div className="fas-field-input">
              <input
                id="sbp-broker-search"
                type="search"
                autoComplete="off"
                placeholder="Broker code, name…"
                value={brokerSearch}
                onChange={(e) => setBrokerSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (selectedBk) return;
                  const max = Math.max(0, filteredBrokers.length - 1);
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (filteredBrokers.length === 0) return;
                    setBrokerHi((h) => Math.min(max, h + 1));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setBrokerHi((h) => Math.max(0, h - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const r = filteredBrokers[safeBrokerHi];
                    if (r) {
                      setSelectedBk(String(r.CODE ?? r.code ?? '').trim());
                      setBrokerSearch('');
                    }
                  }
                }}
              />
            </div>
            {selectedBk ? (
              <p className="account-selected-hint">
                <strong>{selectedBrokerRow?.NAME ?? '—'}</strong> (<code>{selectedBk}</code>)
                <button
                  type="button"
                  className="btn-text-clear"
                  onClick={() => {
                    setSelectedBk('');
                    setBrokerSearch('');
                  }}
                >
                  Clear
                </button>
              </p>
            ) : brokerSearch.trim() ? (
              <div className="account-search-results party-search-results" role="listbox">
                {filteredBrokers.length === 0 ? (
                  <div className="account-search-empty">{SEARCH_NO_MATCH}</div>
                ) : (
                  filteredBrokers.map((row, index) => {
                    const code = row.CODE ?? row.code;
                    const rowHi = safeBrokerHi === index;
                    return (
                      <button
                        key={`b-${code}`}
                        type="button"
                        role="option"
                        className={`account-search-row party-search-row${rowHi ? ' is-highlight' : ''}`}
                        onMouseEnter={() => setBrokerHi(index)}
                        onClick={() => {
                          setSelectedBk(String(code).trim());
                          setBrokerSearch('');
                        }}
                      >
                        <span className="account-search-code">{highlightMatch(code, brokerSearch)}</span>
                        <span className="account-search-name">{highlightMatch(row.NAME ?? row.name, brokerSearch)}</span>
                        <span className="account-search-city">{row.CITY ?? row.city ?? '—'}</span>
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </SaleBillPrintFormShell>
  );
}
