import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SessionInfoLine from '../components/SessionInfoLine';

const reqOpts = { withCredentials: true, timeout: 120000 };

export default function Slide43UserPassword({ apiBase, formData, userName, onPrev, onReset }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [userNo, setUserNo] = useState('');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [oldOk, setOldOk] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const { data } = await axios.get(`${apiBase}/api/user-password/users`, reqOpts);
        if (!cancelled) setUsers(Array.isArray(data) ? data : []);
      } catch (e) {
        if (!cancelled) setErr(e?.response?.data?.error || e.message || 'Load failed');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase]);

  const selected = useMemo(
    () => users.find((u) => String(u.USER_NO ?? u.user_no) === String(userNo)) || null,
    [users, userNo]
  );

  const pickUser = (no) => {
    setUserNo(no);
    setOldPw('');
    setNewPw('');
    setConfirmPw('');
    setOldOk(false);
    setErr('');
    setOk('');
  };

  const verifyOld = async () => {
    if (!selected) {
      setErr('Select a user first.');
      return;
    }
    setErr('');
    try {
      await axios.post(
        `${apiBase}/api/user-password/verify`,
        {
          user_no: selected.USER_NO ?? selected.user_no,
          old_password: oldPw,
        },
        reqOpts
      );
      setOldOk(true);
    } catch (ex) {
      setOldOk(false);
      setNewPw('');
      setConfirmPw('');
      setErr(ex?.response?.data?.error || ex.message || 'Invalid Password');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErr('');
    setOk('');
    if (!selected) {
      setErr('Select a user first.');
      return;
    }
    if (!String(newPw).trim()) {
      setErr('Password Should Not Blank');
      return;
    }
    if (newPw !== confirmPw) {
      setErr('New password and confirm password do not match.');
      return;
    }
    setSaving(true);
    try {
      await axios.post(
        `${apiBase}/api/user-password/verify`,
        {
          user_no: selected.USER_NO ?? selected.user_no,
          old_password: oldPw,
        },
        reqOpts
      );
      await axios.post(
        `${apiBase}/api/user-password`,
        {
          user_no: selected.USER_NO ?? selected.user_no,
          old_password: oldPw,
          new_password: newPw,
        },
        reqOpts
      );
      setOk(`Password saved for ${selected.USER_NAME || selected.user_name}.`);
      setOldPw('');
      setNewPw('');
      setConfirmPw('');
      setOldOk(false);
    } catch (ex) {
      setErr(ex?.response?.data?.error || ex.message || 'Save failed');
      if (ex?.response?.status === 403) {
        setOldOk(false);
        setNewPw('');
        setConfirmPw('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="slide slide-43-user-password user-password-screen">
      <div className="account-master-screen__head">
        <div className="account-master-screen__title-row">
          <h2 className="sale-bill-page__title">User Password</h2>
        </div>
        <SessionInfoLine formData={formData} userName={userName} helpReportId="user-password" />
        <div className="account-master-screen__toolbar">
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            ← Back
          </button>
          <button type="button" className="btn btn-secondary" onClick={onReset}>
            Home
          </button>
        </div>
      </div>

      <div className="user-password-scroll">
      <form className="user-password-card" onSubmit={handleSave}>
        <h3>Set Password</h3>
        <p>Select the user, enter the old password, then save a new password.</p>

        <label className="sale-bill-field">
          <span className="sale-bill-field__label">User Name</span>
          <select
            className="form-input"
            value={userNo}
            disabled={loading || saving}
            onChange={(e) => pickUser(e.target.value)}
          >
            <option value="">{loading ? 'Loading users…' : 'Select user'}</option>
            {users.map((u) => {
              const no = u.USER_NO ?? u.user_no;
              const name = u.USER_NAME ?? u.user_name;
              return (
                <option key={no} value={no}>
                  {name} ({no})
                </option>
              );
            })}
          </select>
        </label>

        <label className="sale-bill-field">
          <span className="sale-bill-field__label">Old Password</span>
          <input
            className="form-input"
            type="password"
            maxLength={10}
            disabled={!selected || saving}
            value={oldPw}
            onChange={(e) => {
              setOldPw(e.target.value);
              setOldOk(false);
            }}
            onBlur={() => {
              if (selected) void verifyOld();
            }}
          />
        </label>

        <label className="sale-bill-field">
          <span className="sale-bill-field__label">New Password</span>
          <input
            className="form-input"
            type="password"
            maxLength={10}
            disabled={!oldOk || saving}
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
          />
        </label>

        <label className="sale-bill-field">
          <span className="sale-bill-field__label">Confirm New Password</span>
          <input
            className="form-input"
            type="password"
            maxLength={10}
            disabled={!oldOk || saving}
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
          />
        </label>

        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
        {ok ? <p className="deploy-update-msg">{ok}</p> : null}

        <div className="user-password-card__actions">
          <button type="submit" className="btn btn-primary" disabled={!selected || saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onPrev}>
            Exit
          </button>
        </div>
      </form>
      </div>
    </div>
  );
}
