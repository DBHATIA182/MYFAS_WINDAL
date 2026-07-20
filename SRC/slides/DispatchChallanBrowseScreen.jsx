import React, { useMemo, useState } from 'react';
import axios from 'axios';
import { toInputDateString, toOracleDate, toDisplayDate } from '../utils/dateFormat';
import { DcActionBar } from '../components/DispatchChallanActionBar';
import { filterCodeNameCityRows } from '../utils/masterSearchFilter';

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

function mapRow(r) {
  return {
    CH_TYPE: String(r.CH_TYPE ?? r.ch_type ?? '').trim(),
    R_NO: r.R_NO ?? r.r_no,
    R_DATE: toDisplayDate(toInputDateString(r.R_DATE ?? r.r_date)),
    CODE: r.CODE ?? r.code,
    NAME: r.NAME ?? r.name ?? '',
    REMARKS: r.REMARKS ?? r.remarks ?? '',
    PLANT_CODE: r.PLANT_CODE ?? r.plant_code ?? '',
    TOT_QNTY: Number(r.TOT_QNTY ?? r.tot_qnty ?? 0),
    TOT_WEIGHT: Number(r.TOT_WEIGHT ?? r.tot_weight ?? 0),
    TOT_AMOUNT: Number(r.TOT_AMOUNT ?? r.tot_amount ?? 0),
  };
}

/**
 * Dispatch challan List — header rows by date / party; click opens entry for edit or delete.
 */
export default function DispatchChallanBrowseScreen({
  apiBase,
  formData,
  lookups,
  canEdit = true,
  canDelete = true,
  onClose,
  onOpenChallan,
}) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;

  const [sDate, setSDate] = useState(() => toInputDateString(formData.comp_s_dt ?? formData.COMP_S_DT));
  const [eDate, setEDate] = useState(() => toInputDateString(formData.comp_e_dt ?? formData.COMP_E_DT));
  const [partyCode, setPartyCode] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ran, setRan] = useState(false);

  const parties = lookups?.parties || [];

  const filteredParties = useMemo(
    () => filterCodeNameCityRows(parties, partySearch, 50),
    [partySearch, parties]
  );

  const listRows = useMemo(() => rows.map(mapRow), [rows]);

  const partyLabel = useMemo(() => {
    if (!partyCode) return 'All parties';
    const p = parties.find((x) => String(x.CODE ?? x.code) === String(partyCode));
    return p ? `[${partyCode}] ${p.NAME ?? p.name}` : String(partyCode);
  }, [partyCode, parties]);

  const runList = async () => {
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
      const { data } = await axios.get(`${apiBase}/api/dispatch-challan-list`, { params, ...reqOpts });
      setRows(Array.isArray(data) ? data : []);
      setRan(true);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'List failed');
    } finally {
      setLoading(false);
    }
  };

  const clearParty = () => {
    setPartyCode('');
    setPartySearch('');
  };

  const openRow = (row, openMode) => {
    onOpenChallan?.(
      { CH_TYPE: row.CH_TYPE, R_NO: row.R_NO },
      openMode === 'delete' ? 'delete' : 'edit'
    );
  };

  return (
    <div className="slide slide-22-dispatch-challan-list dc-list-screen">
      <header className="dc-list-screen__head">
        <h2 className="sale-bill-page__title">Dispatch challan list</h2>
      </header>

      <DcActionBar position="top" label="List actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          ← Back
        </button>
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runList()}>
          {loading ? 'Loading…' : 'Search'}
        </button>
      </DcActionBar>

      <section className="sale-bill-section sale-bill-section--card dc-list-filters">
        <h3 className="sale-bill-section__title">Search</h3>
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
            <span className="sale-bill-field__label">Party</span>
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
                    clearParty();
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
        </div>
        <div className="dc-list-filters-actions">
          <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runList()}>
            {loading ? 'Loading…' : 'Search'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={loading} onClick={clearParty}>
            Clear party
          </button>
        </div>
        <p className="sale-bill-section__hint">
          Click a row to edit. Use Delete on a row to open that challan in delete mode.
        </p>
      </section>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

      {ran ? (
        <section className="sale-bill-section sale-bill-section--card dc-list-results">
          <div className="dc-list-results__toolbar">
            <p className="sale-bill-totals-summary">
              {listRows.length} challan(s) · {toDisplayDate(sDate)} – {toDisplayDate(eDate)} · {partyLabel}
            </p>
          </div>
          <div className="dc-list-table-wrap dc-list-table-wrap--desktop-only">
            <table className="report-table dc-list-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>No</th>
                  <th>Party</th>
                  <th>Plant</th>
                  <th className="num">Qty</th>
                  <th className="num">Weight</th>
                  <th className="num">Amount</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {listRows.length === 0 ? (
                  <tr>
                    <td colSpan={9}>No challans for selected filters.</td>
                  </tr>
                ) : (
                  listRows.map((r, i) => (
                    <tr
                      key={`${r.CH_TYPE}-${r.R_NO}-${i}`}
                      className="dc-list-row-clickable"
                      title="Open in edit mode"
                      onClick={() => openRow(r, 'edit')}
                    >
                      <td>{r.R_DATE}</td>
                      <td>{r.CH_TYPE}</td>
                      <td>{r.R_NO}</td>
                      <td className="dc-list-party-cell" title={`[${r.CODE}] ${r.NAME}`}>
                        <span className="dc-list-party-line">
                          [{r.CODE}] {r.NAME}
                        </span>
                      </td>
                      <td>{r.PLANT_CODE}</td>
                      <td className="num">{Number(r.TOT_QNTY) || ''}</td>
                      <td className="num">{Number(r.TOT_WEIGHT).toFixed(3)}</td>
                      <td className="num">{Number(r.TOT_AMOUNT).toFixed(2)}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <div className="dc-list-row-actions">
                          {canEdit ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openRow(r, 'edit')}
                            >
                              Edit
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => openRow(r, 'delete')}
                            >
                              Delete
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="dc-list-mobile-cards" aria-label="Challan list">
            {listRows.length === 0 ? (
              <p className="sale-bill-section__hint">No challans for selected filters.</p>
            ) : (
              listRows.map((r, i) => (
                <div key={`mb-${r.CH_TYPE}-${r.R_NO}-${i}`} className="dc-list-mobile-card dc-list-mobile-card--static">
                  <button type="button" className="dc-list-mobile-card__main" onClick={() => openRow(r, 'edit')}>
                    <div className="dc-list-mobile-card__head">
                      <span>
                        {r.R_DATE} · {r.CH_TYPE}/{r.R_NO}
                      </span>
                      <span>Plant {r.PLANT_CODE || '—'}</span>
                    </div>
                    <div className="dc-list-mobile-card__party">
                      [{r.CODE}] {r.NAME}
                    </div>
                    <div className="dc-list-mobile-card__meta">
                      <span>
                        Qty <strong>{Number(r.TOT_QNTY) || 0}</strong>
                      </span>
                      <span>
                        Wgt <strong>{Number(r.TOT_WEIGHT).toFixed(3)}</strong>
                      </span>
                      <span>
                        Amt <strong>{Number(r.TOT_AMOUNT).toFixed(2)}</strong>
                      </span>
                    </div>
                  </button>
                  <div className="dc-list-row-actions dc-list-mobile-card__actions">
                    {canEdit ? (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openRow(r, 'edit')}>
                        Edit
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button type="button" className="btn btn-danger btn-sm" onClick={() => openRow(r, 'delete')}>
                        Delete
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      <DcActionBar position="bottom" label="List actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          ← Back
        </button>
      </DcActionBar>
    </div>
  );
}
