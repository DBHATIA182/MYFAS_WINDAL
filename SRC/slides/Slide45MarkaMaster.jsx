import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';
import { downloadExcelRows } from '../utils/excelExport';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';

const reqOpts = { withCredentials: true, timeout: 120000 };

function mapMarka(r) {
  return {
    MARKA: String(r.MARKA ?? r.marka ?? '').trim(),
    MIN_RATE: Number(r.MIN_RATE ?? r.min_rate ?? 0) || 0,
    MAX_RATE: Number(r.MAX_RATE ?? r.max_rate ?? 0) || 0,
  };
}

function blankForm() {
  return { MARKA: '', MIN_RATE: '', MAX_RATE: '' };
}

function rateText(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0.00';
  return n.toFixed(2);
}

export default function Slide45MarkaMaster({ apiBase, formData, userName, onPrev, onReset }) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compYear = Number(formData.comp_year ?? formData.COMP_YEAR ?? 0) || 0;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? 'Company';

  const [perms, setPerms] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [err, setErr] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [selectedMarka, setSelectedMarka] = useState('');
  const [mode, setMode] = useState('');
  const [form, setForm] = useState(blankForm());
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState(false);

  const hasRates = !!perms?.hasRates;

  const loadList = useCallback(async () => {
    if (!compCode || compUid == null) return;
    setListLoading(true);
    setErr('');
    try {
      const params = { comp_code: compCode, comp_uid: compUid, user_name: userName || '' };
      const q = String(searchQ).trim();
      if (q) params.q = q;
      const { data } = await axios.get(`${apiBase}/api/marka-master-list`, { params, ...reqOpts });
      setRows(Array.isArray(data) ? data.map(mapMarka) : []);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Load failed');
      setRows([]);
    } finally {
      setListLoading(false);
    }
  }, [apiBase, compCode, compUid, searchQ, userName]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const { data } = await axios.get(`${apiBase}/api/marka-master-user-permissions`, {
          params: { comp_uid: compUid, user_name: userName || '' },
          ...reqOpts,
        });
        if (!cancelled) setPerms(data);
      } catch (e) {
        if (!cancelled) setErr(e?.response?.data?.error || e.message || 'Load failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, compUid, userName]);

  useEffect(() => {
    if (loading || !perms?.canOpen) return;
    void loadList();
  }, [loading, perms?.canOpen, loadList]);

  const selectedRow = useMemo(
    () => rows.find((r) => String(r.MARKA) === String(selectedMarka)) || null,
    [rows, selectedMarka]
  );

  const editing = mode === 'add' || mode === 'edit';

  const startAdd = () => {
    if (!perms?.canAdd) {
      alert('You Can Not Add');
      return;
    }
    setMode('add');
    setSelectedMarka('');
    setForm(blankForm());
    setErr('');
  };

  const startEdit = (row) => {
    const src = row || selectedRow;
    if (!src) {
      alert('Select a marka from the list first.');
      return;
    }
    if (!perms?.canEdit) {
      alert('You Can Not Edit');
      return;
    }
    setMode('edit');
    setSelectedMarka(src.MARKA);
    setForm({
      MARKA: src.MARKA,
      MIN_RATE: rateText(src.MIN_RATE),
      MAX_RATE: rateText(src.MAX_RATE),
    });
    setErr('');
  };

  const cancelEdit = () => {
    setMode('');
    setForm(
      selectedRow
        ? { MARKA: selectedRow.MARKA, MIN_RATE: rateText(selectedRow.MIN_RATE), MAX_RATE: rateText(selectedRow.MAX_RATE) }
        : blankForm()
    );
  };

  const handleSave = async () => {
    if (!editing) return;
    const marka = String(form.MARKA || '').trim().toUpperCase();
    if (!marka) {
      setErr('Marka Can Not Be Empty');
      return;
    }
    setSaving(true);
    setErr('');
    const payload = {
      comp_code: compCode,
      comp_uid: compUid,
      comp_year: compYear,
      user_name: userName,
      marka,
      min_rate: form.MIN_RATE,
      max_rate: form.MAX_RATE,
    };
    try {
      if (mode === 'add') await axios.post(`${apiBase}/api/marka-master`, payload, reqOpts);
      else await axios.put(`${apiBase}/api/marka-master`, payload, reqOpts);
      setMode('');
      setSelectedMarka(marka);
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedRow) {
      alert('Select a marka from the list first.');
      return;
    }
    if (!perms?.canDelete) {
      alert('You Can Not Delete');
      return;
    }
    if (!window.confirm(`Delete marka [${selectedRow.MARKA}]?`)) return;
    setSaving(true);
    setErr('');
    try {
      await axios.delete(`${apiBase}/api/marka-master`, {
        data: {
          comp_code: compCode,
          comp_uid: compUid,
          user_name: userName,
          marka: selectedRow.MARKA,
        },
        ...reqOpts,
      });
      setSelectedMarka('');
      setMode('');
      setForm(blankForm());
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const excelRows = rows.map((r, i) => {
    const row = { Sr: i + 1, Marka: r.MARKA };
    if (hasRates) {
      row['Min Rate'] = Number(r.MIN_RATE) || 0;
      row['Max Rate'] = Number(r.MAX_RATE) || 0;
    }
    return row;
  });
  const pdfMeta = { companyName: compName, reportTitle: 'Marka Master List', hasRates };
  const hasRows = rows.length > 0;
  const listCols = hasRates ? 4 : 2;

  if (loading) {
    return (
      <div className="slide slide-45-marka-master">
        <h2 className="sale-bill-page__title">Marka Master</h2>
        <p>Loading…</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (!perms?.canOpen) {
    return (
      <div className="slide slide-45-marka-master">
        <h2 className="sale-bill-page__title">Marka Master</h2>
        <p className="deploy-update-msg deploy-update-msg--err">{err || 'Access denied (F6).'}</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (checklist) {
    return (
      <div className="slide slide-45-marka-master marka-master-screen">
        <div className="account-master-screen__head">
          <div className="account-master-screen__title-row">
            <h2 className="sale-bill-page__title">Marka Master List</h2>
          </div>
          <SessionInfoLine formData={formData} userName={userName} helpReportId="marka-master" />
          <div className="account-master-screen__toolbar">
            <button type="button" className="btn btn-secondary" onClick={() => setChecklist(false)}>
              ← Marka Master
            </button>
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Home
            </button>
            <button
              type="button"
              className="btn btn-export"
              disabled={!hasRows}
              onClick={() => generatePDF('marka-checklist', { rows, hasRates }, pdfMeta).catch((e) => alert(e?.message || String(e)))}
            >
              Pdf
            </button>
            <button
              type="button"
              className="btn btn-excel"
              disabled={!hasRows}
              onClick={() => downloadExcelRows(excelRows, 'MarkaList', `${compName}_Marka_Master_List`)}
            >
              Excel
            </button>
            <button
              type="button"
              className="btn btn-whatsapp"
              disabled={!hasRows}
              onClick={() =>
                sharePdfWithWhatsApp(
                  'marka-checklist',
                  { rows, hasRates },
                  pdfMeta,
                  `${compName}\nMarka Master List`
                ).catch((e) => alert(e?.message || String(e)))
              }
            >
              WhatsApp
            </button>
          </div>
        </div>
        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
        <div className="marka-master-scroll">
          <div className="account-master-screen__list-wrap marka-master-list-wrap">
            <table className="account-master-table">
              <thead>
                <tr>
                  <th>Sr</th>
                  <th>Marka</th>
                  {hasRates ? <th>Min Rate</th> : null}
                  {hasRates ? <th>Max Rate</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={listCols} className="account-master-table__empty">
                      {listLoading ? 'Loading…' : 'No marka found.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.MARKA}>
                      <td>{i + 1}</td>
                      <td>{r.MARKA}</td>
                      {hasRates ? <td>{rateText(r.MIN_RATE)}</td> : null}
                      {hasRates ? <td>{rateText(r.MAX_RATE)}</td> : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="account-master-screen__hint">
            {rows.length} marka{rows.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="slide slide-45-marka-master marka-master-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">Marka Master</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="marka-master" />
        <div className="account-master-screen__toolbar">
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Home
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void loadList()} disabled={listLoading}>
            {listLoading ? 'Loading…' : 'Refresh'}
          </button>
          {perms?.canAdd ? (
            <button type="button" className="btn btn-primary" onClick={startAdd} disabled={saving}>
              Add
            </button>
          ) : null}
          {perms?.canEdit ? (
            <button type="button" className="btn btn-primary" disabled={!selectedRow || saving} onClick={() => startEdit()}>
              Edit
            </button>
          ) : null}
          {perms?.canDelete ? (
            <button type="button" className="btn btn-danger" disabled={!selectedRow || saving} onClick={() => void handleDelete()}>
              Delete
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!editing || saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={!editing || saving} onClick={cancelEdit}>
            Cancel
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setChecklist(true)}>
            ChkList
          </button>
        </div>
      </div>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

      <div className="marka-master-scroll">
        <div className="marka-master-layout">
          <div className="marka-master-list-pane">
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Search</span>
              <input
                className="form-input"
                value={searchQ}
                placeholder="Marka…"
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void loadList();
                  }
                }}
              />
            </label>
            <div className="account-master-screen__list-wrap marka-master-list-wrap">
              <table className="account-master-table">
                <thead>
                  <tr>
                    <th>Marka</th>
                    {hasRates ? <th>Min Rate</th> : null}
                    {hasRates ? <th>Max Rate</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={hasRates ? 3 : 1} className="account-master-table__empty">
                        {listLoading ? 'Loading…' : 'No marka found.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const isSel = selectedMarka === r.MARKA;
                      return (
                        <tr
                          key={r.MARKA}
                          className={isSel ? 'account-master-table__row is-selected' : 'account-master-table__row'}
                          onClick={() => {
                            setSelectedMarka(r.MARKA);
                            if (!editing) {
                              setForm({
                                MARKA: r.MARKA,
                                MIN_RATE: rateText(r.MIN_RATE),
                                MAX_RATE: rateText(r.MAX_RATE),
                              });
                            }
                          }}
                          onDoubleClick={() => startEdit(r)}
                        >
                          <td>{r.MARKA}</td>
                          {hasRates ? <td>{rateText(r.MIN_RATE)}</td> : null}
                          {hasRates ? <td>{rateText(r.MAX_RATE)}</td> : null}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <p className="account-master-screen__hint">
              {rows.length} marka{rows.length === 1 ? '' : 's'}
              {selectedRow ? ` · selected [${selectedRow.MARKA}]` : ''}
            </p>
          </div>

          <form
            className="marka-master-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
          >
            <div className="user-master-form__head">
              <h3>{mode === 'add' ? 'New marka' : mode === 'edit' ? 'Edit marka' : 'Marka details'}</h3>
              <p>
                {hasRates
                  ? 'Marka, min rate, and max rate. Marka cannot be changed on Edit.'
                  : 'Marka name. Marka cannot be changed on Edit.'}
              </p>
            </div>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Marka</span>
              <input
                className="form-input"
                maxLength={40}
                value={form.MARKA}
                readOnly={mode !== 'add'}
                onChange={(e) => setForm((prev) => ({ ...prev, MARKA: e.target.value.toUpperCase() }))}
              />
            </label>
            {hasRates ? (
              <>
                <label className="sale-bill-field">
                  <span className="sale-bill-field__label">Min Rate</span>
                  <input
                    className="form-input"
                    inputMode="decimal"
                    value={form.MIN_RATE}
                    readOnly={!editing}
                    onChange={(e) => setForm((prev) => ({ ...prev, MIN_RATE: e.target.value }))}
                  />
                </label>
                <label className="sale-bill-field">
                  <span className="sale-bill-field__label">Max Rate</span>
                  <input
                    className="form-input"
                    inputMode="decimal"
                    value={form.MAX_RATE}
                    readOnly={!editing}
                    onChange={(e) => setForm((prev) => ({ ...prev, MAX_RATE: e.target.value }))}
                  />
                </label>
              </>
            ) : null}
          </form>
        </div>
      </div>
    </div>
  );
}
