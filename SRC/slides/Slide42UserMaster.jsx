import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';

const reqOpts = { withCredentials: true, timeout: 120000 };
const TOKEN_KEY = 'windal_user_master_token';

function clearStoredUnlock() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

const RIGHT_MODULES = [
  { key: 'F1', label: 'Sale' },
  { key: 'F2', label: 'Purchase' },
  { key: 'F3', label: 'Voucher' },
  { key: 'F4', label: 'Master' },
  { key: 'F5', label: 'Production' },
  { key: 'F6', label: 'Other Masters' },
  { key: 'F7', label: 'Bikri' },
  { key: 'F8', label: 'Stock' },
  { key: 'F9', label: 'Tds' },
  { key: 'F10', label: 'Cash Receipt' },
  { key: 'F11', label: 'Dispatch Challan' },
  { key: 'F12', label: 'Sales Order' },
  { key: 'F13', label: 'Purchase Order' },
];

const RIGHT_COLS = ['Access', 'Add', 'Edit', 'Delete'];

function emptyFlags() {
  const flags = {};
  RIGHT_MODULES.forEach((m) => {
    flags[m.key] = '0000';
  });
  return flags;
}

function blankForm(userNo = 0) {
  return {
    USER_NO: userNo,
    USER_NAME: '',
    ...emptyFlags(),
    SUPERVISOR: '',
    F_DATE: '',
    F_DAYS: 0,
    COMP_CODE: 0,
    APPROVE_SO: '',
    ACCESS_REPORTS: '',
    RESET_PW: 'N',
    HAS_PW: 'N',
  };
}

function flagAt(flags, key, idx) {
  return String(flags[key] || '0000').charAt(idx) === '1';
}

function setFlagAt(flags, key, idx, on) {
  const chars = String(flags[key] || '0000')
    .padEnd(4, '0')
    .slice(0, 4)
    .split('');
  chars[idx] = on ? '1' : '0';
  return { ...flags, [key]: chars.join('') };
}

function mapUser(r) {
  const row = blankForm(Number(r.USER_NO ?? r.user_no ?? 0) || 0);
  row.USER_NAME = String(r.USER_NAME ?? r.user_name ?? '').trim();
  RIGHT_MODULES.forEach((m) => {
    row[m.key] = String(r[m.key] ?? r[m.key.toLowerCase()] ?? '0000')
      .padEnd(4, '0')
      .slice(0, 4);
  });
  row.SUPERVISOR = String(r.SUPERVISOR ?? r.supervisor ?? '').trim();
  row.F_DATE = String(r.F_DATE ?? r.f_date ?? '').slice(0, 10);
  row.F_DAYS = Number(r.F_DAYS ?? r.f_days ?? 0) || 0;
  row.COMP_CODE = Number(r.COMP_CODE ?? r.comp_code ?? 0) || 0;
  row.APPROVE_SO = String(r.APPROVE_SO ?? r.approve_so ?? '').trim();
  row.ACCESS_REPORTS = String(r.ACCESS_REPORTS ?? r.access_reports ?? '').trim();
  row.HAS_PW = String(r.HAS_PW ?? r.has_pw ?? 'N').trim() === 'Y' ? 'Y' : 'N';
  row.RESET_PW = 'N';
  return row;
}

export default function Slide42UserMaster({ apiBase, formData, userName, onPrev, onReset }) {
  const [token, setToken] = useState('');
  const [adminPw, setAdminPw] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState('');
  const [form, setForm] = useState(blankForm());
  const [selectedNo, setSelectedNo] = useState(0);
  const [saving, setSaving] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  const authHeaders = useMemo(
    () => ({ ...reqOpts, headers: { 'X-User-Master-Token': token } }),
    [token]
  );

  const loadList = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErr('');
    try {
      const { data } = await axios.get(`${apiBase}/api/user-master-list`, authHeaders);
      setRows(Array.isArray(data) ? data.map(mapUser) : []);
    } catch (e) {
      const status = e?.response?.status;
      const msg = e?.response?.data?.error || e.message || 'Load failed';
      if (status === 403) {
        setToken('');
        setErr('');
      } else {
        setErr(msg);
      }
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [apiBase, authHeaders, token]);

  useEffect(() => {
    clearStoredUnlock();
    return () => {
      clearStoredUnlock();
    };
  }, []);

  useEffect(() => {
    if (token) void loadList();
  }, [token, loadList]);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toUpperCase();
    if (!q) return rows;
    return rows.filter(
      (r) => String(r.USER_NO).includes(q) || String(r.USER_NAME || '').toUpperCase().includes(q)
    );
  }, [rows, searchQ]);

  const selectedRow = useMemo(
    () => rows.find((r) => Number(r.USER_NO) === Number(selectedNo)) || null,
    [rows, selectedNo]
  );

  const unlock = async (e) => {
    e.preventDefault();
    setUnlocking(true);
    setErr('');
    try {
      const { data } = await axios.post(
        `${apiBase}/api/user-master/unlock`,
        { admin_password: adminPw },
        reqOpts
      );
      const next = String(data?.token || '');
      if (!next) throw new Error('Unlock failed');
      setToken(next);
      setAdminPw('');
    } catch (ex) {
      setErr(ex?.response?.data?.error || ex.message || 'Invalid Password');
    } finally {
      setUnlocking(false);
    }
  };

  const startAdd = async () => {
    setErr('');
    try {
      const { data } = await axios.get(`${apiBase}/api/user-master-next-no`, authHeaders);
      const nextNo = Number(data?.user_no ?? data?.USER_NO ?? 0) || 0;
      setMode('add');
      setSelectedNo(0);
      setForm(blankForm(nextNo));
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Could not start Add');
    }
  };

  const startEdit = (row) => {
    const src = row || selectedRow;
    if (!src) {
      alert('Select a user from the list first.');
      return;
    }
    setMode('edit');
    setSelectedNo(src.USER_NO);
    setForm({ ...src, RESET_PW: 'N' });
  };

  const handleDelete = async () => {
    if (!selectedRow) {
      alert('Select a user from the list first.');
      return;
    }
    if (!window.confirm(`Delete user [${selectedRow.USER_NO}] ${selectedRow.USER_NAME}?`)) return;
    setSaving(true);
    setErr('');
    try {
      await axios.delete(`${apiBase}/api/user-master`, {
        ...authHeaders,
        data: { user_no: selectedRow.USER_NO },
      });
      setSelectedNo(0);
      setMode('');
      setForm(blankForm());
      await loadList();
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Delete failed');
    } finally {
      setSaving(false);
    }
  };

  const cancelEdit = () => {
    setMode('');
    setForm(selectedRow ? { ...selectedRow, RESET_PW: 'N' } : blankForm());
  };

  const handleSave = async (e) => {
    e?.preventDefault?.();
    if (mode !== 'add' && mode !== 'edit') return;
    if (!String(form.USER_NAME || '').trim()) {
      setErr('User Name Should Not Blank');
      return;
    }
    setSaving(true);
    setErr('');
    const payload = {
      user_no: form.USER_NO,
      user_name: form.USER_NAME,
      f1: form.F1,
      f2: form.F2,
      f3: form.F3,
      f4: form.F4,
      f5: form.F5,
      f6: form.F6,
      f7: form.F7,
      f8: form.F8,
      f9: form.F9,
      f10: form.F10,
      f11: form.F11,
      f12: form.F12,
      f13: form.F13,
      supervisor: form.SUPERVISOR,
      f_date: form.F_DATE,
      f_days: form.F_DAYS,
      comp_code: form.COMP_CODE,
      approve_so: form.APPROVE_SO,
      access_reports: form.ACCESS_REPORTS,
      reset_pw: form.RESET_PW,
    };
    try {
      if (mode === 'add') await axios.post(`${apiBase}/api/user-master`, payload, authHeaders);
      else await axios.put(`${apiBase}/api/user-master`, payload, authHeaders);
      const savedNo = form.USER_NO;
      setMode('');
      await loadList();
      setSelectedNo(savedNo);
    } catch (ex) {
      setErr(ex?.response?.data?.error || ex.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const editing = mode === 'add' || mode === 'edit';

  if (!token) {
    return (
      <div className="slide slide-42-user-master user-master-screen">
        <div className="account-master-screen__head">
          <div className="account-master-screen__title-row">
            <h2 className="sale-bill-page__title">User Master</h2>
          </div>
          <SessionInfoLine formData={formData} userName={userName} helpReportId="user-master" />
          <div className="account-master-screen__toolbar">
            <button type="button" className="btn btn-secondary" onClick={onPrev}>
              ← Back
            </button>
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Home
            </button>
          </div>
        </div>
        <div className="user-master-scroll">
          <form className="user-master-unlock" onSubmit={unlock}>
            <h3>Administrator Password</h3>
            <p>Enter the administrator password to open User Master.</p>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Password</span>
              <input
                className="form-input"
                type="password"
                maxLength={6}
                autoFocus
                value={adminPw}
                onChange={(e) => setAdminPw(e.target.value)}
              />
            </label>
            {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
            <button type="submit" className="btn btn-primary" disabled={unlocking}>
              {unlocking ? 'Checking…' : 'Continue'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="slide slide-42-user-master user-master-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">User Master</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="user-master" />
        <div className="account-master-screen__toolbar">
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Home
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void loadList()} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void startAdd()} disabled={saving}>
            Add
          </button>
          <button type="button" className="btn btn-primary" disabled={!selectedRow || saving} onClick={() => startEdit()}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={!selectedRow || saving}
            onClick={() => void handleDelete()}
          >
            Delete
          </button>
          <button type="button" className="btn btn-primary" disabled={!editing || saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={!editing || saving} onClick={cancelEdit}>
            Cancel
          </button>
        </div>
      </div>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

      <div className="user-master-scroll">
      <div className="user-master-layout">
        <div className="user-master-list-pane">
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Search</span>
            <input
              className="form-input"
              value={searchQ}
              placeholder="User no or name…"
              onChange={(e) => setSearchQ(e.target.value)}
            />
          </label>
          <div className="account-master-screen__list-wrap user-master-list-wrap">
            <table className="account-master-table">
              <thead>
                <tr>
                  <th>No</th>
                  <th>User Name</th>
                  <th>Supervisor</th>
                  <th>Password</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="account-master-table__empty">
                      {loading ? 'Loading…' : 'No users found.'}
                    </td>
                  </tr>
                ) : (
                  filtered.map((r) => {
                    const isSel = Number(selectedNo) === Number(r.USER_NO);
                    return (
                      <tr
                        key={r.USER_NO}
                        className={isSel ? 'account-master-table__row is-selected' : 'account-master-table__row'}
                        onClick={() => {
                          setSelectedNo(r.USER_NO);
                          if (!editing) setForm({ ...r, RESET_PW: 'N' });
                        }}
                        onDoubleClick={() => startEdit(r)}
                      >
                        <td>{r.USER_NO}</td>
                        <td>{r.USER_NAME}</td>
                        <td>{r.SUPERVISOR || '—'}</td>
                        <td>{r.HAS_PW === 'Y' ? 'Set' : 'Blank'}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <div className="user-master-user-cards">
            {filtered.length === 0 ? (
              <p className="account-master-screen__hint">{loading ? 'Loading…' : 'No users found.'}</p>
            ) : (
              filtered.map((r) => {
                const isSel = Number(selectedNo) === Number(r.USER_NO);
                return (
                  <button
                    type="button"
                    key={r.USER_NO}
                    className={isSel ? 'user-master-user-card is-selected' : 'user-master-user-card'}
                    onClick={() => {
                      setSelectedNo(r.USER_NO);
                      if (!editing) setForm({ ...r, RESET_PW: 'N' });
                    }}
                  >
                    <span className="user-master-user-card__name">
                      [{r.USER_NO}] {r.USER_NAME}
                    </span>
                    <span className="user-master-user-card__meta">
                      Supervisor {r.SUPERVISOR || '—'} · Password {r.HAS_PW === 'Y' ? 'Set' : 'Blank'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <p className="account-master-screen__hint user-master-hint--desktop">
            {filtered.length} user{filtered.length === 1 ? '' : 's'}
            {selectedRow ? ` · selected [${selectedRow.USER_NO}] ${selectedRow.USER_NAME}` : ''}
            {' · double-click a row to edit'}
          </p>
          <p className="account-master-screen__hint user-master-hint--mobile">
            {filtered.length} user{filtered.length === 1 ? '' : 's'}
            {selectedRow ? ` · selected [${selectedRow.USER_NO}] ${selectedRow.USER_NAME}` : ''}
            {' · tap a user, then Edit'}
          </p>
        </div>

        <form className="user-master-form" onSubmit={handleSave}>
          <div className="user-master-form__head">
            <h3>{mode === 'add' ? 'New user' : mode === 'edit' ? 'Edit user' : 'User rights'}</h3>
            <p>
              {editing
                ? 'Tick Access, Add, Edit, and Delete for each module, then Save.'
                : 'Select a user, then Edit. Add creates the next user number.'}
            </p>
          </div>

          <div className="user-master-identity">
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">User No</span>
              <input className="form-input" value={form.USER_NO || ''} readOnly />
            </label>
            <label className="sale-bill-field user-master-identity__name">
              <span className="sale-bill-field__label">User Name</span>
              <input
                className="form-input"
                maxLength={10}
                value={form.USER_NAME}
                readOnly={mode !== 'add'}
                onChange={(e) => setForm((prev) => ({ ...prev, USER_NAME: e.target.value.toUpperCase() }))}
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Supervisor Y/N</span>
              <select
                className="form-input"
                disabled={!editing}
                value={form.SUPERVISOR}
                onChange={(e) => setForm((prev) => ({ ...prev, SUPERVISOR: e.target.value }))}
              >
                <option value=""> </option>
                <option value="Y">Y</option>
                <option value="N">N</option>
              </select>
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Approve SO Y/N</span>
              <select
                className="form-input"
                disabled={!editing}
                value={form.APPROVE_SO}
                onChange={(e) => setForm((prev) => ({ ...prev, APPROVE_SO: e.target.value }))}
              >
                <option value=""> </option>
                <option value="Y">Y</option>
                <option value="N">N</option>
              </select>
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Access reports Y/N</span>
              <select
                className="form-input"
                disabled={!editing}
                value={form.ACCESS_REPORTS}
                onChange={(e) => setForm((prev) => ({ ...prev, ACCESS_REPORTS: e.target.value }))}
              >
                <option value=""> </option>
                <option value="Y">Y</option>
                <option value="N">N</option>
              </select>
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Freeze entries date</span>
              <input
                className="form-input"
                type="date"
                disabled={!editing}
                value={form.F_DATE}
                onChange={(e) => setForm((prev) => ({ ...prev, F_DATE: e.target.value }))}
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Freeze days</span>
              <input
                className="form-input"
                type="number"
                min="0"
                disabled={!editing}
                value={form.F_DAYS}
                onChange={(e) => setForm((prev) => ({ ...prev, F_DAYS: e.target.value }))}
              />
            </label>
            <label className="sale-bill-field">
              <span className="sale-bill-field__label">Company for user</span>
              <input
                className="form-input"
                type="number"
                min="0"
                disabled={!editing}
                value={form.COMP_CODE}
                onChange={(e) => setForm((prev) => ({ ...prev, COMP_CODE: e.target.value }))}
              />
            </label>
            {mode === 'edit' ? (
              <label className="sale-bill-field">
                <span className="sale-bill-field__label">Re-set user password</span>
                <select
                  className="form-input"
                  value={form.RESET_PW}
                  onChange={(e) => setForm((prev) => ({ ...prev, RESET_PW: e.target.value }))}
                >
                  <option value="N">N</option>
                  <option value="Y">Y</option>
                </select>
              </label>
            ) : null}
          </div>

          <div className="user-master-rights-wrap">
            <table className="user-master-rights">
              <thead>
                <tr>
                  <th>Module</th>
                  {RIGHT_COLS.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {RIGHT_MODULES.map((m) => (
                  <tr key={m.key}>
                    <td>{m.label}</td>
                    {RIGHT_COLS.map((c, idx) => (
                      <td key={c}>
                        <input
                          type="checkbox"
                          disabled={!editing}
                          checked={flagAt(form, m.key, idx)}
                          onChange={(e) => setForm((prev) => setFlagAt(prev, m.key, idx, e.target.checked))}
                          aria-label={`${m.label} ${c}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editing ? (
            <div className="user-master-form__actions">
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={cancelEdit}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          ) : null}
        </form>
      </div>
      </div>
    </div>
  );
}
