import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import ReportTable from '../components/ReportTable';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';
import { downloadExcelRows } from '../utils/excelExport';
import { toInputDateString, toOracleDate, toDisplayDate, getCurBal, formatCurBal } from '../utils/dateFormat';
import SessionInfoLine from '../components/SessionInfoLine';
import SaleBillPrintModal from '../components/SaleBillPrintModal';
import PurchaseBillPrintModal from '../components/PurchaseBillPrintModal';
import { formatLedgerVoucherApiError } from '../utils/apiLabel';
import VoiceSearchButton from '../components/VoiceSearchButton';
import { filterCodeNameCityRowsSmart, SEARCH_NO_MATCH, SEARCH_TYPE_HINT } from '../utils/masterSearchFilter';
import { applyVoicePartyBrokerSearch } from '../utils/voiceSearchApply';
import {
  advanceReportFormOnEnter,
  focusNextReportField,
  handleReportDateEnter,
} from '../utils/reportFormFocus';

const DEFAULT_HISTORY_START_DATE = '2001-04-01';

/** Party caption: name (code) · city · Tel: … (omit empty city/tel). */
function formatBillLedgerPartyCaption(row, code) {
  const name = String(row?.NAME ?? row?.name ?? '').trim();
  const c = String(code ?? '').trim();
  const city = String(row?.CITY ?? row?.city ?? '').trim();
  const tel = String(row?.TEL_NO_O ?? row?.tel_no_o ?? '').trim();
  const head = c ? `${name || 'Party'} (${c})` : name || 'Party';
  const bits = [head];
  if (city) bits.push(city);
  if (tel) bits.push(`Tel: ${tel}`);
  return bits.join(' · ');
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

export default function Slide6({ apiBase, onPrev, onReset, formData }) {
  const [parties, setParties] = useState([]);
  const [selectedCode, setSelectedCode] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [mco, setMco] = useState('A');
  const [billStart, setBillStart] = useState('');
  const [billEnd, setBillEnd] = useState('');
  const [payEndDate, setPayEndDate] = useState('');
  const [requireInterest, setRequireInterest] = useState('Y');
  const [interestAsOf, setInterestAsOf] = useState('');
  const [intGsDays, setIntGsDays] = useState('0');
  const [intGedDays, setIntGedDays] = useState('30');
  const [intGroupCd, setIntGroupCd] = useState('0');
  const [intBombayDhara, setIntBombayDhara] = useState('0');
  const [reportData, setReportData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const formRef = useRef(null);
  const partySearchInputRef = useRef(null);
  const billStartInputRef = useRef(null);
  const customerLedgerDrillRanRef = useRef(null);
  const [listHighlight, setListHighlight] = useState(0);
  const [billPrintOpen, setBillPrintOpen] = useState(false);
  const [billPrintParams, setBillPrintParams] = useState(null);
  const [purchasePrintOpen, setPurchasePrintOpen] = useState(false);
  const [purchasePrintParams, setPurchasePrintParams] = useState(null);
  const [voucherRows, setVoucherRows] = useState(null);
  const [voucherTitle, setVoucherTitle] = useState('');
  const [voucherLoading, setVoucherLoading] = useState(false);

  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? '';
  const compYear = formData.comp_year ?? formData.COMP_YEAR ?? '';
  const isSupplierLedger = String(formData.reportType || '').toLowerCase() === 'supplier-ledger';
  const ledgerKind = isSupplierLedger ? 'supplier' : 'customer';
  const ledgerTitle = isSupplierLedger ? 'SupplierLedger' : 'CustomerLedger';
  const ledgerHeading = isSupplierLedger ? 'Supplier ledger' : 'Customer ledger';
  const showPartyBal = !isSupplierLedger;
  const openedFromOverdue =
    formData.customerLedgerDrilldown?.returnReport === 'overdue-customers' ||
    formData.customerLedgerDrilldown?.returnSlide === 34;
  const openedFromMonthSales =
    formData.customerLedgerDrilldown?.returnReport === 'month-wise-sales-collection' ||
    formData.customerLedgerDrilldown?.returnSlide === 52;
  const openedFromDrilldown = openedFromOverdue || openedFromMonthSales;

  const handleReportBack = () => {
    if (voucherRows != null) {
      setVoucherRows(null);
      setVoucherTitle('');
      return;
    }
    if (openedFromDrilldown) {
      onPrev?.();
      return;
    }
    setShowReport(false);
  };

  const CUSTOMER_BILL_VR = new Set(['S', 'Y', 'SL', 'SE', 'SW', 'SI', 'SR', 'W', 'CN', 'CH']);
  const SUPPLIER_BILL_VR = new Set(['PU', 'PI', 'PR']);

  const openBillLedgerRow = async (row) => {
    const vrType = String(row?.VR_TYPE ?? row?.vr_type ?? '').trim().toUpperCase();
    const vrNo = row?.VR_NO ?? row?.vr_no;
    const billNo = row?.BILL_NO ?? row?.bill_no ?? vrNo;
    const billDateRaw = row?.BILL_DATE ?? row?.bill_date ?? row?.VR_DATE ?? row?.vr_date;
    const vrDateRaw = row?.VR_DATE ?? row?.vr_date ?? billDateRaw;
    const billYmd = toInputDateString(billDateRaw);
    const vrYmd = toInputDateString(vrDateRaw);
    const bType = row?.B_TYPE ?? row?.b_type;
    const bTypeStr = bType != null && String(bType).trim() !== '' ? String(bType).trim() : ' ';

    if (!isSupplierLedger && CUSTOMER_BILL_VR.has(vrType)) {
      const oracleDt = toOracleDate(billYmd);
      if (billNo == null || String(billNo).trim() === '' || !oracleDt) {
        alert('Cannot open sale bill: missing bill number or bill date.');
        return;
      }
      setBillPrintParams({
        type: vrType,
        billNo: String(billNo).trim(),
        bType: bTypeStr,
        oracleDt,
        relaxBillDate: true,
        compYear: String(compYear || '').trim(),
        label: `Sale bill — ${vrType} / ${String(billNo).trim()} / ${toDisplayDate(billYmd)}`,
      });
      setBillPrintOpen(true);
      return;
    }

    if (isSupplierLedger && SUPPLIER_BILL_VR.has(vrType)) {
      const oracleDt = toOracleDate(billYmd || vrYmd);
      const rNo = billNo ?? vrNo;
      if (rNo == null || String(rNo).trim() === '' || !oracleDt) {
        alert('Cannot open purchase bill: missing bill number or bill date.');
        return;
      }
      setPurchasePrintParams({
        type: vrType,
        rNo: String(rNo).trim(),
        oracleDt,
        label: `Purchase bill — ${vrType} / ${String(rNo).trim()} / ${toDisplayDate(billYmd || vrYmd)}`,
      });
      setPurchasePrintOpen(true);
      return;
    }

    if (!vrType) {
      alert('Cannot open voucher: missing voucher type on this line.');
      return;
    }
    const n = Number(vrNo);
    if (!Number.isFinite(n) || n <= 0 || !vrYmd) {
      alert('Cannot open voucher: missing voucher number or voucher date.');
      return;
    }
    setVoucherLoading(true);
    try {
      const { data } = await axios.get(`${apiBase}/api/ledger-voucher`, {
        params: {
          comp_code: compCode,
          vr_type: vrType,
          vr_date: toOracleDate(vrYmd),
          vr_no: n,
          comp_uid: compUid,
        },
        withCredentials: true,
        timeout: 30000,
      });
      const rows = Array.isArray(data) ? data : [];
      if (rows.length === 0) {
        alert('No voucher lines found for this voucher.');
        return;
      }
      setVoucherRows(rows);
      setVoucherTitle(`${vrType} ${n} · ${toDisplayDate(vrYmd)}`);
    } catch (err) {
      alert('Error: ' + formatLedgerVoucherApiError(err, apiBase));
    } finally {
      setVoucherLoading(false);
    }
  };

  useEffect(() => {
    if (!compCode) return;
    const today = toInputDateString(new Date());
    setBillStart(DEFAULT_HISTORY_START_DATE);
    setBillEnd(today);
    setPayEndDate(today);
    setInterestAsOf(today);
  }, [
    compCode,
    compUid,
    formData.comp_s_dt,
    formData.comp_e_dt,
    formData.COMP_S_DT,
    formData.COMP_E_DT,
  ]);

  useEffect(() => {
    const load = async () => {
      if (!compCode || !compUid) return;
      try {
        const { data } = await axios.get(`${apiBase}/api/bill-ledger-parties`, {
          params: { comp_code: compCode, comp_uid: compUid, ledger_kind: ledgerKind },
        });
        setParties(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error(`${ledgerTitle} parties:`, err);
      }
    };
    load();
  }, [apiBase, compCode, compUid, ledgerKind, ledgerTitle]);

  useEffect(() => {
    const loadInterestDefaults = async () => {
      if (!compCode || !compUid) return;
      try {
        const { data } = await axios.get(`${apiBase}/api/bill-ledger-defaults`, {
          params: { comp_code: compCode, comp_uid: compUid },
          withCredentials: true,
        });
        const gs = data?.g_days;
        const ged = data?.g_edays;
        if (gs != null && String(gs).trim() !== '') setIntGsDays(String(gs).trim());
        if (ged != null && String(ged).trim() !== '') setIntGedDays(String(ged).trim());
      } catch (err) {
        console.error('Bill ledger defaults:', err);
      }
    };
    loadInterestDefaults();
  }, [apiBase, compCode, compUid]);

  const filteredParties = useMemo(
    () => filterCodeNameCityRowsSmart(parties, partySearch, 50),
    [parties, partySearch]
  );

  useEffect(() => {
    setListHighlight(0);
  }, [partySearch]);

  const accountListMaxIdx = Math.max(0, filteredParties.length - 1);
  const safeHighlight = Math.min(listHighlight, accountListMaxIdx);

  const focusBillStart = () => {
    setTimeout(() => {
      const el = billStartInputRef.current;
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        el.focus({ preventScroll: true });
      }
    }, 0);
  };

  const selectParty = (row) => {
    setSelectedCode(String(row.CODE ?? row.code ?? '').trim());
    setPartySearch('');
    focusBillStart();
  };

  const applyPartyVoiceSearch = (transcript) => {
    applyVoicePartyBrokerSearch({
      transcript,
      rows: parties,
      setQuery: setPartySearch,
      setHighlight: setListHighlight,
      clearSelection: () => setSelectedCode(''),
      inputRef: partySearchInputRef,
    });
  };

  const selectedPartyRow = parties.find((p) => String(p.CODE ?? p.code) === String(selectedCode));

  const runBillLedgerQuery = async (overrides = {}) => {
    const code = overrides.code !== undefined ? String(overrides.code || '').trim() : selectedCode;
    if (!code) {
      alert('Please select a party (search and pick from the list).');
      return false;
    }
    const bs = overrides.billStart ?? billStart;
    const be = overrides.billEnd ?? billEnd;
    const ped = overrides.payEndDate ?? payEndDate;
    const filterMco = overrides.mco ?? mco;
    if (!bs || !be || !ped) {
      alert('Please set bill date range and payment ending date.');
      return false;
    }
    const params = {
      comp_code: compCode,
      code,
      s_date: toOracleDate(bs),
      e_date: toOracleDate(be),
      p_edt: toOracleDate(ped),
      mco: filterMco,
      comp_uid: compUid,
      ledger_kind: ledgerKind,
    };
    if (requireInterest === 'Y') {
      const asOf = overrides.interestAsOf ?? interestAsOf ?? ped;
      if (!asOf) {
        alert('Interest as-of date is required when interest is Yes.');
        return false;
      }
      params.include_interest = 'Y';
      params.int_indt = toOracleDate(asOf);
      params.gs_days = intGsDays.trim() || '0';
      params.ged_days = intGedDays.trim() || '30';
      params.group_cd = intGroupCd.trim() || '0';
      params.bombay_dhara = intBombayDhara.trim() || '0';
    } else {
      params.include_interest = 'N';
    }

    const { data } = await axios.get(`${apiBase}/api/bill-ledger`, {
      params,
      withCredentials: true,
      timeout: 120000,
    });
    const rows = Array.isArray(data) ? data : [];
    if (rows.length === 0) {
      alert(
        `No rows returned from BILLS for this party and dates for ${ledgerTitle}.\n\n` +
          `This report reads BILLS bill-wise (${isSupplierLedger ? 'supplier mode: CR - DR' : 'customer mode: DR - CR'}). ` +
          'If vouchers exist only in LEDGER, widen dates or check expected rows in BILLS.'
      );
      return false;
    }
    setReportData(rows);
    setShowReport(true);
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await runBillLedgerQuery();
    } catch (error) {
      alert('Error: ' + (error.response?.data?.error || error.message));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const d = formData.customerLedgerDrilldown;
    if (!d?.autoRun || !d.code || isSupplierLedger) return;
    const runKey = String(d.at ?? `${d.code}-${d.asOfDate || ''}`);
    if (customerLedgerDrillRanRef.current === runKey) return;
    customerLedgerDrillRanRef.current = runKey;

    const code = String(d.code).trim();
    const asOf = d.asOfDate ? toInputDateString(d.asOfDate) : toInputDateString(new Date());
    const billStartYmd = d.billStart ? toInputDateString(d.billStart) : DEFAULT_HISTORY_START_DATE;
    const billEndYmd = d.billEnd ? toInputDateString(d.billEnd) : asOf;
    const payEndYmd = d.payEndDate ? toInputDateString(d.payEndDate) : asOf;
    const mcoMode = String(d.mco || (openedFromOverdue ? 'O' : 'A')).toUpperCase() === 'O' ? 'O' : 'A';
    setSelectedCode(code);
    setPartySearch('');
    setMco(mcoMode);
    setBillStart(billStartYmd);
    if (billEndYmd) setBillEnd(billEndYmd);
    if (payEndYmd) {
      setPayEndDate(payEndYmd);
      setInterestAsOf(payEndYmd);
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        if (!cancelled) {
          await runBillLedgerQuery({
            code,
            billStart: billStartYmd,
            billEnd: billEndYmd,
            payEndDate: payEndYmd,
            mco: mcoMode,
            interestAsOf: payEndYmd,
          });
        }
      } catch (error) {
        if (!cancelled) alert('Error: ' + (error.response?.data?.error || error.message));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [formData.customerLedgerDrilldown, isSupplierLedger, openedFromOverdue]);

  const pdfMeta = {
    companyName: compName,
    year: compYear,
    partyName: selectedPartyRow?.NAME ?? selectedPartyRow?.name ?? '',
    partyCode: String(selectedCode),
    partyCity: selectedPartyRow?.CITY ?? selectedPartyRow?.city ?? '',
    partyTel: selectedPartyRow?.TEL_NO_O ?? selectedPartyRow?.tel_no_o ?? '',
    endDate: `${toDisplayDate(billStart)} – ${toDisplayDate(billEnd)}`,
    payEndDate: toDisplayDate(payEndDate),
    filterLabel: mco === 'O' ? 'Outstanding bills only' : 'All bills',
    billLedgerInterest: requireInterest === 'Y',
    interestAsOfLabel:
      requireInterest === 'Y' ? toDisplayDate(interestAsOf || payEndDate) : '',
    billLedgerTitle: ledgerTitle,
    billLedgerKind: ledgerKind,
    billLedgerAsOfDate: payEndDate,
  };

  const downloadPDF = () =>
    generatePDF('bill-ledger', reportData, pdfMeta);

  const shareWhatsApp = () => {
    const shareText = [
      `${ledgerTitle} — ${compName}`,
      `${compYear} | ${formatBillLedgerPartyCaption(selectedPartyRow, selectedCode)}`,
      `Bills: ${toDisplayDate(billStart)} – ${toDisplayDate(billEnd)} | Pay to: ${toDisplayDate(payEndDate)}`,
      mco === 'O' ? 'Filter: Outstanding' : 'Filter: All',
    ].join('\n');
    return sharePdfWithWhatsApp('bill-ledger', reportData, pdfMeta, shareText);
  };

  const billDrillModals = (
    <>
      <SaleBillPrintModal
        open={billPrintOpen}
        onClose={() => {
          setBillPrintOpen(false);
          setBillPrintParams(null);
        }}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        billParams={billPrintParams}
        companyName={compName}
      />
      <PurchaseBillPrintModal
        open={purchasePrintOpen}
        onClose={() => {
          setPurchasePrintOpen(false);
          setPurchasePrintParams(null);
        }}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        billParams={purchasePrintParams}
        companyName={compName}
      />
    </>
  );

  if (showReport && voucherRows != null) {
    return (
      <div className="slide slide-report slide-report--mobile-toolbar-row slide-report--bill-ledger">
        {billDrillModals}
        <SessionInfoLine formData={formData} helpReportId="customer-ledger" />
        <div className="report-toolbar">
          <h2>Voucher entries</h2>
          <div className="toolbar-actions">
            <button type="button" className="btn btn-toolbar-back" onClick={() => { setVoucherRows(null); setVoucherTitle(''); }}>
              ← Ledger
            </button>
          </div>
        </div>
        <div className="report-info">
          <p>
            <strong>{voucherTitle}</strong>
          </p>
        </div>
        <div className="report-display">
          <ReportTable data={voucherRows} type="ledger-voucher" />
        </div>
        <div className="button-group">
          <button type="button" className="btn btn-secondary" onClick={() => { setVoucherRows(null); setVoucherTitle(''); }}>
            ← Back to ledger
          </button>
        </div>
      </div>
    );
  }

  if (showReport && reportData.length > 0) {
    return (
      <div className="slide slide-report slide-report--mobile-toolbar-row slide-report--bill-ledger">
        {billDrillModals}
        <SessionInfoLine formData={formData} helpReportId="customer-ledger" />
        <div className="report-toolbar">
          <h2>{ledgerHeading}</h2>
          <div className="toolbar-actions">
            <button
              type="button"
              className="btn btn-toolbar-back"
              aria-label={openedFromMonthSales ? 'Back to month sales' : openedFromOverdue ? 'Back to overdue' : 'Back'}
              onClick={handleReportBack}
            >
              <span className="report-toolbar-back-full">
                {openedFromMonthSales ? '← Back to month sales' : openedFromOverdue ? '← Back to overdue' : '← Back'}
              </span>
              <span className="report-toolbar-back-short" aria-hidden="true">
                ←
              </span>
            </button>
            <button
              type="button"
              className="btn btn-export"
              onClick={() => downloadPDF().catch((err) => alert(err?.message || String(err)))}
            >
              Pdf
            </button>
            <button
              type="button"
              className="btn btn-excel"
              onClick={() => {
                try {
                  downloadExcelRows(reportData, ledgerTitle, `${compName}_${ledgerTitle}_${selectedCode}`);
                } catch (e) {
                  alert(String(e?.message || e));
                }
              }}
            >
              📊 Excel
            </button>
            <button
              type="button"
              className="btn btn-whatsapp"
              onClick={() => shareWhatsApp().catch((err) => alert(err?.message || String(err)))}
            >
              💬 WhatsApp
            </button>
          </div>
        </div>

        <div className="report-info bill-ledger-info">
          <p className="bill-ledger-info__company">
            <strong>{compName || 'Company'}</strong>
            {compYear ? <> | FY {compYear}</> : null}
          </p>
          <p className="bill-ledger-info__party">{formatBillLedgerPartyCaption(selectedPartyRow, selectedCode)}</p>
          <p className="bill-ledger-info__meta">
            Bills {toDisplayDate(billStart)} – {toDisplayDate(billEnd)} · Payment cut-off {toDisplayDate(payEndDate)}
            {' · '}
            {mco === 'O' ? 'Outstanding only' : 'All bills'}
            {requireInterest === 'Y' ? ` · Interest as of ${toDisplayDate(interestAsOf || payEndDate)}` : ''}
            {voucherLoading ? ' · Opening…' : ''}
          </p>
          <p className="bill-ledger-info__notes">
            {isSupplierLedger ? 'Balance formula: CR - DR' : 'Balance formula: DR - CR'}.
            Tap a bill to open the bill. Tap a payment to open the voucher.
            Pending bills show days from the bill date to the payment cut-off. Cleared bills show the days taken to receive payment. When interest is charged, each entry also shows interest days.
            Closing = {isSupplierLedger ? 'total credit + interest − total debit' : 'total debit + interest − total credit'}.
            {requireInterest === 'Y' ? (
              <>
                {' '}
                Interest ({isSupplierLedger ? 'GETINT_SUP' : 'GETINT'}) · grace {intGsDays}/{intGedDays} days · group_cd {intGroupCd} · bombay_dhara {intBombayDhara}
              </>
            ) : null}
          </p>
        </div>

        <div className="report-display">
          <ReportTable
            data={reportData}
            type="bill-ledger"
            billLedgerInterest={requireInterest === 'Y'}
            billLedgerKind={ledgerKind}
            onBillLedgerRowClick={(row) => {
              void openBillLedgerRow(row);
            }}
            meta={{
              billLedgerCompanyName: compName,
              billLedgerPartyCode: selectedCode,
              billLedgerPartyName: selectedPartyRow?.NAME ?? selectedPartyRow?.name ?? '',
              billLedgerPartyCity: selectedPartyRow?.CITY ?? selectedPartyRow?.city ?? '',
              billLedgerPartyTel: selectedPartyRow?.TEL_NO_O ?? selectedPartyRow?.tel_no_o ?? '',
              billLedgerAsOfDate: payEndDate,
            }}
          />
        </div>

        <div className="button-group">
          <button type="button" className="btn btn-secondary" onClick={() => setShowReport(false)}>
            ← Back
          </button>
        </div>
      </div>
    );
  }

  const onFormFieldEnter = (e) => advanceReportFormOnEnter(e, formRef.current);
  const onDateEnter = (e) => handleReportDateEnter(e, formRef.current);

  return (
    <div className="slide slide-6 slide-6-ledger-form">
      <div className="report-toolbar report-toolbar--ledger-form">
        <h2>{ledgerHeading}</h2>
        <div className="toolbar-actions">
          <button type="button" onClick={onPrev} className="btn btn-secondary btn-toolbar-back">
            ← Back
          </button>
          <button
            type="submit"
            form="bill-ledger-form"
            className="btn btn-primary"
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Run'}
          </button>
        </div>
      </div>

      <SessionInfoLine formData={formData} helpReportId="customer-ledger" />

      <form
        id="bill-ledger-form"
        ref={formRef}
        onSubmit={handleSubmit}
        className="report-form report-form--ledger ledger-entry"
        onKeyDown={onFormFieldEnter}
      >
        <section className="ledger-entry__card">
          <h3 className="ledger-entry__title">{isSupplierLedger ? 'Supplier' : 'Customer'}</h3>
        <div className="form-group account-search-group">
          <label htmlFor="party-search">{isSupplierLedger ? 'Search supplier' : 'Search customer'}</label>
          {!selectedCode ? (
          <div className="account-search-input-row">
            <input
              id="party-search"
              ref={partySearchInputRef}
              type="search"
              autoComplete="off"
              placeholder="Code, name, or city… (↑↓ Enter)"
              value={partySearch}
              onChange={(e) => setPartySearch(e.target.value)}
              onKeyDown={(e) => {
              if (selectedCode) return;
              const max = Math.max(0, filteredParties.length - 1);
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (filteredParties.length === 0) return;
                setListHighlight((h) => Math.min(max, h + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setListHighlight((h) => Math.max(0, h - 1));
              } else if (e.key === 'Enter') {
                const row = filteredParties[safeHighlight];
                if (!selectedCode && partySearch.trim() && row) {
                  e.preventDefault();
                  e.stopPropagation();
                  selectParty(row);
                  return;
                }
                e.preventDefault();
                e.stopPropagation();
                focusNextReportField(formRef.current, e.target);
              }
              }}
              className="form-input account-search-input-row__field"
            />
            <VoiceSearchButton
              disabled={!!selectedCode}
              title={isSupplierLedger ? 'Speak supplier name to search' : 'Speak customer name to search'}
              onTranscript={applyPartyVoiceSearch}
            />
          </div>
          ) : null}
          {selectedCode ? (
            <div className="ledger-entry__selected">
              <div>
                <strong>{selectedPartyRow?.NAME ?? '—'}</strong>
                <span>
                  {selectedCode}
                  {selectedPartyRow?.CITY || selectedPartyRow?.city ? ` · ${selectedPartyRow?.CITY ?? selectedPartyRow?.city}` : ''}
                </span>
              </div>
              {showPartyBal ? (
                <em>Bal {formatCurBal(getCurBal(selectedPartyRow) ?? 0)}</em>
              ) : null}
              <button
                type="button"
                className="btn-text-clear"
                onClick={() => {
                  setSelectedCode('');
                  setPartySearch('');
                  setListHighlight(0);
                  setTimeout(() => partySearchInputRef.current?.focus(), 0);
                }}
              >
                Clear
              </button>
            </div>
          ) : null}
          {!selectedCode && partySearch.trim() ? (
            <div className="account-search-results party-search-results" role="listbox" aria-label="Matching parties">
              <div className={`account-search-header party-search-header${showPartyBal ? ' party-search-header--with-bal' : ''}`} aria-hidden="true">
                <span>Code</span>
                <span>Name</span>
                <span>City</span>
                {showPartyBal ? <span className="account-search-bal-h">Bal</span> : null}
              </div>
              {filteredParties.length === 0 ? (
                <div className="account-search-empty">{SEARCH_NO_MATCH}</div>
              ) : (
                filteredParties.map((row, index) => {
                  const code = row.CODE ?? row.code;
                  const balRaw = getCurBal(row);
                  const bal = balRaw ?? 0;
                  const n = Number(bal);
                  const dc = !Number.isNaN(n) ? (n < 0 ? 'Cr' : 'Dr') : '';
                  const rowHi = safeHighlight === index;
                  return (
                    <button
                      key={String(code)}
                      type="button"
                      role="option"
                      aria-selected={rowHi}
                      className={`account-search-row party-search-row${showPartyBal ? ' party-search-row--with-bal' : ''}${rowHi ? ' is-highlight' : ''}`}
                      onMouseEnter={() => setListHighlight(index)}
                      onClick={() => selectParty(row)}
                    >
                      <span className="account-search-code">{highlightMatch(code, partySearch)}</span>
                      <span className="account-search-name" title={row.NAME ?? row.name}>
                        {highlightMatch(row.NAME ?? row.name, partySearch)}
                      </span>
                      <span className="account-search-city" title={row.CITY ?? row.city ?? ''}>
                        {row.CITY ?? row.city ?? '—'}
                      </span>
                      {showPartyBal ? (
                        <span className={`account-search-bal ${dc === 'Cr' ? 'is-cr' : dc === 'Dr' ? 'is-dr' : ''}`}>
                          {formatCurBal(bal)}
                          {dc ? <span className="account-search-bal-dc">{dc}</span> : null}
                        </span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          ) : !selectedCode ? (
            <p className="sale-bill-section__hint dc-party-search-hint">{SEARCH_TYPE_HINT}</p>
          ) : null}
        </div>
        </section>

        <section className="ledger-entry__card">
          <h3 className="ledger-entry__title">Period</h3>
        <div className="form-row-broker form-row-broker--dates">
          <div className="form-group">
            <label htmlFor="bill-start">Bill start date</label>
            <input
              id="bill-start"
              ref={billStartInputRef}
              type="date"
              lang="en-GB"
              className="form-input"
              value={billStart}
              onChange={(e) => setBillStart(e.target.value)}
              onKeyDown={onDateEnter}
            />
          </div>
          <div className="form-group">
            <label htmlFor="bill-end">Bill end date</label>
            <input
              id="bill-end"
              type="date"
              lang="en-GB"
              className="form-input"
              value={billEnd}
              onChange={(e) => setBillEnd(e.target.value)}
              onKeyDown={onDateEnter}
            />
          </div>
          <div className="form-group">
            <label htmlFor="pay-end">Payment cut-off</label>
            <input
              id="pay-end"
              type="date"
              lang="en-GB"
              className="form-input"
              value={payEndDate}
              onChange={(e) => setPayEndDate(e.target.value)}
              onKeyDown={onDateEnter}
            />
          </div>
        </div>
        </section>

        <section className="ledger-entry__card">
          <h3 className="ledger-entry__title">Bills to show</h3>
          <div className="ledger-entry__seg" role="radiogroup" aria-label="Transactions">
            <label className={mco === 'A' ? 'is-on' : ''}>
              <input type="radio" name="mco" value="A" checked={mco === 'A'} onChange={() => setMco('A')} />
              All bills
            </label>
            <label className={mco === 'O' ? 'is-on' : ''}>
              <input type="radio" name="mco" value="O" checked={mco === 'O'} onChange={() => setMco('O')} />
              Outstanding
            </label>
          </div>
        </section>

        <section className="ledger-entry__card">
          <h3 className="ledger-entry__title">Interest</h3>
          <div className="ledger-entry__seg" role="radiogroup" aria-label="Interest on bills">
            <label className={requireInterest === 'N' ? 'is-on' : ''}>
              <input
                type="radio"
                name="req-int"
                value="N"
                checked={requireInterest === 'N'}
                onChange={() => setRequireInterest('N')}
              />
              No
            </label>
            <label className={requireInterest === 'Y' ? 'is-on' : ''}>
              <input
                type="radio"
                name="req-int"
                value="Y"
                checked={requireInterest === 'Y'}
                onChange={() => {
                  setRequireInterest('Y');
                  setInterestAsOf((prev) => prev || toInputDateString(new Date()));
                }}
              />
              Yes
            </label>
          </div>

        {requireInterest === 'Y' ? (
          <div className="ledger-entry__interest">
            <div className="form-group">
              <label htmlFor="int-asof">Interest as-of date</label>
              <input
                id="int-asof"
                type="date"
                lang="en-GB"
                className="form-input"
                value={interestAsOf || toInputDateString(new Date())}
                onChange={(e) => setInterestAsOf(e.target.value)}
              />
            </div>
            <div className="form-row-broker">
              <div className="form-group">
                <label htmlFor="int-gs">Grace days</label>
                <input
                  id="int-gs"
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  value={intGsDays}
                  onChange={(e) => setIntGsDays(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="form-group">
                <label htmlFor="int-ged">Credit days</label>
                <input
                  id="int-ged"
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  value={intGedDays}
                  onChange={(e) => setIntGedDays(e.target.value)}
                  placeholder="30"
                />
              </div>
            </div>
            <div className="form-row-broker">
              <div className="form-group">
                <label htmlFor="int-grp">Group</label>
                <input
                  id="int-grp"
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  value={intGroupCd}
                  onChange={(e) => setIntGroupCd(e.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="form-group">
                <label htmlFor="int-bomb">Bombay dhara</label>
                <input
                  id="int-bomb"
                  type="text"
                  inputMode="numeric"
                  className="form-input"
                  value={intBombayDhara}
                  onChange={(e) => setIntBombayDhara(e.target.value)}
                  placeholder="0 or 365"
                />
              </div>
            </div>
          </div>
        ) : null}
        </section>

        <div className="ledger-entry__run">
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Loading...' : 'Show ledger'}
          </button>
        </div>
      </form>
    </div>
  );
}
