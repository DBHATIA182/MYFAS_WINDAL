import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';
import { downloadExcelRows } from '../utils/excelExport';
import { generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';

const reqOpts = { withCredentials: true, timeout: 120000 };

function mapBType(r) {
  return {
    GOD_B_TYPE: String(r.GOD_B_TYPE ?? r.god_b_type ?? '').trim(),
    GOD_ADD1: String(r.GOD_ADD1 ?? r.god_add1 ?? '').trim(),
    GOD_ADD2: String(r.GOD_ADD2 ?? r.god_add2 ?? '').trim(),
    GOD_GST_NO: String(r.GOD_GST_NO ?? r.god_gst_no ?? '').trim(),
    GOD_STATE: String(r.GOD_STATE ?? r.god_state ?? '').trim(),
    GOD_TEL_NO_1: String(r.GOD_TEL_NO_1 ?? r.god_tel_no_1 ?? '').trim(),
    GOD_TEL_NO_2: String(r.GOD_TEL_NO_2 ?? r.god_tel_no_2 ?? '').trim(),
    GOD_FSSAI_NO: String(r.GOD_FSSAI_NO ?? r.god_fssai_no ?? '').trim(),
    SALE_BILL_INIT: String(r.SALE_BILL_INIT ?? r.sale_bill_init ?? '').trim(),
    EINV_COMP_CODE: Number(r.EINV_COMP_CODE ?? r.einv_comp_code ?? 0) || 0,
  };
}

function blankForm(compCode) {
  return {
    GOD_B_TYPE: '',
    GOD_ADD1: '',
    GOD_ADD2: '',
    GOD_GST_NO: '',
    GOD_STATE: '',
    GOD_TEL_NO_1: '',
    GOD_TEL_NO_2: '',
    GOD_FSSAI_NO: '',
    SALE_BILL_INIT: '',
    EINV_COMP_CODE: String(compCode || ''),
  };
}

const FORM_FIELDS = [
  { key: 'GOD_B_TYPE', label: 'B.Type', max: 1, upper: true },
  { key: 'GOD_ADD1', label: 'Address', max: 50 },
  { key: 'GOD_ADD2', label: 'Address', max: 50 },
  { key: 'GOD_GST_NO', label: 'Gst No.', max: 15, upper: true },
  { key: 'GOD_STATE', label: 'State Code', max: 50 },
  { key: 'GOD_TEL_NO_1', label: 'Tel.No.', max: 50 },
  { key: 'GOD_TEL_NO_2', label: 'Tel.No.', max: 50 },
  { key: 'GOD_FSSAI_NO', label: 'Fssai No.', max: 50 },
  { key: 'SALE_BILL_INIT', label: 'Sale Bill Starting Init', max: 10 },
  { key: 'EINV_COMP_CODE', label: 'Einv/Eway Comp Code', max: 4 },
];

export default function Slide46SaleBTypeMaster({ apiBase, formData, userName, onPrev, onReset }) {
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
  const [form, setForm] = useState(() => blankForm(compCode));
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
      const { data } = await axios.get(`${apiBase}/api/sale-btype-master-list`, { params, ...reqOpts });
      setRows(Array.isArray(data) ? data.map(mapBType) : []);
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
        const { data } = await axios.get(`${apiBase}/api/sale-btype-master-user-permissions`, {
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
    () => rows.find((r) => String(r.GOD_B_TYPE) === String(selectedCode)) || null,
    [rows, selectedCode]
  );

  const editing = mode === 'add' || mode === 'edit';

  const formFromRow = (row) => ({
    ...row,
    EINV_COMP_CODE: row.EINV_COMP_CODE ? String(row.EINV_COMP_CODE) : String(compCode || ''),
  });

  const startAdd = () => {
    if (!perms?.canAdd) {
      alert('You Can Not Add');
      return;
    }
    setMode('add');
    setSelectedCode('');
    setForm(blankForm(compCode));
    setErr('');
  };

  const startEdit = (row) => {
    const src = row || selectedRow;
    if (!src) {
      alert('Select a B.Type from the list first.');
      return;
    }
    if (!perms?.canEdit) {
      alert('You Can Not Edit');
      return;
    }
    setMode('edit');
    setSelectedCode(src.GOD_B_TYPE);
    setForm(formFromRow(src));
    setErr('');
  };

  const cancelEdit = () => {
    setMode('');
    setForm(selectedRow ? formFromRow(selectedRow) : blankForm(compCode));
  };

  const handleSave = async () => {
    if (!editing) return;
    const god_b_type = String(form.GOD_B_TYPE || '').trim().toUpperCase();
    if (!god_b_type) {
      setErr('B.Type Can Not Be Empty');
      return;
    }
    setSaving(true);
    setErr('');
    const payload = {
      comp_code: compCode,
      comp_uid: compUid,
      comp_year: compYear,
      user_name: userName,
      god_b_type,
      god_add1: form.GOD_ADD1,
      god_add2: form.GOD_ADD2,
      god_gst_no: form.GOD_GST_NO,
      god_state: form.GOD_STATE,
      god_tel_no_1: form.GOD_TEL_NO_1,
      god_tel_no_2: form.GOD_TEL_NO_2,
      god_fssai_no: form.GOD_FSSAI_NO,
      sale_bill_init: form.SALE_BILL_INIT,
      einv_comp_code: form.EINV_COMP_CODE,
    };
    try {
      if (mode === 'add') await axios.post(`${apiBase}/api/sale-btype-master`, payload, reqOpts);
      else await axios.put(`${apiBase}/api/sale-btype-master`, payload, reqOpts);
      setMode('');
      setSelectedCode(god_b_type);
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedRow) {
      alert('Select a B.Type from the list first.');
      return;
    }
    if (!perms?.canDelete) {
      alert('You Can Not Delete');
      return;
    }
    if (!window.confirm(`Delete B.Type [${selectedRow.GOD_B_TYPE}]?`)) return;
    setSaving(true);
    setErr('');
    try {
      await axios.delete(`${apiBase}/api/sale-btype-master`, {
        data: {
          comp_code: compCode,
          comp_uid: compUid,
          user_name: userName,
          god_b_type: selectedRow.GOD_B_TYPE,
        },
        ...reqOpts,
      });
      setSelectedCode('');
      setMode('');
      setForm(blankForm(compCode));
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const excelRows = rows.map((r, i) => ({
    Sr: i + 1,
    'B.Type': r.GOD_B_TYPE,
    Address: r.GOD_ADD1,
    'Address 2': r.GOD_ADD2,
    'Gst No.': r.GOD_GST_NO,
    'State Code': r.GOD_STATE,
    'Tel.No.': r.GOD_TEL_NO_1,
    'Tel.No. 2': r.GOD_TEL_NO_2,
    'Fssai No.': r.GOD_FSSAI_NO,
  }));
  const pdfMeta = { companyName: compName, reportTitle: 'Sale Bill B.Type List' };
  const hasRows = rows.length > 0;

  if (loading) {
    return (
      <div className="slide slide-46-sale-btype">
        <h2 className="sale-bill-page__title">Sale Bill B.Type Master</h2>
        <p>Loading…</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (!perms?.canOpen) {
    return (
      <div className="slide slide-46-sale-btype">
        <h2 className="sale-bill-page__title">Sale Bill B.Type Master</h2>
        <p className="deploy-update-msg deploy-update-msg--err">{err || 'Access denied (F6).'}</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (checklist) {
    return (
      <div className="slide slide-46-sale-btype sale-btype-screen">
        <div className="account-master-screen__head">
          <div className="account-master-screen__title-row">
            <h2 className="sale-bill-page__title">Sale Bill B.Type List</h2>
          </div>
          <SessionInfoLine formData={formData} userName={userName} helpReportId="sale-btype-master" />
          <div className="account-master-screen__toolbar">
            <button type="button" className="btn btn-secondary" onClick={() => setChecklist(false)}>
              ← B.Type Master
            </button>
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Home
            </button>
            <button
              type="button"
              className="btn btn-export"
              disabled={!hasRows}
              onClick={() => generatePDF('sale-btype-checklist', { rows }, pdfMeta).catch((e) => alert(e?.message || String(e)))}
            >
              Pdf
            </button>
            <button
              type="button"
              className="btn btn-excel"
              disabled={!hasRows}
              onClick={() => downloadExcelRows(excelRows, 'SaleBTypeList', `${compName}_Sale_Bill_BType_List`)}
            >
              Excel
            </button>
            <button
              type="button"
              className="btn btn-whatsapp"
              disabled={!hasRows}
              onClick={() =>
                sharePdfWithWhatsApp(
                  'sale-btype-checklist',
                  { rows },
                  pdfMeta,
                  `${compName}\nSale Bill B.Type List`
                ).catch((e) => alert(e?.message || String(e)))
              }
            >
              WhatsApp
            </button>
          </div>
        </div>
        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
        <div className="sale-btype-scroll">
          <div className="account-master-screen__list-wrap sale-btype-list-wrap">
            <table className="account-master-table">
              <thead>
                <tr>
                  <th>Sr</th>
                  <th>B.Type</th>
                  <th>Address</th>
                  <th>Gst No.</th>
                  <th>State</th>
                  <th>Tel.No.</th>
                  <th>Fssai No.</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="account-master-table__empty">
                      {listLoading ? 'Loading…' : 'No B.Type found.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => (
                    <tr key={r.GOD_B_TYPE}>
                      <td>{i + 1}</td>
                      <td>{r.GOD_B_TYPE}</td>
                      <td>{[r.GOD_ADD1, r.GOD_ADD2].filter(Boolean).join(', ') || '—'}</td>
                      <td>{r.GOD_GST_NO || '—'}</td>
                      <td>{r.GOD_STATE || '—'}</td>
                      <td>{[r.GOD_TEL_NO_1, r.GOD_TEL_NO_2].filter(Boolean).join(', ') || '—'}</td>
                      <td>{r.GOD_FSSAI_NO || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="account-master-screen__hint">
            {rows.length} B.Type{rows.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="slide slide-46-sale-btype sale-btype-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">Sale Bill B.Type Master</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="sale-btype-master" />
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

      <div className="sale-btype-scroll">
        <div className="sale-btype-layout">
          <div className="sale-btype-list-pane">
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Search</span>
              <input
                className="form-input"
                value={searchQ}
                placeholder="B.Type, address, GST, or init…"
                onChange={(e) => setSearchQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void loadList();
                  }
                }}
              />
            </label>
            <div className="account-master-screen__list-wrap sale-btype-list-wrap">
              <table className="account-master-table">
                <thead>
                  <tr>
                    <th>B.Type</th>
                    <th>Address</th>
                    <th>Init</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="account-master-table__empty">
                        {listLoading ? 'Loading…' : 'No B.Type found.'}
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const isSel = selectedCode === r.GOD_B_TYPE;
                      return (
                        <tr
                          key={r.GOD_B_TYPE}
                          className={isSel ? 'account-master-table__row is-selected' : 'account-master-table__row'}
                          onClick={() => {
                            setSelectedCode(r.GOD_B_TYPE);
                            if (!editing) setForm(formFromRow(r));
                          }}
                          onDoubleClick={() => startEdit(r)}
                        >
                          <td>{r.GOD_B_TYPE}</td>
                          <td>{r.GOD_ADD1 || '—'}</td>
                          <td>{r.SALE_BILL_INIT || '—'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <p className="account-master-screen__hint">
              {rows.length} B.Type{rows.length === 1 ? '' : 's'}
              {selectedRow ? ` · selected [${selectedRow.GOD_B_TYPE}]` : ''}
            </p>
          </div>

          <form
            className="sale-btype-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSave();
            }}
          >
            <div className="user-master-form__head">
              <h3>{mode === 'add' ? 'New B.Type' : mode === 'edit' ? 'Edit B.Type' : 'B.Type details'}</h3>
              <p>B.Type is 1 character and cannot be changed on Edit.</p>
            </div>
            {FORM_FIELDS.map((f) => (
              <label className="sale-bill-field" key={f.key}>
                <span className="sale-bill-field__label">{f.label}</span>
                <input
                  className="form-input"
                  maxLength={f.max}
                  value={form[f.key]}
                  readOnly={f.key === 'GOD_B_TYPE' ? mode !== 'add' : !editing}
                  onChange={(e) => {
                    const raw = f.upper ? e.target.value.toUpperCase() : e.target.value;
                    setForm((prev) => ({ ...prev, [f.key]: raw }));
                  }}
                />
              </label>
            ))}
          </form>
        </div>
      </div>
    </div>
  );
}
