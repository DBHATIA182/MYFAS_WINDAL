import React, { useMemo, useState } from 'react';
import axios from 'axios';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';
import { downloadExcelRows } from '../utils/excelExport';
import { toInputDateString, toOracleDate, toDisplayDate } from '../utils/dateFormat';
import { DcActionBar } from '../components/DispatchChallanActionBar';
import { filterCodeNameCityRows, filterItemCodeNameRows } from '../utils/masterSearchFilter';

const reqOpts = { withCredentials: true, timeout: 120000 };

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

function mapReportRow(r) {
  return {
    CH_TYPE: String(r.CH_TYPE ?? r.ch_type ?? '').trim(),
    R_NO: r.R_NO ?? r.r_no,
    R_DATE: toDisplayDate(toInputDateString(r.R_DATE ?? r.r_date)),
    CODE: r.CODE ?? r.code,
    PARTY_NAME: r.PARTY_NAME ?? r.party_name ?? r.NAME ?? r.name,
    SO_NO: r.SO_NO ?? r.so_no,
    ITEM_CODE: r.ITEM_CODE ?? r.item_code,
    ITEM_NAME: r.ITEM_NAME ?? r.item_name,
    MARKA: r.MARKA ?? r.marka,
    QNTY: Number(r.QNTY ?? r.qnty ?? 0),
    STATUS: r.STATUS ?? r.status,
    WEIGHT: Number(r.WEIGHT ?? r.weight ?? 0),
    RATE: Number(r.RATE ?? r.rate ?? 0),
    AMOUNT: Number(r.AMOUNT ?? r.amount ?? 0),
    TRN_NO: r.TRN_NO ?? r.trn_no,
    PLANT_CODE: r.PLANT_CODE ?? r.plant_code,
    PLANT_CAT: r.PLANT_CAT ?? r.plant_cat,
    PLANT_NAME: r.PLANT_NAME ?? r.plant_name,
    REMARKS: r.REMARKS ?? r.remarks,
  };
}

export default function DispatchChallanListScreen({
  apiBase,
  formData,
  lookups,
  onClose,
  onOpenChallan,
}) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? '';

  const [sDate, setSDate] = useState(() => toInputDateString(formData.comp_s_dt ?? formData.COMP_S_DT));
  const [eDate, setEDate] = useState(() => toInputDateString(formData.comp_e_dt ?? formData.COMP_E_DT));
  const [partyCode, setPartyCode] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [marka, setMarka] = useState('');
  const [plantCode, setPlantCode] = useState('');
  const [plantCat, setPlantCat] = useState('');

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ran, setRan] = useState(false);

  const parties = lookups?.parties || [];
  const items = lookups?.items || [];
  const markas = lookups?.markas || [];
  const plants = lookups?.plants || [];

  const plantCats = useMemo(() => {
    const set = new Set();
    for (const p of plants) {
      const c = String(p.PLANT_CAT ?? p.plant_cat ?? '').trim();
      if (c) set.add(c);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [plants]);

  const filteredParties = useMemo(
    () => filterCodeNameCityRows(parties, partySearch, 50),
    [partySearch, parties]
  );

  const filteredItems = useMemo(
    () => filterItemCodeNameRows(items, itemSearch, 50),
    [itemSearch, items]
  );

  const reportRows = useMemo(() => rows.map(mapReportRow), [rows]);

  const totals = useMemo(() => {
    let q = 0;
    let w = 0;
    let a = 0;
    for (const r of reportRows) {
      q += Number(r.QNTY) || 0;
      w += Number(r.WEIGHT) || 0;
      a += Number(r.AMOUNT) || 0;
    }
    return { qnty: q, weight: w, amount: a };
  }, [reportRows]);

  const partyLabel = useMemo(() => {
    if (!partyCode) return 'All parties';
    const p = parties.find((x) => String(x.CODE ?? x.code) === String(partyCode));
    return p ? `[${partyCode}] ${p.NAME ?? p.name}` : String(partyCode);
  }, [partyCode, parties]);

  const itemLabel = useMemo(() => {
    if (!itemCode) return 'All items';
    const it = items.find((x) => String(x.ITEM_CODE ?? x.item_code) === String(itemCode));
    return it ? `[${itemCode}] ${it.ITEM_NAME ?? it.item_name}` : String(itemCode);
  }, [itemCode, items]);

  const plantLabel = useMemo(() => {
    if (!plantCode) return 'All plants';
    const p = plants.find((x) => String(x.PLANT_CODE ?? x.plant_code).trim() === String(plantCode).trim());
    const name = p ? String(p.PLANT_NAME ?? p.plant_name ?? '').trim() : '';
    return name ? `[${plantCode}] ${name}` : String(plantCode);
  }, [plantCode, plants]);

  const plantCatLabel = plantCat.trim() ? plantCat.trim() : 'All plant cats';

  const pdfMeta = useMemo(
    () => ({
      companyName: compName,
      startDate: toDisplayDate(sDate),
      endDate: toDisplayDate(eDate),
      partyLabel,
      itemLabel,
      markaLabel: marka.trim() ? marka.trim() : 'All markas',
      plantLabel,
      plantCatLabel,
    }),
    [compName, sDate, eDate, partyLabel, itemLabel, marka, plantLabel, plantCatLabel]
  );

  const excelRows = useMemo(
    () =>
      reportRows.map((r) => ({
        ChType: r.CH_TYPE,
        ChNo: r.R_NO,
        ChDate: r.R_DATE,
        PartyCode: r.CODE,
        PartyName: r.PARTY_NAME,
        SO_No: r.SO_NO,
        Item: r.ITEM_CODE,
        ItemName: r.ITEM_NAME,
        Marka: r.MARKA,
        Qty: r.QNTY,
        Status: r.STATUS,
        Weight: r.WEIGHT,
        Rate: r.RATE,
        Amount: r.AMOUNT,
        Plant: r.PLANT_CODE,
        PlantCat: r.PLANT_CAT,
        Remarks: r.REMARKS,
      })),
    [reportRows]
  );

  const runReport = async () => {
    setErr('');
    if (!sDate || !eDate) {
      setErr('Starting date and ending date are required.');
      return;
    }
    setLoading(true);
    try {
      const params = {
        comp_code: compCode,
        comp_uid: compUid,
        s_date: toOracleDate(sDate),
        e_date: toOracleDate(eDate),
      };
      if (partyCode) params.code = partyCode;
      if (itemCode.trim()) params.item_code = itemCode.trim();
      if (marka.trim()) params.marka = marka.trim();
      if (plantCode.trim()) params.plant_code = plantCode.trim();
      if (plantCat.trim()) params.plant_cat = plantCat.trim();
      const { data } = await axios.get(`${apiBase}/api/dispatch-challan-list-report`, { params, ...reqOpts });
      setRows(Array.isArray(data) ? data : []);
      setRan(true);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Report failed');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setPartyCode('');
    setPartySearch('');
    setItemCode('');
    setItemSearch('');
    setMarka('');
    setPlantCode('');
    setPlantCat('');
  };

  const shareText = `${compName}\nDispatch challan list\n${toDisplayDate(sDate)} to ${toDisplayDate(eDate)}\n${partyLabel}\n${itemLabel}\n${plantLabel}\n${plantCatLabel}`;

  const hasRows = reportRows.length > 0;

  const filterActionButtons = (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        ← Back
      </button>
      <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runReport()}>
        {loading ? 'Loading…' : 'Run report'}
      </button>
    </>
  );

  const reportActionButtons = (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => setRan(false)}>
        ← Filters
      </button>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Entry
      </button>
      <button
        type="button"
        className="btn btn-export"
        disabled={!hasRows}
        onClick={() =>
          generatePDF('dispatch-challan-list', { rows: reportRows }, pdfMeta).catch((e) =>
            alert(e?.message || String(e))
          )
        }
      >
        Pdf
      </button>
      <button
        type="button"
        className="btn btn-excel"
        disabled={!hasRows}
        onClick={() => downloadExcelRows(excelRows, 'DispatchChallan', `${compName}_DispatchChallan_Checklist`)}
      >
        Excel
      </button>
      <button
        type="button"
        className="btn btn-whatsapp"
        disabled={!hasRows}
        title={hasRows ? 'Share checklist as PDF on WhatsApp' : 'No rows'}
        onClick={() =>
          sharePdfWithWhatsApp('dispatch-challan-list', { rows: reportRows }, pdfMeta, shareText).catch((e) =>
            alert(e?.message || String(e))
          )
        }
      >
        WhatsApp
      </button>
    </>
  );

  /* Fresh report screen after Run */
  if (ran) {
    return (
      <div className="slide slide-22-dispatch-challan-list dc-list-screen">
        <header className="dc-list-screen__head">
          <h2 className="sale-bill-page__title">Dispatch challan checklist — report</h2>
        </header>

        <DcActionBar position="top" label="Report actions">
          {reportActionButtons}
        </DcActionBar>

        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

        <section className="sale-bill-section sale-bill-section--card dc-list-results">
          <div className="dc-list-results__toolbar">
            <p className="sale-bill-totals-summary">
              {reportRows.length} line(s) · Qty {totals.qnty} · Wgt {totals.weight.toFixed(3)} · Amt{' '}
              {totals.amount.toFixed(2)}
            </p>
            <p className="sale-bill-section__hint" style={{ margin: 0 }}>
              {toDisplayDate(sDate)} – {toDisplayDate(eDate)} · {partyLabel} · {itemLabel} ·{' '}
              {marka.trim() ? marka.trim() : 'All markas'} · {plantLabel} · {plantCatLabel}
            </p>
          </div>
          <div className="dc-list-table-wrap dc-list-table-wrap--desktop-only">
            <table className="report-table dc-list-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>No</th>
                  <th>Date</th>
                  <th>Party</th>
                  <th>SO</th>
                  <th>Item</th>
                  <th>Marka</th>
                  <th>Plant</th>
                  <th>P Cat</th>
                  <th className="num">Qty</th>
                  <th>St</th>
                  <th className="num">Weight</th>
                  <th className="num">Rate</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {reportRows.length === 0 ? (
                  <tr>
                    <td colSpan={14}>No rows for selected filters.</td>
                  </tr>
                ) : (
                  reportRows.map((r, i) => (
                    <tr
                      key={`${r.CH_TYPE}-${r.R_NO}-${r.TRN_NO}-${i}`}
                      className="dc-list-row-clickable"
                      title="Open this challan in entry"
                      onClick={() =>
                        onOpenChallan?.({
                          CH_TYPE: r.CH_TYPE,
                          R_NO: r.R_NO,
                        })
                      }
                    >
                      <td>{r.CH_TYPE}</td>
                      <td>{r.R_NO}</td>
                      <td>{r.R_DATE}</td>
                      <td className="dc-list-party-cell" title={`[${r.CODE}] ${r.PARTY_NAME ?? ''}`}>
                        <span className="dc-list-party-line">
                          [{r.CODE}] {r.PARTY_NAME}
                        </span>
                      </td>
                      <td>{r.SO_NO ?? ''}</td>
                      <td>{r.ITEM_CODE}</td>
                      <td>{r.MARKA}</td>
                      <td title={r.PLANT_NAME || undefined}>{r.PLANT_CODE ?? ''}</td>
                      <td>{r.PLANT_CAT ?? ''}</td>
                      <td className="num">{Number(r.QNTY) || ''}</td>
                      <td>{r.STATUS}</td>
                      <td className="num">{Number(r.WEIGHT).toFixed(3)}</td>
                      <td className="num">{Number(r.RATE).toFixed(2)}</td>
                      <td className="num">{Number(r.AMOUNT).toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="dc-list-mobile-cards" aria-label="Checklist lines">
            {reportRows.length === 0 ? (
              <p className="sale-bill-section__hint">No rows for selected filters.</p>
            ) : (
              reportRows.map((r, i) => (
                <button
                  key={`mc-${r.CH_TYPE}-${r.R_NO}-${r.TRN_NO}-${i}`}
                  type="button"
                  className="dc-list-mobile-card"
                  onClick={() =>
                    onOpenChallan?.({
                      CH_TYPE: r.CH_TYPE,
                      R_NO: r.R_NO,
                    })
                  }
                >
                  <div className="dc-list-mobile-card__head">
                    <span>
                      {r.R_DATE} · {r.CH_TYPE}/{r.R_NO}
                    </span>
                    <span>Plant {r.PLANT_CODE || '—'} · {r.PLANT_CAT || '—'}</span>
                  </div>
                  <div className="dc-list-mobile-card__party">
                    [{r.CODE}] {r.PARTY_NAME}
                  </div>
                  <div className="dc-list-mobile-card__item">
                    {r.ITEM_CODE}
                    {r.MARKA ? ` · ${r.MARKA}` : ''}
                    {r.SO_NO ? ` · SO ${r.SO_NO}` : ''}
                  </div>
                  <div className="dc-list-mobile-card__meta">
                    <span>
                      Qty <strong>{Number(r.QNTY) || 0}</strong>
                    </span>
                    <span>
                      Wgt <strong>{Number(r.WEIGHT).toFixed(3)}</strong>
                    </span>
                    <span>
                      Amt <strong>{Number(r.AMOUNT).toFixed(2)}</strong>
                    </span>
                    <span>St {r.STATUS || '—'}</span>
                  </div>
                </button>
              ))
            )}
          </div>
          <p className="sale-bill-section__hint">Tap a card / row to open that challan in the entry screen.</p>
        </section>

        <DcActionBar position="bottom" label="Report actions">
          {reportActionButtons}
        </DcActionBar>
      </div>
    );
  }

  /* Fresh checklist filter screen */
  return (
    <div className="slide slide-22-dispatch-challan-list dc-list-screen">
      <header className="dc-list-screen__head">
        <h2 className="sale-bill-page__title">Dispatch challan checklist</h2>
      </header>

      <DcActionBar position="top" label="Checklist actions">
        {filterActionButtons}
      </DcActionBar>

      <section className="sale-bill-section sale-bill-section--card dc-list-filters">
        <h3 className="sale-bill-section__title">Filters</h3>
        <div className="dc-list-filters-grid">
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Starting date</span>
            <input type="date" className="form-input" value={sDate} onChange={(e) => setSDate(e.target.value)} />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Ending date</span>
            <input type="date" className="form-input" value={eDate} onChange={(e) => setEDate(e.target.value)} />
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Specific party</span>
            <input
              className="form-input"
              placeholder="Search or leave blank for all"
              value={partySearch}
              onChange={(e) => {
                setPartySearch(e.target.value);
                if (!e.target.value.trim()) setPartyCode('');
              }}
            />
            {partySearch.trim() ? (
              <ul className="account-search-list dc-list-filter-list" role="listbox">
                <li
                  role="option"
                  onClick={() => {
                    setPartyCode('');
                    setPartySearch('');
                  }}
                >
                  <em>All parties</em>
                </li>
                {filteredParties.map((p) => {
                  const pc = String(p.CODE ?? p.code);
                  return (
                    <li
                      key={pc}
                      role="option"
                      className={pc === partyCode ? 'account-search-item--hi' : ''}
                      onClick={() => {
                        setPartyCode(pc);
                        setPartySearch(`[${pc}] ${p.NAME ?? p.name}`);
                      }}
                    >
                      <strong>[{pc}]</strong> {highlightMatch(p.NAME ?? p.name, partySearch)}
                    </li>
                  );
                })}
              </ul>
            ) : partyCode ? (
              <p className="account-selected-hint">Selected: {partyLabel}</p>
            ) : null}
          </label>
          <label className="sale-bill-field sale-bill-field--block">
            <span className="sale-bill-field__label">Specific item</span>
            <input
              className="form-input"
              placeholder="Search or leave blank for all"
              value={itemSearch}
              onChange={(e) => {
                setItemSearch(e.target.value);
                if (!e.target.value.trim()) setItemCode('');
              }}
            />
            {itemSearch.trim() ? (
              <ul className="account-search-list dc-list-filter-list" role="listbox">
                <li
                  role="option"
                  onClick={() => {
                    setItemCode('');
                    setItemSearch('');
                  }}
                >
                  <em>All items</em>
                </li>
                {filteredItems.map((it) => {
                  const ic = String(it.ITEM_CODE ?? it.item_code);
                  return (
                    <li
                      key={ic}
                      role="option"
                      className={ic === itemCode ? 'account-search-item--hi' : ''}
                      onClick={() => {
                        setItemCode(ic);
                        setItemSearch(`[${ic}] ${it.ITEM_NAME ?? it.item_name}`);
                      }}
                    >
                      <strong>[{ic}]</strong> {highlightMatch(it.ITEM_NAME ?? it.item_name, itemSearch)}
                    </li>
                  );
                })}
              </ul>
            ) : itemCode ? (
              <p className="account-selected-hint">Selected: {itemLabel}</p>
            ) : null}
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Specific marka</span>
            <input
              className="form-input"
              list="dc-list-markas"
              value={marka}
              placeholder="All markas"
              onChange={(e) => setMarka(e.target.value)}
            />
            <datalist id="dc-list-markas">
              {markas.map((m, i) => (
                <option key={i} value={String(m.MARKA ?? m.marka ?? m)} />
              ))}
            </datalist>
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Plant code</span>
            <select className="form-input" value={plantCode} onChange={(e) => setPlantCode(e.target.value)}>
              <option value="">All plants</option>
              {plants.map((p, i) => {
                const code = String(p.PLANT_CODE ?? p.plant_code ?? '').trim();
                const name = String(p.PLANT_NAME ?? p.plant_name ?? '').trim();
                return (
                  <option key={`${code}-${i}`} value={code}>
                    {name ? `${name} (${code})` : code}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Plant cat</span>
            <select className="form-input" value={plantCat} onChange={(e) => setPlantCat(e.target.value)}>
              <option value="">All plant cats</option>
              {plantCats.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="dc-list-filters-actions">
          <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runReport()}>
            {loading ? 'Loading…' : 'Run report'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={loading} onClick={clearFilters}>
            Clear party / item / marka / plant
          </button>
        </div>
      </section>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
      {!loading ? (
        <p className="sale-bill-section__hint dc-list-run-hint">Set filters and click Run report to open the checklist report.</p>
      ) : null}

      <DcActionBar position="bottom" label="Checklist actions">
        {filterActionButtons}
      </DcActionBar>
    </div>
  );
}
