import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';
import { COMPANY_SETTING_SECTIONS } from '../data/companySettingFields';
import '../companySetting.css';

const reqOpts = { withCredentials: true, timeout: 120000 };

function focusNextField(root, current) {
  if (!root || !current) return;
  const list = Array.from(root.querySelectorAll('input, select, textarea')).filter((el) => {
    if (el.disabled || el.readOnly) return false;
    if (el.type === 'hidden' || el.type === 'button' || el.type === 'submit') return false;
    return true;
  });
  const i = list.indexOf(current);
  if (i < 0 || i >= list.length - 1) return;
  const next = list[i + 1];
  next.focus();
  if (typeof next.select === 'function' && next.tagName === 'INPUT') next.select();
}

function fmtYmd(ymd) {
  const s = String(ymd || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function accountLabel(row) {
  if (!row) return '';
  const name = String(row.NAME || '').trim();
  const city = String(row.CITY || '').trim();
  return city ? `${name}, ${city}` : name;
}

export default function Slide51CompanySetting({ apiBase, formData, userName, viewMode, onPrev, onReset }) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const loginUid = String(formData.comp_uid ?? formData.COMP_UID ?? '').trim();
  const loginYear = formData.comp_year ?? formData.COMP_YEAR ?? '';
  const isMobile = viewMode === 'mobile';

  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({});
  const [saved, setSaved] = useState({});
  const [sectionId, setSectionId] = useState(COMPANY_SETTING_SECTIONS[0].id);
  const [years, setYears] = useState([]);
  const [yearPick, setYearPick] = useState(null);
  const [yearOpen, setYearOpen] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [accountHelp, setAccountHelp] = useState(null);

  const auth = useMemo(() => ({ ...reqOpts, headers: { 'x-company-setting-token': token } }), [token]);
  const accountByCode = useMemo(() => {
    const map = new Map();
    for (const row of accounts) map.set(String(row.CODE ?? '').trim(), row);
    return map;
  }, [accounts]);
  const accountHelpRows = useMemo(() => {
    if (!accountHelp) return [];
    const q = String(accountHelp.q ?? '').trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((row) => {
      const name = String(row.NAME || '').toLowerCase();
      const city = String(row.CITY || '').toLowerCase();
      const code = String(row.CODE ?? '');
      return name.includes(q) || city.includes(q) || code.includes(q);
    });
  }, [accountHelp, accounts]);

  const loadAccounts = async (unlockToken, uid) => {
    try {
      const { data } = await axios.get(`${apiBase}/api/company-setting/accounts`, {
        params: { comp_code: compCode, comp_uid: uid || loginUid },
        ...reqOpts,
        headers: { 'x-company-setting-token': unlockToken || token },
      });
      setAccounts(Array.isArray(data?.accounts) ? data.accounts : []);
    } catch (e) {
      setAccounts([]);
      setErr(e?.response?.data?.error || e.message || 'Account list failed');
    }
  };

  const loadRow = async (unlockToken, pick) => {
    const year = pick?.COMP_YEAR ?? yearPick?.COMP_YEAR ?? loginYear;
    const uid = pick?.COMP_UID ?? yearPick?.COMP_UID ?? loginUid;
    setLoading(true);
    setErr('');
    try {
      const { data } = await axios.get(`${apiBase}/api/company-setting`, {
        params: { comp_code: compCode, comp_uid: uid, comp_year: year },
        ...reqOpts,
        headers: { 'x-company-setting-token': unlockToken || token },
      });
      const row = data?.row || {};
      setForm(row);
      setSaved(row);
      setEditing(false);
      setYearPick({
        COMP_CODE: row.COMP_CODE || compCode,
        COMP_YEAR: row.COMP_YEAR || year,
        COMP_UID: row.COMP_UID || uid,
        COMP_S_DT: row.COMP_S_DT || pick?.COMP_S_DT || '',
        COMP_E_DT: row.COMP_E_DT || pick?.COMP_E_DT || '',
      });
      await loadAccounts(unlockToken || token, row.COMP_UID || uid);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Load failed');
    } finally {
      setLoading(false);
    }
  };

  const openCurrentYear = async (unlockToken) => {
    setLoading(true);
    setErr('');
    try {
      const { data } = await axios.get(`${apiBase}/api/company-setting/years`, {
        params: { comp_code: compCode },
        ...reqOpts,
        headers: { 'x-company-setting-token': unlockToken },
      });
      const list = Array.isArray(data?.years) ? data.years : [];
      setYears(list);
      const current =
        list.find((y) => String(y.COMP_YEAR) === String(loginYear) && String(y.COMP_UID) === loginUid) ||
        list.find((y) => String(y.COMP_YEAR) === String(loginYear)) ||
        list[list.length - 1] ||
        null;
      await loadRow(unlockToken, current);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Year list failed');
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return undefined;
    void openCurrentYear(token);
    return undefined;
  }, [token]);

  const unlock = async (e) => {
    e.preventDefault();
    setUnlocking(true);
    setErr('');
    try {
      const { data } = await axios.post(`${apiBase}/api/company-setting/unlock`, { password }, reqOpts);
      const next = String(data?.token || '');
      if (!next) throw new Error('Unlock failed');
      setToken(next);
      setPassword('');
    } catch (ex) {
      setErr(ex?.response?.data?.error || ex.message || 'Invalid Password');
    } finally {
      setUnlocking(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setErr('');
    setNotice('');
    try {
      const { data } = await axios.put(
        `${apiBase}/api/company-setting`,
        {
          comp_code: compCode,
          comp_uid: yearPick?.COMP_UID || form.COMP_UID || loginUid,
          comp_year: yearPick?.COMP_YEAR || form.COMP_YEAR || loginYear,
          row: form,
        },
        auth
      );
      const row = data?.row || form;
      setForm(row);
      setSaved(row);
      setEditing(false);
      setNotice('Company setting saved.');
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const pickAccount = (row) => {
    if (!accountHelp?.key || !row) return;
    setForm((prev) => ({ ...prev, [accountHelp.key]: String(row.CODE ?? '') }));
    setAccountHelp(null);
  };

  const onEnter = (e) => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (!t || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON') return;
    e.preventDefault();
    focusNextField(e.currentTarget, t);
  };

  if (!token) {
    return (
      <div className="slide slide-51-company-setting company-setting-screen">
        <div className="account-master-screen__head">
          <h2 className="sale-bill-page__title">Company Setting</h2>
          <SessionInfoLine formData={formData} userName={userName} helpReportId="company-setting" />
          <div className="account-master-screen__toolbar">
            <button type="button" className="btn btn-secondary" onClick={onPrev}>
              ← Back
            </button>
            <button type="button" className="btn btn-secondary" onClick={onReset}>
              Home
            </button>
          </div>
        </div>
        <form className="company-setting-unlock" onSubmit={unlock}>
          <h3>Administrator Password</h3>
          <p>Enter the administrator password to open Company Setting.</p>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Password</span>
            <input
              className="form-input"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
          <button type="submit" className="btn btn-primary" disabled={unlocking}>
            {unlocking ? 'Checking…' : 'Continue'}
          </button>
        </form>
      </div>
    );
  }

  const yearText = yearPick
    ? `Year ${yearPick.COMP_YEAR || ''}${yearPick.COMP_S_DT ? ` · ${fmtYmd(yearPick.COMP_S_DT)} to ${fmtYmd(yearPick.COMP_E_DT)}` : ''}`
    : `Year ${loginYear || ''}`;

  return (
    <div className="slide slide-51-company-setting company-setting-screen">
      <div className="account-master-screen__head">
        <h2 className="sale-bill-page__title">Company Setting</h2>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="company-setting" />
        <div className="account-master-screen__toolbar">
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Home
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving || loading} onClick={() => setYearOpen(true)}>
            Choose Year
          </button>
          <button type="button" className="btn btn-secondary" disabled={saving || loading} onClick={() => void loadRow()}>
            Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={editing || saving || loading}
            onClick={() => {
              setEditing(true);
              setErr('');
              setNotice('');
            }}
          >
            Edit
          </button>
          <button type="button" className="btn btn-primary" disabled={!editing || saving} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!editing || saving}
            onClick={() => {
              setForm({ ...saved });
              setEditing(false);
            }}
          >
            Cancel
          </button>
        </div>
      </div>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
      {notice ? <p className="sale-list-hint">{notice}</p> : null}
      {loading ? <p>Loading…</p> : null}

      <div className="company-setting-tabs" role="tablist">
        {COMPANY_SETTING_SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            className={`company-setting-tab${sectionId === sec.id ? ' is-active' : ''}`}
            onClick={() => {
              setSectionId(sec.id);
              document.getElementById(`company-setting-${sec.id}`)?.scrollIntoView({ block: 'start' });
            }}
          >
            {sec.title}
          </button>
        ))}
      </div>

      <div className="company-setting-scroll">
        <form className="company-setting-form" onKeyDown={onEnter} onSubmit={(e) => e.preventDefault()}>
          <p className="company-setting-id">
            Comp Code {compCode} · {yearText}
          </p>
          {COMPANY_SETTING_SECTIONS.map((sec) => (
            <section key={sec.id} id={`company-setting-${sec.id}`} className="company-setting-section">
              <h3>{sec.title}</h3>
              {sec.id === 'codes' ? (
                <p className="sale-list-hint">{isMobile ? 'Tap Help on a code to choose the account.' : 'F1 on a code opens the account list.'}</p>
              ) : null}
              <div className="company-setting-grid">
                {sec.fields.map((field) => {
                  const codeVal = String(form[field.key] ?? '').trim();
                  const acc = field.help === 'account' ? accountByCode.get(codeVal) : null;
                  return (
                    <label className="company-setting-field" key={field.key}>
                      <span>{field.label}</span>
                      {field.type === 'yn' ? (
                        <select
                          className="form-input"
                          value={form[field.key] ?? ''}
                          disabled={!editing}
                          onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        >
                          <option value="" />
                          <option value="Y">Y</option>
                          <option value="N">N</option>
                          {form[field.key] && form[field.key] !== 'Y' && form[field.key] !== 'N' ? (
                            <option value={form[field.key]}>{form[field.key]}</option>
                          ) : null}
                        </select>
                      ) : field.help === 'account' ? (
                        <div className="company-setting-help">
                          <input
                            className="form-input"
                            type="text"
                            inputMode="decimal"
                            maxLength={field.max}
                            value={form[field.key] ?? ''}
                            disabled={!editing}
                            readOnly={isMobile}
                            placeholder={isMobile ? 'Tap Help' : 'F1'}
                            onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                            onClick={() => {
                              if (isMobile && editing) setAccountHelp({ key: field.key, q: form[field.key] || '' });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'F1') {
                                e.preventDefault();
                                if (editing) setAccountHelp({ key: field.key, q: form[field.key] || '' });
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={!editing}
                            title={isMobile ? 'Account list' : 'Account list (F1)'}
                            onClick={() => setAccountHelp({ key: field.key, q: form[field.key] || '' })}
                          >
                            {isMobile ? 'Help' : 'F1'}
                          </button>
                        </div>
                      ) : (
                        <input
                          className="form-input"
                          type={field.type === 'date' ? 'date' : 'text'}
                          inputMode={field.type === 'number' ? 'decimal' : undefined}
                          maxLength={field.type === 'date' ? undefined : field.max}
                          value={form[field.key] ?? ''}
                          disabled={!editing}
                          onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                        />
                      )}
                      {field.help === 'account' && acc ? <em className="company-setting-acc">{accountLabel(acc)}</em> : null}
                    </label>
                  );
                })}
              </div>
            </section>
          ))}
        </form>
      </div>

      {yearOpen ? (
        <div className="company-setting-dialog" role="dialog" aria-label="Choose year">
          <div className="company-setting-dialog__panel">
            <div className="company-setting-dialog__head">
              <strong>Choose Year</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setYearOpen(false)}>
                Close
              </button>
            </div>
            <div className="company-setting-dialog__list">
              {years.length === 0 ? <p>No year found.</p> : null}
              {years.map((y) => (
                <button
                  key={`${y.COMP_YEAR}-${y.COMP_UID}`}
                  type="button"
                  className={String(y.COMP_YEAR) === String(yearPick?.COMP_YEAR) && String(y.COMP_UID) === String(yearPick?.COMP_UID) ? 'is-active' : ''}
                  onClick={() => {
                    setYearOpen(false);
                    void loadRow(token, y);
                  }}
                >
                  <span>Year {y.COMP_YEAR}</span>
                  <span>{fmtYmd(y.COMP_S_DT)} to {fmtYmd(y.COMP_E_DT)}</span>
                  <span>{y.COMP_UID}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {accountHelp ? (
        <div className="company-setting-dialog" role="dialog" aria-label="Account list">
          <div className="company-setting-dialog__panel">
            <div className="company-setting-dialog__head">
              <strong>Account</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAccountHelp(null)}>
                Close
              </button>
            </div>
            <input
              className="form-input"
              autoFocus
              placeholder="Name, city or code"
              value={accountHelp.q}
              onChange={(e) => setAccountHelp((prev) => ({ ...prev, q: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (accountHelpRows[0]) pickAccount(accountHelpRows[0]);
                }
                if (e.key === 'Escape') setAccountHelp(null);
              }}
            />
            <div className="company-setting-dialog__list company-setting-dialog__list--accounts">
              {accountHelpRows.length === 0 ? <p>No account found.</p> : null}
              {accountHelpRows.map((row) => (
                <button key={`${row.CODE}-${row.NAME}`} type="button" onClick={() => pickAccount(row)}>
                  <span>{row.CODE}</span>
                  <span>{row.NAME}</span>
                  <span>{row.CITY}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
