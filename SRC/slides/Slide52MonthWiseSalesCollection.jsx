import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import FasReportHeader from '../components/FasReportHeader';
import SessionToolbarChrome from '../components/SessionToolbarChrome';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';
import { downloadExcelRows } from '../utils/excelExport';
import { toDisplayDate, toInputDateString, toOracleDate, monthKeyToInputDateRange } from '../utils/dateFormat';
import '../styles/monthWiseSalesCollection.css';

function fmtAmt(n) {
  return (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function todayInputValue() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function excelMonthRows(rows, totals) {
  const list = (rows || []).map((row) => ({
    Month: row.MONTH,
    'Sales Amount': row.SALES_AMT,
    'Total Pmt Recvd': row.PMT_RECVD,
    Balance: row.BALANCE,
    '0-15 days': row.D0_15,
    '16-30 days': row.D16_30,
    '31-60 days': row.D31_60,
    '61-90 days': row.D61_90,
    '91 and above': row.D91_PLUS,
  }));
  if (totals) {
    list.push({
      Month: 'Total',
      'Sales Amount': totals.SALES_AMT,
      'Total Pmt Recvd': totals.PMT_RECVD,
      Balance: totals.BALANCE,
      '0-15 days': totals.D0_15,
      '16-30 days': totals.D16_30,
      '31-60 days': totals.D31_60,
      '61-90 days': totals.D61_90,
      '91 and above': totals.D91_PLUS,
    });
  }
  return list;
}

function excelPartyRows(rows, totals) {
  const list = (rows || []).map((row) => ({
    Code: row.CODE,
    Party: row.NAME,
    City: row.CITY,
    'Sales Amount': row.SALES_AMT,
    'Total Pmt Recvd': row.PMT_RECVD,
    Balance: row.BALANCE,
    '0-15 days': row.D0_15,
    '16-30 days': row.D16_30,
    '31-60 days': row.D31_60,
    '61-90 days': row.D61_90,
    '91 and above': row.D91_PLUS,
  }));
  if (totals) {
    list.push({
      Code: '',
      Party: 'Total',
      City: '',
      'Sales Amount': totals.SALES_AMT,
      'Total Pmt Recvd': totals.PMT_RECVD,
      Balance: totals.BALANCE,
      '0-15 days': totals.D0_15,
      '16-30 days': totals.D16_30,
      '31-60 days': totals.D31_60,
      '61-90 days': totals.D61_90,
      '91 and above': totals.D91_PLUS,
    });
  }
  return list;
}

export default function Slide52MonthWiseSalesCollection({
  apiBase,
  formData,
  onPrev,
  onReset,
  onOpenPartyLedger,
  onSaveMonthDrill,
  onClearMonthDrill,
}) {
  const restored = formData.monthWiseSalesDrilldown;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rows, setRows] = useState([]);
  const [totals, setTotals] = useState(null);
  const [partyRows, setPartyRows] = useState([]);
  const [partyTotals, setPartyTotals] = useState(null);
  const [fromDate, setFromDate] = useState(restored?.fromDate || '');
  const [toDate, setToDate] = useState(restored?.toDate || '');
  const [asOfDate, setAsOfDate] = useState(restored?.asOfDate || '');
  const [partyCode, setPartyCode] = useState(restored?.partyCode || '');
  const [partySearch, setPartySearch] = useState('');
  const [view, setView] = useState(restored?.view === 'party' ? 'party' : 'month');
  const [selectedMonth, setSelectedMonth] = useState(restored?.month || null);

  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? '';
  const compYear = formData.comp_year ?? formData.COMP_YEAR ?? '';
  const fyStart = toInputDateString(formData.comp_s_dt ?? formData.COMP_S_DT);
  const fyEnd = toInputDateString(formData.comp_e_dt ?? formData.COMP_E_DT);

  const defaultFrom = useMemo(() => fyStart || todayInputValue(), [fyStart]);
  const defaultTo = useMemo(() => fyEnd || todayInputValue(), [fyEnd]);

  const loadMonthReport = useCallback(async () => {
    if (!compCode || !compUid) {
      setError('Company and financial year are required.');
      setLoading(false);
      return;
    }
    const sDate = toOracleDate(fromDate || defaultFrom);
    const eDate = toOracleDate(toDate || defaultTo);
    const asOf = toOracleDate(asOfDate || defaultTo);
    if (!sDate || !eDate || !asOf) {
      setError('From date, to date, and payment as-of date are required.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await axios.get(`${apiBase}/api/month-wise-sales-collection`, {
        params: {
          comp_code: compCode,
          comp_uid: compUid,
          s_date: sDate,
          e_date: eDate,
          as_of: asOf,
          code: partyCode.trim() || undefined,
        },
        withCredentials: true,
        timeout: 120000,
      });
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setTotals(data?.totals || null);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Failed to load month wise sales collection.');
      setRows([]);
      setTotals(null);
    } finally {
      setLoading(false);
    }
  }, [apiBase, compCode, compUid, fromDate, toDate, asOfDate, partyCode, defaultFrom, defaultTo]);

  const loadPartyReport = useCallback(
    async (month) => {
      if (!month?.MONTH_KEY && !month?.monthKey) return;
      const monthKey = month.MONTH_KEY || month.monthKey;
      const range = monthKeyToInputDateRange(monthKey, fromDate || defaultFrom, toDate || defaultTo);
      if (!range) {
        setError('Could not read the selected month.');
        return;
      }
      const sDate = toOracleDate(range.start);
      const eDate = toOracleDate(range.end);
      const asOf = toOracleDate(asOfDate || defaultTo);
      if (!sDate || !eDate || !asOf) {
        setError('From date, to date, and payment as-of date are required.');
        return;
      }
      setLoading(true);
      setError('');
      try {
        const { data } = await axios.get(`${apiBase}/api/month-wise-sales-collection`, {
          params: {
            comp_code: compCode,
            comp_uid: compUid,
            s_date: sDate,
            e_date: eDate,
            as_of: asOf,
            code: partyCode.trim() || undefined,
            view: 'party',
          },
          withCredentials: true,
          timeout: 120000,
        });
        setPartyRows(Array.isArray(data?.rows) ? data.rows : []);
        setPartyTotals(data?.totals || null);
      } catch (err) {
        setError(err.response?.data?.error || err.message || 'Failed to load party wise sales collection.');
        setPartyRows([]);
        setPartyTotals(null);
      } finally {
        setLoading(false);
      }
    },
    [apiBase, compCode, compUid, fromDate, toDate, asOfDate, partyCode, defaultFrom, defaultTo]
  );

  useEffect(() => {
    if (restored?.fromDate) return;
    setFromDate(defaultFrom);
    setToDate(defaultTo);
    setAsOfDate(defaultTo);
  }, [defaultFrom, defaultTo, restored?.fromDate]);

  useEffect(() => {
    if (!fromDate || !toDate || !asOfDate) return;
    if (view === 'party' && selectedMonth) {
      loadPartyReport(selectedMonth);
      return;
    }
    loadMonthReport();
    // Party code is applied on Refresh so typing does not reload on every key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, toDate, asOfDate, compCode, compUid, apiBase, defaultFrom, defaultTo, view, selectedMonth?.MONTH_KEY]);

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    if (!q) return partyRows;
    return partyRows.filter((row) => {
      const code = String(row.CODE ?? '').toLowerCase();
      const name = String(row.NAME ?? '').toLowerCase();
      const city = String(row.CITY ?? '').toLowerCase();
      return code.includes(q) || name.includes(q) || city.includes(q);
    });
  }, [partyRows, partySearch]);

  const filteredPartyTotals = useMemo(() => {
    if (!partySearch.trim()) return partyTotals;
    const totalsRow = {
      SALES_AMT: 0,
      PMT_RECVD: 0,
      BALANCE: 0,
      D0_15: 0,
      D16_30: 0,
      D31_60: 0,
      D61_90: 0,
      D91_PLUS: 0,
    };
    for (const row of filteredParties) {
      totalsRow.SALES_AMT += Number(row.SALES_AMT) || 0;
      totalsRow.PMT_RECVD += Number(row.PMT_RECVD) || 0;
      totalsRow.BALANCE += Number(row.BALANCE) || 0;
      totalsRow.D0_15 += Number(row.D0_15) || 0;
      totalsRow.D16_30 += Number(row.D16_30) || 0;
      totalsRow.D31_60 += Number(row.D31_60) || 0;
      totalsRow.D61_90 += Number(row.D61_90) || 0;
      totalsRow.D91_PLUS += Number(row.D91_PLUS) || 0;
    }
    return totalsRow;
  }, [filteredParties, partySearch, partyTotals]);

  const monthState = useMemo(
    () => ({
      view,
      month: selectedMonth,
      fromDate: fromDate || defaultFrom,
      toDate: toDate || defaultTo,
      asOfDate: asOfDate || defaultTo,
      partyCode: partyCode.trim(),
    }),
    [view, selectedMonth, fromDate, toDate, asOfDate, partyCode, defaultFrom, defaultTo]
  );

  const openMonth = (row) => {
    if (!row?.MONTH_KEY) return;
    setSelectedMonth(row);
    setPartySearch('');
    setView('party');
    onSaveMonthDrill?.({
      view: 'party',
      month: row,
      fromDate: fromDate || defaultFrom,
      toDate: toDate || defaultTo,
      asOfDate: asOfDate || defaultTo,
      partyCode: partyCode.trim(),
    });
  };

  const backToMonths = () => {
    setView('month');
    setSelectedMonth(null);
    setPartyRows([]);
    setPartyTotals(null);
    setPartySearch('');
    onClearMonthDrill?.();
  };

  const openParty = (row) => {
    const code = String(row.CODE ?? '').trim();
    if (!code || !onOpenPartyLedger || !selectedMonth) return;
    const range = monthKeyToInputDateRange(
      selectedMonth.MONTH_KEY,
      fromDate || defaultFrom,
      toDate || defaultTo
    );
    onOpenPartyLedger({
      code,
      name: String(row.NAME ?? '').trim(),
      city: String(row.CITY ?? '').trim(),
      billStart: range?.start || fromDate || defaultFrom,
      billEnd: range?.end || toDate || defaultTo,
      asOfDate: asOfDate || defaultTo,
      monthState,
    });
  };

  const isPartyView = view === 'party';
  const exportRows = isPartyView ? filteredParties : rows;
  const exportTotals = isPartyView ? filteredPartyTotals : totals;
  const pdfMeta = useMemo(
    () => ({
      companyName: compName,
      year: compYear,
      fromDate: toDisplayDate(fromDate || defaultFrom),
      toDate: toDisplayDate(toDate || defaultTo),
      asOfDate: toDisplayDate(asOfDate || defaultTo),
      partyCode: partyCode.trim(),
      view: isPartyView ? 'party' : 'month',
      monthLabel: selectedMonth?.MONTH || '',
    }),
    [compName, compYear, fromDate, toDate, asOfDate, partyCode, defaultFrom, defaultTo, isPartyView, selectedMonth]
  );
  const pdfData = useMemo(() => ({ rows: exportRows, totals: exportTotals }), [exportRows, exportTotals]);

  const shareWhatsApp = () => {
    const shareText = [
      `Month Wise Sales Collection — ${compName}`,
      isPartyView ? selectedMonth?.MONTH || 'Party wise' : `${pdfMeta.fromDate} to ${pdfMeta.toDate}`,
      `Payments as of ${pdfMeta.asOfDate}`,
      partyCode.trim() ? `Party ${partyCode.trim()}` : 'All parties',
    ].join('\n');
    return sharePdfWithWhatsApp('month-wise-sales-collection', pdfData, pdfMeta, shareText);
  };

  const periodLabel = `${toDisplayDate(fromDate || defaultFrom)} – ${toDisplayDate(toDate || defaultTo)}`;
  const headerTitle = isPartyView
    ? `${selectedMonth?.MONTH || 'Month'} · Party Wise`
    : 'Month Wise Sales Collection';

  return (
    <div className="slide slide-52-mwsc fas-tb-host">
      <div className="fas-flow fas-tb-flow">
        <FasReportHeader
          title={headerTitle}
          onBack={isPartyView ? backToMonths : onPrev}
          rightSlot={
            <SessionToolbarChrome
              helpReportId="month-wise-sales-collection"
              helpLabel="Month wise sales collection help"
              helpCompanyName={compName}
            />
          }
        />
        <div className="fas-flow-body fas-tb-body mwsc-shell">
          <div className="mwsc-scroll">
            <div className="mwsc-meta">
              <div>
                <strong>{compName}</strong>
                <span className="mwsc-meta__sub">
                  FY {compYear} · {periodLabel}
                  {isPartyView ? ` · ${selectedMonth?.MONTH || ''}` : ''}
                </span>
              </div>
              <span className="mwsc-meta__badge">
                Payments as of {toDisplayDate(asOfDate || defaultTo)}
                {partyCode.trim() ? ` · Party ${partyCode.trim()}` : ' · All parties'}
              </span>
            </div>

            {!isPartyView ? (
              <div className="mwsc-toolbar">
                <label className="mwsc-toolbar__field">
                  <span>From date</span>
                  <input type="date" lang="en-GB" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                </label>
                <label className="mwsc-toolbar__field">
                  <span>To date</span>
                  <input type="date" lang="en-GB" value={toDate} onChange={(e) => setToDate(e.target.value)} />
                </label>
                <label className="mwsc-toolbar__field">
                  <span>Payment as-of</span>
                  <input type="date" lang="en-GB" value={asOfDate} onChange={(e) => setAsOfDate(e.target.value)} />
                </label>
                <label className="mwsc-toolbar__field mwsc-toolbar__field--grow">
                  <span>Party code (optional)</span>
                  <input
                    type="text"
                    placeholder="All parties"
                    value={partyCode}
                    onChange={(e) => setPartyCode(e.target.value)}
                  />
                </label>
                <button type="button" className="btn btn-secondary mwsc-toolbar__refresh" onClick={loadMonthReport} disabled={loading}>
                  Refresh
                </button>
              </div>
            ) : (
              <div className="mwsc-toolbar">
                <label className="mwsc-toolbar__field mwsc-toolbar__field--grow">
                  <span>Search party</span>
                  <input
                    type="search"
                    placeholder="Code, name, city…"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-secondary mwsc-toolbar__refresh"
                  onClick={() => loadPartyReport(selectedMonth)}
                  disabled={loading}
                >
                  Refresh
                </button>
              </div>
            )}

            {!loading && !error && exportRows.length > 0 ? (
              <div className="mwsc-export">
                <div className="toolbar-actions">
                  <button
                    type="button"
                    className="btn btn-export"
                    onClick={() =>
                      generatePDF('month-wise-sales-collection', pdfData, pdfMeta).catch((err) =>
                        alert(err?.message || String(err))
                      )
                    }
                  >
                    Pdf
                  </button>
                  <button
                    type="button"
                    className="btn btn-excel"
                    onClick={() => {
                      try {
                        downloadExcelRows(
                          isPartyView ? excelPartyRows(filteredParties, filteredPartyTotals) : excelMonthRows(rows, totals),
                          isPartyView ? 'MonthPartyCollection' : 'MonthSalesCollection',
                          `${compName}_MonthWiseSalesCollection`
                        );
                      } catch (e) {
                        alert(String(e?.message || e));
                      }
                    }}
                  >
                    Excel
                  </button>
                  <button
                    type="button"
                    className="btn btn-whatsapp"
                    onClick={() => shareWhatsApp().catch((err) => alert(err?.message || String(err)))}
                  >
                    WhatsApp
                  </button>
                </div>
              </div>
            ) : null}

            {loading ? <p className="mwsc-status">Loading month wise sales collection…</p> : null}
            {error ? (
              <p className="mwsc-status mwsc-status--error" role="alert">
                {error}
              </p>
            ) : null}

            {!loading && !error ? (
              <>
                <p className="mwsc-summary">
                  {isPartyView
                    ? 'Tap a party to open that party bill-wise ledger for this month.'
                    : 'Tap a month to see party-wise sales and collection. Sales amount is S/Y debit minus W sales return. Payments are CV/BV/JV received against those month bills.'}
                </p>
                <div className="mwsc-table-wrap">
                  {isPartyView ? (
                    <table className="mwsc-table mwsc-table--party">
                      <thead>
                        <tr>
                          <th rowSpan={2}>Code</th>
                          <th rowSpan={2}>Party</th>
                          <th rowSpan={2}>City</th>
                          <th rowSpan={2} className="num">
                            Sales Amount
                          </th>
                          <th rowSpan={2} className="num">
                            Total Pmt Recvd
                          </th>
                          <th rowSpan={2} className="num">
                            Balance
                          </th>
                          <th colSpan={5} className="mwsc-table__status">
                            Pmt Recvd Status
                          </th>
                        </tr>
                        <tr>
                          <th className="num">0-15 days</th>
                          <th className="num">16-30 days</th>
                          <th className="num">31-60 days</th>
                          <th className="num">61-90 days</th>
                          <th className="num">91 and above</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredParties.length === 0 ? (
                          <tr>
                            <td colSpan={11} className="mwsc-table__empty">
                              No parties with sales or collection in this month.
                            </td>
                          </tr>
                        ) : (
                          filteredParties.map((row) => (
                            <tr
                              key={row.CODE}
                              className="mwsc-table__row--clickable"
                              onClick={() => openParty(row)}
                              title={`Open bill-wise ledger for ${row.CODE}`}
                            >
                              <td>{row.CODE}</td>
                              <td>{row.NAME || '—'}</td>
                              <td>{row.CITY || '—'}</td>
                              <td className="num">{fmtAmt(row.SALES_AMT)}</td>
                              <td className="num">{fmtAmt(row.PMT_RECVD)}</td>
                              <td className="num mwsc-table__bal">{fmtAmt(row.BALANCE)}</td>
                              <td className="num">{fmtAmt(row.D0_15)}</td>
                              <td className="num">{fmtAmt(row.D16_30)}</td>
                              <td className="num">{fmtAmt(row.D31_60)}</td>
                              <td className="num">{fmtAmt(row.D61_90)}</td>
                              <td className="num">{fmtAmt(row.D91_PLUS)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {filteredPartyTotals && filteredParties.length > 0 ? (
                        <tfoot>
                          <tr>
                            <td colSpan={3}>Total</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.SALES_AMT)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.PMT_RECVD)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.BALANCE)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.D0_15)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.D16_30)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.D31_60)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.D61_90)}</td>
                            <td className="num">{fmtAmt(filteredPartyTotals.D91_PLUS)}</td>
                          </tr>
                        </tfoot>
                      ) : null}
                    </table>
                  ) : (
                    <table className="mwsc-table">
                      <thead>
                        <tr>
                          <th rowSpan={2}>Month</th>
                          <th rowSpan={2} className="num">
                            Sales Amount
                          </th>
                          <th rowSpan={2} className="num">
                            Total Pmt Recvd
                          </th>
                          <th rowSpan={2} className="num">
                            Balance
                          </th>
                          <th colSpan={5} className="mwsc-table__status">
                            Pmt Recvd Status
                          </th>
                        </tr>
                        <tr>
                          <th className="num">0-15 days</th>
                          <th className="num">16-30 days</th>
                          <th className="num">31-60 days</th>
                          <th className="num">61-90 days</th>
                          <th className="num">91 and above</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="mwsc-table__empty">
                              No months in the selected date range.
                            </td>
                          </tr>
                        ) : (
                          rows.map((row) => (
                            <tr
                              key={row.MONTH_KEY || row.MONTH}
                              className="mwsc-table__row--clickable"
                              onClick={() => openMonth(row)}
                              title={`Show parties for ${row.MONTH}`}
                            >
                              <td>{row.MONTH}</td>
                              <td className="num">{fmtAmt(row.SALES_AMT)}</td>
                              <td className="num">{fmtAmt(row.PMT_RECVD)}</td>
                              <td className="num mwsc-table__bal">{fmtAmt(row.BALANCE)}</td>
                              <td className="num">{fmtAmt(row.D0_15)}</td>
                              <td className="num">{fmtAmt(row.D16_30)}</td>
                              <td className="num">{fmtAmt(row.D31_60)}</td>
                              <td className="num">{fmtAmt(row.D61_90)}</td>
                              <td className="num">{fmtAmt(row.D91_PLUS)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      {totals && rows.length > 0 ? (
                        <tfoot>
                          <tr>
                            <td>Total</td>
                            <td className="num">{fmtAmt(totals.SALES_AMT)}</td>
                            <td className="num">{fmtAmt(totals.PMT_RECVD)}</td>
                            <td className="num">{fmtAmt(totals.BALANCE)}</td>
                            <td className="num">{fmtAmt(totals.D0_15)}</td>
                            <td className="num">{fmtAmt(totals.D16_30)}</td>
                            <td className="num">{fmtAmt(totals.D31_60)}</td>
                            <td className="num">{fmtAmt(totals.D61_90)}</td>
                            <td className="num">{fmtAmt(totals.D91_PLUS)}</td>
                          </tr>
                        </tfoot>
                      ) : null}
                    </table>
                  )}
                </div>
              </>
            ) : null}
          </div>

          <div className="mwsc-actions">
            <button type="button" className="btn btn-secondary" onClick={isPartyView ? backToMonths : onPrev}>
              {isPartyView ? '← Back to months' : '← Back to menu'}
            </button>
            {onReset ? (
              <button type="button" className="btn btn-secondary" onClick={onReset}>
                Home menu
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
