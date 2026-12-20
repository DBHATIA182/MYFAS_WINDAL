import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';

const reqOpts = { withCredentials: true, timeout: 120000 };

const COND_FIELDS = [
  { key: 'COND1', label: 'Condition 1', max: 100 },
  { key: 'COND2', label: 'Condition 2', max: 150 },
  { key: 'COND3', label: 'Condition 3', max: 150 },
  { key: 'COND4', label: 'Condition 4', max: 150 },
  { key: 'COND5', label: 'Condition 5', max: 150 },
  { key: 'COND6', label: 'Condition 6', max: 100 },
  { key: 'COND7', label: 'Condition 7', max: 150 },
];

function blankForm() {
  return {
    COND1: '',
    COND2: '',
    COND3: '',
    COND4: '',
    COND5: '',
    COND6: '',
    COND7: '',
    COND_DARK: 'Y',
  };
}

function mapCond(r) {
  const dark = String(r?.COND_DARK ?? r?.cond_dark ?? 'Y')
    .trim()
    .toUpperCase();
  return {
    COND1: String(r?.COND1 ?? r?.cond1 ?? ''),
    COND2: String(r?.COND2 ?? r?.cond2 ?? ''),
    COND3: String(r?.COND3 ?? r?.cond3 ?? ''),
    COND4: String(r?.COND4 ?? r?.cond4 ?? ''),
    COND5: String(r?.COND5 ?? r?.cond5 ?? ''),
    COND6: String(r?.COND6 ?? r?.cond6 ?? ''),
    COND7: String(r?.COND7 ?? r?.cond7 ?? ''),
    COND_DARK: dark === 'N' ? 'N' : 'Y',
  };
}

export default function Slide47SaleCondMaster({ apiBase, formData, userName, onPrev, onReset }) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compYear = Number(formData.comp_year ?? formData.COMP_YEAR ?? 0) || 0;

  const [perms, setPerms] = useState(null);
  const [saved, setSaved] = useState(blankForm());
  const [form, setForm] = useState(blankForm());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const loadRow = useCallback(async () => {
    if (!compCode || compUid == null) return;
    setErr('');
    const { data } = await axios.get(`${apiBase}/api/sale-cond-master`, {
      params: { comp_code: compCode, comp_uid: compUid, comp_year: compYear, user_name: userName || '' },
      ...reqOpts,
    });
    const next = mapCond(data);
    setSaved(next);
    setForm(next);
    setEditing(false);
  }, [apiBase, compCode, compUid, compYear, userName]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const { data } = await axios.get(`${apiBase}/api/sale-cond-master-user-permissions`, {
          params: { comp_uid: compUid, user_name: userName || '' },
          ...reqOpts,
        });
        if (cancelled) return;
        setPerms(data);
        if (data?.canOpen) await loadRow();
      } catch (e) {
        if (!cancelled) setErr(e?.response?.data?.error || e.message || 'Load failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, compUid, userName, loadRow]);

  const canSave = !!(perms?.canEdit || perms?.canAdd);

  const startEdit = () => {
    if (!canSave) {
      alert('You Can Not Edit');
      return;
    }
    setEditing(true);
    setErr('');
  };

  const cancelEdit = () => {
    setForm({ ...saved });
    setEditing(false);
    setErr('');
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    setErr('');
    try {
      const { data } = await axios.put(
        `${apiBase}/api/sale-cond-master`,
        {
          comp_code: compCode,
          comp_uid: compUid,
          comp_year: compYear,
          user_name: userName,
          cond1: form.COND1,
          cond2: form.COND2,
          cond3: form.COND3,
          cond4: form.COND4,
          cond5: form.COND5,
          cond6: form.COND6,
          cond7: form.COND7,
          cond_dark: form.COND_DARK,
        },
        reqOpts
      );
      const next = mapCond(data);
      setSaved(next);
      setForm(next);
      setEditing(false);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="slide slide-47-sale-cond">
        <h2 className="sale-bill-page__title">Sale Bill Condition Master</h2>
        <p>Loading…</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  if (!perms?.canOpen) {
    return (
      <div className="slide slide-47-sale-cond">
        <h2 className="sale-bill-page__title">Sale Bill Condition Master</h2>
        <p className="deploy-update-msg deploy-update-msg--err">{err || 'Access denied (F6).'}</p>
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
      </div>
    );
  }

  return (
    <div className="slide slide-47-sale-cond sale-cond-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">Sale Bill Condition Master</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="sale-cond-master" />
        <div className="account-master-screen__toolbar">
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Home
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void loadRow().catch((e) => setErr(e?.response?.data?.error || e.message || 'Load failed'));
            }}
            disabled={saving}
          >
            Refresh
          </button>
          {canSave ? (
            <button type="button" className="btn btn-primary" disabled={editing || saving} onClick={startEdit}>
              Edit
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={!editing || saving} onClick={() => void handleSave()}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={!editing || saving} onClick={cancelEdit}>
            Cancel
          </button>
        </div>
      </div>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

      <div className="sale-cond-scroll">
        <form
          className="sale-cond-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
        >
          <div className="user-master-form__head">
            <h3>Sale bill conditions</h3>
            <p>These lines print on the sale bill. Condition 6 and 7 use the dark flag.</p>
          </div>
          {COND_FIELDS.map((f) => (
            <label className="sale-bill-field" key={f.key}>
              <span className="sale-bill-field__label">{f.label}</span>
              <textarea
                className="form-input sale-cond-input"
                maxLength={f.max}
                rows={2}
                value={form[f.key]}
                readOnly={!editing}
                onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
              />
            </label>
          ))}
          <label className="sale-cond-dark">
            <input
              type="checkbox"
              checked={form.COND_DARK === 'Y'}
              disabled={!editing}
              onChange={(e) => setForm((prev) => ({ ...prev, COND_DARK: e.target.checked ? 'Y' : 'N' }))}
            />
            <span>Print condition 6 and 7 in dark</span>
          </label>
        </form>
      </div>
    </div>
  );
}
