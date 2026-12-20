import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';
import { downloadExcelRows } from '../utils/excelExport';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';

const reqOpts = { withCredentials: true, timeout: 120000 };

function mapGodown(r) {
  return {
    PLANT_CODE: String(r.PLANT_CODE ?? r.plant_code ?? '').trim(),
    PLANT_NAME: String(r.PLANT_NAME ?? r.plant_name ?? '').trim(),
    PLANT_CAT: String(r.PLANT_CAT ?? r.plant_cat ?? '').trim(),
  };
}

function blankForm() {
  return { PLANT_CODE: '', PLANT_NAME: '', PLANT_CAT: '' };
}

export default function Slide44GodownMaster({ apiBase, formData, userName, onPrev, onReset }) {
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
  const [selectedCode, setSelectedCode] = useState('');
  const [mode, setMode] = useState('');
  const [form, setForm] = useState(blankForm());
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState(false);

  const loadList = useCallback(async () => {
    if (!compCode || compUid == null) return;
    setListLoading(true);
    setErr('');
    try {
      const params = { comp_code: compCode, comp_uid: compUid, user_name: userName || '' };
      const q = String(searchQ).trim();
      if (q) params.q = q;
      const { data } = await axios.get(`${apiBase}/api/godown-master-list`, { params, ...reqOpts });
      setRows(Array.isArray(data) ? data.map(mapGodown) : []);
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
        const { data } = await axios.get(`${apiBase}/api/godown-master-user-permissions`, {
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
    () => rows.find((r) => String(r.PLANT_CODE) === String(selectedCode)) || null,
    [rows, selectedCode]
  );

  const editing = mode === 'add' || mode === 'edit';

  const startAdd = () => {
    if (!perms?.canAdd) {
      alert('You Can Not Add');
      return;
    }
    setMode('add');
    setSelectedCode('');
    setForm(blankForm());
    setErr('');
  };

  const startEdit = (row) => {
    const src = row || selectedRow;
    if (!src) {
      alert('Select a godown from the list first.');
      return;
    }
    if (!perms?.canEdit) {
      alert('You Can Not Edit');
      return;
    }
    setMode('edit');
    setSelectedCode(src.PLANT_CODE);
    setForm({ ...src });
    setErr('');
  };

  const cancelEdit = () => {
    setMode('');
    setForm(selectedRow ? { ...selectedRow } : blankForm());
  };

  const handleSave = async () => {
    if (!editing) return;
    const plant_code = String(form.PLANT_CODE || '').trim().toUpperCase();
    const plant_name = String(form.PLANT_NAME || '').trim().toUpperCase();
    const plant_cat = String(form.PLANT_CAT || '').trim().toUpperCase().slice(0, 1);
    if (!plant_code) {
      setErr('Plant Code Can Not Be Empty');
      return;
    }
    if (!plant_name) {
      setErr('Plant Name Can Not Be Empty');
      return;
    }
    setSaving(true);
    setErr('');
    const payload = {
      comp_code: compCode,
      comp_uid: compUid,
      comp_year: compYear,
      user_name: userName,
      plant_code,
      plant_name,
      plant_cat,
    };
    try {
      if (mode === 'add') await axios.post(`${apiBase}/api/godown-master`, payload, reqOpts);
      else await axios.put(`${apiBase}/api/godown-master`, payload, reqOpts);
      setMode('');
      setSelectedCode(plant_code);
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedRow) {
      alert('Select a godown from the list first.');
      return;
    }
    if (!perms?.canDelete) {
      alert('You Can Not Delete');
      return;
    }
    if (!window.confirm(`Delete godown [${selectedRow.PLANT_CODE}] ${selectedRow.PLANT_NAME}?`)) return;
    setSaving(true);
    setErr('');
    try {
      await axios.delete(`${apiBase}/api/godown-master`, {
        data: {
          comp_code: compCode,
          comp_uid: compUid,
          user_name: userName,
          plant_code: selectedRow.PLANT_CODE,
        },
        ...reqOpts,
      });
      setSelectedCode('');
      setMode('');
      setForm(blankForm());
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const excelRows = rows.map((r, i) => ({
    Sr: i + 1,
    'Godown Code': r.PLANT_CODE,
    Name: r.PLANT_NAME,
    'Group Cat': r.PLANT_CAT,
  }));
  const pdfMeta = { companyName: compName, reportTitle: 'Godown Master List' };
  const hasRows = rows.length > 0;

  if (loading) {
    return (
      <div className="slide slide-44-godown-master">
        <h2 className="sale-bill-page__title">Godown Master</h2>
        <p>Loading…</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (!perms?.canOpen) {
    return (
      <div className="slide slide-44-godown-master">
        <h2 className="sale-bill-page__title">Godown Master</h2>
        <p className="deploy-update-msg deploy-update-msg--err">{err || 'Access denied (F6).'}</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (checklist) {
    return (
      <div className="slide slide-44-godown-master godown-master-screen">
        <div className="account-master-screen__head">
          <div className="account-master-screen__title-row">
            <h2 className="sale-bill-page__title">Godown Master List</h2>
          </div>
          <SessionInfoLine formData={formData} userName={userName} helpReportId="godown-master" />
          <div className="account-master-screen__toolbar">
            <button type="button" className="btn btn-secondary" onClick={() => setChecklist(false)}>
              ← Godown Master
            </button>
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Home
            </button>
            <button
              type="button"
              className="btn btn-export"
              disabled={!hasRows}
              onClick={() => generatePDF('godown-checklist', { rows }, pdfMeta).catch((e) => alert(e?.message || String(e)))}
            >
              Pdf
            </button>
            <button
              type="button"
              className="btn btn-excel"
              disabled={!hasRows}
              onClick={() => downloadExcelRows(excelRows, 'GodownList', `${compName}_Godown_Master_List`)}
            >
              Excel
            </button>
            <button
              type="button"
              className="btn btn-whatsapp"
              disabled={!hasRows}
              onClick={() =>
                sharePdfWithWhatsApp(
                  'godown-checklist',
                  { rows },
                  pdfMeta,
                  `${compName}\nGodown Master List`
                ).catch((e) => alert(e?.message || String(e)))
              }
            >
              WhatsApp
            </button>
          </div>
        </div>
        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
        <div className="godown-master-scroll">
          <div className="account-master-screen__list-wrap godown-master-list-wrap">
            <table className="account-master-table">
              <thead>
                <tr>
                  <th>Sr</th>
                  <th>Godown Code</th>
                  <th>Name</th>
                  <th>Group Cat</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="account-master-table__empty">
                      {listLoading ? 'Loading…' : 'No godowns found.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.PLANT_CODE}>
                      <td>{i + 1}</td>
                      <td>{r.PLANT_CODE}</td>
                      <td>{r.PLANT_NAME}</td>
                      <td>{r.PLANT_CAT || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="account-master-screen__hint">{rows.length} godown{rows.length === 1 ? '' : 's'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="slide slide-44-godown-master godown-master-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">Godown Master</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="godown-master" />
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

      <div className="godown-master-scroll">
        <div className="godown-master-layout">
          <div className="godown-master-list-pane">
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Search</span>
              <input
                className="form-input"
                value={searchQ}
                placeholder="Code, name, or group cat…"
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void loadList();
                  }
                }}
              />
            </label>
            <div className="account-master-screen__list-wrap godown-master-list-wrap">
              <table className="account-master-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Cat</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="account-master-table__empty">
                        {listLoading ? 'Loading…' : 'No godowns found.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const isSel = selectedCode === r.PLANT_CODE;
                      return (
                        <tr
                          key={r.PLANT_CODE}
                          className={isSel ? 'account-master-table__row is-selected' : 'account-master-table__row'}
                          onClick={() => {
                            setSelectedCode(r.PLANT_CODE);
                            if (!editing) setForm({ ...r });
                          }}
                          onDoubleClick={() => startEdit(r)}
                        >
                          <td>{r.PLANT_CODE}</td>
                          <td>{r.PLANT_NAME}</td>
                          <td>{r.PLANT_CAT || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <p className="account-master-screen__hint">
              {rows.length} godown{rows.length === 1 ? '' : 's'}
              {selectedRow ? ` · selected [${selectedRow.PLANT_CODE}] ${selectedRow.PLANT_NAME}` : ''}
            </p>
          </div>

          <form
            className="godown-master-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
          >
            <div className="user-master-form__head">
              <h3>{mode === 'add' ? 'New godown' : mode === 'edit' ? 'Edit godown' : 'Godown details'}</h3>
              <p>Plant code, name, and group cat. Code cannot be changed on Edit.</p>
            </div>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Plant Code</span>
              <input
                className="form-input"
                maxLength={6}
                value={form.PLANT_CODE}
                readOnly={mode !== 'add'}
                onChange={(e) => setForm((prev) => ({ ...prev, PLANT_CODE: e.target.value.toUpperCase() }))}
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Name</span>
              <input
                className="form-input"
                maxLength={40}
                value={form.PLANT_NAME}
                readOnly={!editing}
                onChange={(e) => setForm((prev) => ({ ...prev, PLANT_NAME: e.target.value.toUpperCase() }))}
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Group Cat</span>
              <input
                className="form-input"
                maxLength={1}
                value={form.PLANT_CAT}
                readOnly={!editing}
                onChange={(e) => setForm((prev) => ({ ...prev, PLANT_CAT: e.target.value.toUpperCase() }))}
              />
            </label>
          </form>
        </div>
      </div>
    </div>
  );
}
