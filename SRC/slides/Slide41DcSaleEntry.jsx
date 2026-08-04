/**
 * Slide41DcSaleEntry — VFP-faithful Dispatch Challan entry
 * Supports dcType = 'DC' (Dispatch Challan) or 'DR' (DC Return)
 * Uses SALE table (not ISSUE) matching VFP dcadd.scx
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { toInputDateString, toOracleDate, toDisplayDate } from '../utils/dateFormat';

const reqOpts = { withCredentials: true, timeout: 120000 };

function dispNum(v) {
  const n = Number(v);
  return !Number.isFinite(n) || n === 0 ? '' : String(n);
}
function fmtAmt(v) {
  const n = Number(v);
  return !Number.isFinite(n) || n === 0 ? '' : n.toFixed(2);
}
function fmtWgt(v) {
  const n = Number(v);
  return !Number.isFinite(n) || n === 0 ? '' : n.toFixed(3);
}
function parseNum(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s === '-' || s === '.') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}
function selectAll(e) {
  const el = e?.target;
  if (el && typeof el.select === 'function') requestAnimationFrame(() => { try { el.select(); } catch (_) {} });
}

/** VFP amountcal: if G_WGTKQ='Q' → qty×rate, else weight×rate */
function calcAmount(qnty, weight, rate, gWgtKq) {
  const q = Number(qnty) || 0;
  const w = Number(weight) || 0;
  const r = Number(rate) || 0;
  if (String(gWgtKq || '').trim().toUpperCase() === 'Q') {
    return Math.round(q * r * 100) / 100;
  }
  return Math.round(w * r * 100) / 100;
}

function emptyLine() {
  return {
    item_code: '', item_name: '', lot: '', status: 'B', b_no: '',
    sup_code: '', god_code: '', so_no: '', marka: '', cost_code: '',
    qnty: 0, packing: 0, weight: 0, rate: 0, amount: 0,
  };
}

function emptyHeader(billDate) {
  return {
    bill_date: billDate || toInputDateString(new Date()),
    v_date: billDate || toInputDateString(new Date()),
    code: '', bk_code: '', gr_no: '', truck_no: '', tpt: '',
    form: '', remarks: '', ch_no: '', bill_amt: 0,
  };
}

export default function Slide41DcSaleEntry({ apiBase, formData, userName, dcType, onPrev, onReset }) {
  const mtype = String(dcType || 'DC').trim().toUpperCase(); // DC | DR
  const isReturn = mtype === 'DR';
  const title = isReturn ? 'DISPATCH CHALLAN RETURN' : 'DISPATCH CHALLAN';

  /* ── context / lookups ── */
  const [ctx, setCtx] = useState(null);
  const [lookups, setLookups] = useState({ parties: [], brokers: [], items: [], markas: [], godowns: [] });
  const [perms, setPerms] = useState({ canOpen: true, canAdd: true, canEdit: true, canDelete: true });
  const [ctxError, setCtxError] = useState('');

  /* ── mode ── */
  const [mode, setMode] = useState('view'); // view | new | edit | delete
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  /* ── header + lines ── */
  const [header, setHeader] = useState(emptyHeader());
  const [lines, setLines] = useState([emptyLine()]);
  const [modReason, setModReason] = useState('');

  /* ── nav ── */
  const [billNo, setBillNo] = useState('');
  const [navList, setNavList] = useState([]); // [{bill_no, bill_date, party_name}]
  const [navIdx, setNavIdx] = useState(-1);

  /* ── list screen ── */
  const [showList, setShowList] = useState(false);
  const [listRows, setListRows] = useState([]);
  const [listLoading, setListLoading] = useState(false);
  const [listFilter, setListFilter] = useState({ from_date: '', to_date: '', code: '' });

  /* ── print ── */
  const [showPrint, setShowPrint] = useState(false);
  const [printData, setPrintData] = useState(null);

  const comp_code = formData?.comp_code || '';
  const comp_uid = formData?.comp_uid || formData?.comp_user || '';
  const comp_year = formData?.comp_year || '';

  const api = (path) => `${apiBase || ''}${path}`;

  /* ── Load context + lookups + permissions ── */
  useEffect(() => {
    if (!comp_code || !comp_uid) return;
    const p = { comp_code, comp_uid, comp_year };
    Promise.all([
      axios.get(api('/api/dc-sale-form-context'), { params: p, ...reqOpts }),
      axios.get(api('/api/dc-sale-lookups'), { params: { comp_code, comp_uid }, ...reqOpts }),
      axios.get(api('/api/dc-sale-permissions'), { params: { comp_uid, user_name: userName }, ...reqOpts }),
    ]).then(([ctxR, lkR, pmR]) => {
      setCtx(ctxR.data);
      setLookups(lkR.data);
      setPerms(pmR.data);
      if (!pmR.data.canOpen) setCtxError('Access denied — your account does not have Dispatch Challan rights.');
    }).catch((err) => {
      setCtxError('Failed to load form context: ' + (err?.response?.data?.error || err.message));
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comp_code, comp_uid]);

  /* ── Refresh nav list ── */
  const refreshNavList = useCallback(async () => {
    if (!comp_code || !comp_uid) return;
    try {
      const r = await axios.get(api('/api/dc-sale-list'), {
        params: { comp_code, comp_uid, dc_type: mtype },
        ...reqOpts,
      });
      const rows = r.data?.rows || [];
      setNavList(rows.map((x) => ({
        bill_no: String(x.BILL_NO ?? x.bill_no ?? ''),
        bill_date: x.BILL_DATE ?? x.bill_date,
        party_name: x.PARTY_NAME ?? x.party_name ?? '',
        bill_amt: x.BILL_AMT ?? x.bill_amt ?? 0,
      })));
    } catch (_) { /* silent */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comp_code, comp_uid, mtype]);

  useEffect(() => { refreshNavList(); }, [refreshNavList]);

  /* ── Load a challan by bill_no ── */
  const loadBill = useCallback(async (bn) => {
    if (!bn || !comp_code || !comp_uid) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const r = await axios.get(api('/api/dc-sale-raw'), {
        params: { comp_code, comp_uid, dc_type: mtype, bill_no: bn },
        ...reqOpts,
      });
      const { header: h, lines: l } = r.data;
      setHeader({
        bill_date: toInputDateString(h.bill_date),
        v_date: toInputDateString(h.v_date) || toInputDateString(h.bill_date),
        code: h.code || '',
        bk_code: h.bk_code || '',
        gr_no: h.gr_no || '',
        truck_no: h.truck_no || '',
        tpt: h.tpt || '',
        form: h.form || '',
        remarks: h.remarks || '',
        ch_no: h.ch_no || '',
        bill_amt: h.bill_amt || 0,
      });
      setLines(l.length ? l.map((ln) => ({
        item_code: ln.item_code || '',
        item_name: ln.item_name || '',
        lot: ln.lot || '',
        status: ln.status || 'B',
        b_no: ln.b_no || '',
        sup_code: ln.sup_code || '',
        god_code: ln.god_code || '',
        so_no: ln.so_no || '',
        marka: ln.marka || '',
        cost_code: ln.cost_code || '',
        qnty: Number(ln.qnty) || 0,
        packing: Number(ln.packing) || 0,
        weight: Number(ln.weight) || 0,
        rate: Number(ln.rate) || 0,
        amount: Number(ln.amount) || 0,
      })) : [emptyLine()]);
      setBillNo(bn);
      setMode('view');
    } catch (err) {
      setErrorMsg('Failed to load: ' + (err?.response?.data?.error || err.message));
    } finally {
      setBusy(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comp_code, comp_uid, mtype]);

  /* ── Line helpers ── */
  function updateLine(idx, field, val) {
    setLines((prev) => {
      const next = prev.map((ln, i) => (i === idx ? { ...ln, [field]: val } : ln));
      // Recalculate amount when qty/weight/rate changes
      if (['qnty', 'weight', 'rate'].includes(field)) {
        const ln = next[idx];
        next[idx] = { ...ln, amount: calcAmount(ln.qnty, ln.weight, ln.rate, ctx?.G_WGTKQ) };
      }
      return next;
    });
  }
  function addLine() { setLines((p) => [...p, emptyLine()]); }
  function removeLine(idx) { setLines((p) => p.filter((_, i) => i !== idx)); }

  const totalAmt = lines.reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const totalQty = lines.reduce((s, l) => s + (Number(l.qnty) || 0), 0);
  const totalWgt = lines.reduce((s, l) => s + (Number(l.weight) || 0), 0);

  /* ── New ── */
  async function handleNew() {
    if (!perms.canAdd) { setErrorMsg('You do not have Add permission.'); return; }
    setBusy(true);
    try {
      const r = await axios.get(api('/api/dc-sale-next-bill-no'), {
        params: { comp_code, comp_uid, dc_type: mtype }, ...reqOpts,
      });
      const nb = r.data?.next_bill_no ?? 1;
      const today = toInputDateString(new Date());
      setBillNo(String(nb));
      setHeader(emptyHeader(today));
      setLines([emptyLine()]);
      setModReason('');
      setMode('new');
      setErrorMsg('');
      setStatusMsg('');
    } catch (err) {
      setErrorMsg('Failed to get next bill no: ' + (err?.response?.data?.error || err.message));
    } finally {
      setBusy(false);
    }
  }

  /* ── Save ── */
  async function handleSave() {
    if (!header.code) { setErrorMsg('Party code is required.'); return; }
    if (!header.bill_date) { setErrorMsg('Bill date is required.'); return; }
    if (isReturn && !header.ch_no) { setErrorMsg('Reference Challan No. (CH_NO) is required for DC Return.'); return; }
    if (lines.filter((l) => l.item_code).length === 0) { setErrorMsg('At least one line item is required.'); return; }
    if (ctx?.G_AUDIT_TRAIL === 'Y' && mode === 'edit' && !modReason) {
      setErrorMsg('Modification reason is required (Audit Trail is ON).'); return;
    }

    const payload = {
      comp_code, comp_uid, comp_year,
      user_name: userName,
      mode: mode === 'new' ? 'add' : mode,
      dc_type: mtype,
      bill_no: billNo,
      b_type: 'N',
      mod_reason: modReason,
      header: {
        ...header,
        bill_date: toOracleDate(header.bill_date),
        v_date: toOracleDate(header.v_date || header.bill_date),
        ch_no: mtype === 'DC' ? billNo : header.ch_no,
      },
      lines: lines.filter((l) => l.item_code),
    };

    setBusy(true);
    setErrorMsg('');
    try {
      const r = await axios.post(api('/api/dc-sale-save'), payload, reqOpts);
      setBillNo(String(r.data.bill_no));
      setStatusMsg(`✅ ${mtype === 'DC' ? 'Dispatch Challan' : 'DC Return'} ${r.data.bill_no} saved.`);
      setMode('view');
      await loadBill(String(r.data.bill_no));
      refreshNavList();
    } catch (err) {
      setErrorMsg('Save failed: ' + (err?.response?.data?.error || err.message));
    } finally {
      setBusy(false);
    }
  }

  /* ── Delete ── */
  async function handleDelete() {
    if (!perms.canDelete) { setErrorMsg('You do not have Delete permission.'); return; }
    if (!billNo) { setErrorMsg('No challan loaded.'); return; }
    if (ctx?.G_AUDIT_TRAIL === 'Y' && !modReason) {
      setErrorMsg('Deletion reason is required (Audit Trail is ON).'); return;
    }
    if (!window.confirm(`Delete ${title} No. ${billNo}?`)) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await axios.post(api('/api/dc-sale-save'), {
        comp_code, comp_uid, comp_year,
        user_name: userName,
        mode: 'delete',
        dc_type: mtype,
        bill_no: billNo,
        b_type: 'N',
        mod_reason: modReason,
        header: { bill_date: toOracleDate(header.bill_date) },
        lines: [],
      }, reqOpts);
      setStatusMsg(`🗑️ ${title} No. ${billNo} deleted.`);
      setHeader(emptyHeader());
      setLines([emptyLine()]);
      setBillNo('');
      setMode('view');
      refreshNavList();
    } catch (err) {
      setErrorMsg('Delete failed: ' + (err?.response?.data?.error || err.message));
    } finally {
      setBusy(false);
    }
  }

  /* ── List screen ── */
  async function openList() {
    setShowList(true);
    setListLoading(true);
    try {
      const r = await axios.get(api('/api/dc-sale-list'), {
        params: { comp_code, comp_uid, dc_type: mtype, ...listFilter },
        ...reqOpts,
      });
      setListRows(r.data?.rows || []);
    } catch (err) {
      setErrorMsg('List error: ' + (err?.response?.data?.error || err.message));
    } finally {
      setListLoading(false);
    }
  }

  /* ── Print ── */
  async function handlePrint() {
    if (!billNo) { setErrorMsg('No challan loaded to print.'); return; }
    setBusy(true);
    try {
      const r = await axios.get(api('/api/dc-sale-print'), {
        params: { comp_code, comp_uid, dc_type: mtype, bill_no: billNo },
        ...reqOpts,
      });
      setPrintData(r.data);
      setShowPrint(true);
    } catch (err) {
      setErrorMsg('Print error: ' + (err?.response?.data?.error || err.message));
    } finally {
      setBusy(false);
    }
  }

  /* ── Navigation ── */
  function navTo(idx) {
    if (idx < 0 || idx >= navList.length) return;
    setNavIdx(idx);
    loadBill(navList[idx].bill_no);
  }

  const isEditable = mode === 'new' || mode === 'edit';
  const partyName = lookups.parties.find((p) => p.CODE === header.code || p.code === header.code)?.NAME || '';

  /* ── List Screen UI ── */
  if (showList) {
    return (
      <div style={{ padding: '1rem', fontFamily: 'monospace', fontSize: '13px' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '1rem' }}>
          <button onClick={() => setShowList(false)}>← Back</button>
          <strong>{title} — List</strong>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
          <label>From: <input type="date" value={listFilter.from_date} onChange={(e) => setListFilter((p) => ({ ...p, from_date: e.target.value }))} /></label>
          <label>To: <input type="date" value={listFilter.to_date} onChange={(e) => setListFilter((p) => ({ ...p, to_date: e.target.value }))} /></label>
          <button onClick={openList}>🔍 Search</button>
        </div>
        {listLoading && <p>Loading…</p>}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ background: '#334' }}>
              <th style={th}>Bill No</th><th style={th}>Date</th><th style={th}>Party</th>
              <th style={th}>Truck</th><th style={th}>CH No</th><th style={th}>Amount</th><th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {listRows.map((r, i) => (
              <tr key={i} style={{ background: i % 2 ? '#1a1a2e' : '#16213e', cursor: 'pointer' }}
                onClick={() => { setShowList(false); loadBill(String(r.BILL_NO ?? r.bill_no)); }}>
                <td style={td}>{r.BILL_NO ?? r.bill_no}</td>
                <td style={td}>{toDisplayDate(toInputDateString(r.BILL_DATE ?? r.bill_date))}</td>
                <td style={td}>{r.PARTY_NAME ?? r.party_name}</td>
                <td style={td}>{r.TRUCK_NO ?? r.truck_no}</td>
                <td style={td}>{r.CH_NO ?? r.ch_no}</td>
                <td style={{ ...td, textAlign: 'right' }}>{fmtAmt(r.BILL_AMT ?? r.bill_amt)}</td>
                <td style={td}><button onClick={(e) => { e.stopPropagation(); setShowList(false); loadBill(String(r.BILL_NO ?? r.bill_no)); }}>Open</button></td>
              </tr>
            ))}
            {!listLoading && listRows.length === 0 && <tr><td colSpan={7} style={td}>No records found.</td></tr>}
          </tbody>
        </table>
      </div>
    );
  }

  /* ── Print Preview UI ── */
  if (showPrint && printData) {
    const { header: ph, lines: pl } = printData;
    return (
      <div style={{ padding: '1rem', fontFamily: 'monospace', fontSize: '13px' }}>
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
          <button onClick={() => { setShowPrint(false); setPrintData(null); }}>← Back</button>
          <button onClick={() => window.print()}>🖨 Print</button>
        </div>
        <div style={{ border: '1px solid #555', padding: '1rem', maxWidth: '800px' }}>
          <h2 style={{ textAlign: 'center', margin: '0 0 0.5rem' }}>{isReturn ? 'DISPATCH CHALLAN RETURN' : 'DISPATCH CHALLAN'}</h2>
          <p style={{ textAlign: 'center', margin: 0 }}>No: {ph.bill_no} | Date: {toDisplayDate(toInputDateString(ph.bill_date))}</p>
          <hr />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.25rem' }}>
            <span>Party: {ph.party_name} {ph.party_city}</span>
            <span>GST: {ph.party_gst}</span>
            <span>Truck: {ph.truck_no}</span>
            <span>Transport: {ph.tpt}</span>
            <span>GR No: {ph.gr_no}</span>
            <span>Ref Challan: {ph.ch_no}</span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.75rem', fontSize: '12px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #999' }}>
                <th style={th}>#</th><th style={th}>Item</th><th style={th}>Lot</th>
                <th style={th}>Qty</th><th style={th}>Wgt</th><th style={th}>Rate</th><th style={th}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {pl.map((ln, i) => (
                <tr key={i}>
                  <td style={td}>{i + 1}</td>
                  <td style={td}>{ln.item_name || ln.item_code}</td>
                  <td style={td}>{ln.lot}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{dispNum(ln.qnty)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{fmtWgt(ln.weight)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{fmtAmt(ln.rate)}</td>
                  <td style={{ ...td, textAlign: 'right' }}>{fmtAmt(ln.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ borderTop: '1px solid #999', fontWeight: 'bold' }}>
                <td colSpan={3} style={td}>Total</td>
                <td style={{ ...td, textAlign: 'right' }}>{dispNum(pl.reduce((s, l) => s + (Number(l.qnty) || 0), 0))}</td>
                <td style={{ ...td, textAlign: 'right' }}>{fmtWgt(pl.reduce((s, l) => s + (Number(l.weight) || 0), 0))}</td>
                <td style={td}></td>
                <td style={{ ...td, textAlign: 'right' }}>{fmtAmt(pl.reduce((s, l) => s + (Number(l.amount) || 0), 0))}</td>
              </tr>
            </tfoot>
          </table>
          {ph.remarks && <p style={{ marginTop: '0.5rem' }}>Remarks: {ph.remarks}</p>}
        </div>
      </div>
    );
  }

  /* ── Main entry form ── */
  return (
    <div className="dc-sale-entry" style={{ padding: '0.75rem', fontFamily: 'monospace', fontSize: '13px', color: '#e0e0e0' }}>
      {/* Header bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
        <button onClick={onPrev} title="Back">←</button>
        <strong style={{ fontSize: '15px', color: isReturn ? '#f97316' : '#38bdf8' }}>{title}</strong>
        {ctx && <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#888' }}>FY {ctx.G_FIN_YEAR}</span>}
      </div>

      {ctxError && <div style={{ background: '#7f1d1d', padding: '0.5rem', marginBottom: '0.5rem', borderRadius: '4px' }}>{ctxError}</div>}
      {errorMsg && <div style={{ background: '#7f1d1d', padding: '0.5rem', marginBottom: '0.5rem', borderRadius: '4px' }}>{errorMsg}</div>}
      {statusMsg && <div style={{ background: '#14532d', padding: '0.5rem', marginBottom: '0.5rem', borderRadius: '4px' }}>{statusMsg}</div>}

      {/* Action buttons */}
      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
        {mode === 'view' && <>
          <button onClick={handleNew} disabled={busy || !perms.canAdd} style={btnStyle('green')}>New</button>
          <button onClick={() => { if (!billNo) { setErrorMsg('Load a challan first.'); return; } setMode('edit'); setErrorMsg(''); setStatusMsg(''); }} disabled={busy || !billNo || !perms.canEdit} style={btnStyle('blue')}>Edit</button>
          <button onClick={handleDelete} disabled={busy || !billNo || !perms.canDelete} style={btnStyle('red')}>Delete</button>
          <button onClick={openList} disabled={busy} style={btnStyle()}>List</button>
          <button onClick={handlePrint} disabled={busy || !billNo} style={btnStyle()}>Print</button>
        </>}
        {isEditable && <>
          <button onClick={handleSave} disabled={busy} style={btnStyle('green')}>{busy ? 'Saving…' : 'Save'}</button>
          <button onClick={() => { setMode('view'); setErrorMsg(''); if (billNo) loadBill(billNo); else { setHeader(emptyHeader()); setLines([emptyLine()]); } }} disabled={busy} style={btnStyle('red')}>Cancel</button>
        </>}
        {/* Nav */}
        {mode === 'view' && navList.length > 0 && <>
          <span style={{ marginLeft: 'auto', fontSize: '11px', color: '#888' }}>
            {navList.length} records
          </span>
          <button onClick={() => navTo(0)} disabled={busy || navList.length === 0} title="First">|◀</button>
          <button onClick={() => navTo(Math.max(0, navIdx - 1))} disabled={busy || navIdx <= 0} title="Prev">◀</button>
          <button onClick={() => navTo(Math.min(navList.length - 1, navIdx + 1))} disabled={busy || navIdx >= navList.length - 1} title="Next">▶</button>
          <button onClick={() => navTo(navList.length - 1)} disabled={busy || navList.length === 0} title="Last">▶|</button>
        </>}
      </div>

      {/* Header fields */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.4rem', marginBottom: '0.5rem' }}>
        <label style={lbl}>Challan No.
          <input value={billNo} readOnly style={inp} />
        </label>
        <label style={lbl}>Date *
          <input type="date" value={header.bill_date} disabled={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, bill_date: e.target.value }))} style={inp} />
        </label>
        <label style={lbl}>Value Date
          <input type="date" value={header.v_date} disabled={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, v_date: e.target.value }))} style={inp} />
        </label>
        <label style={lbl}>Party Code *
          <select value={header.code} disabled={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, code: e.target.value }))} style={inp}>
            <option value="">— select —</option>
            {lookups.parties.map((p) => <option key={p.CODE || p.code} value={p.CODE || p.code}>{p.CODE || p.code} — {p.NAME || p.name}</option>)}
          </select>
        </label>
        <label style={lbl}>Party Name
          <input value={partyName} readOnly style={{ ...inp, background: '#1a1a2e' }} />
        </label>
        <label style={lbl}>Broker
          <select value={header.bk_code} disabled={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, bk_code: e.target.value }))} style={inp}>
            <option value="">—</option>
            {lookups.brokers.map((b) => <option key={b.CODE || b.code} value={b.CODE || b.code}>{b.CODE || b.code} — {b.NAME || b.name}</option>)}
          </select>
        </label>
        {/* CH_NO: disabled for DC (= bill_no), editable for DR */}
        <label style={lbl}>{isReturn ? 'Ref. Challan No. *' : 'CH No (auto)'}
          <input
            value={isReturn ? header.ch_no : billNo}
            readOnly={!isReturn || !isEditable}
            disabled={!isReturn}
            onChange={(e) => isReturn && setHeader((p) => ({ ...p, ch_no: e.target.value }))}
            onFocus={selectAll}
            style={inp}
          />
        </label>
        <label style={lbl}>G.R. No.
          <input value={header.gr_no} readOnly={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, gr_no: e.target.value }))} onFocus={selectAll} style={inp} />
        </label>
        <label style={lbl}>Truck No.
          <input value={header.truck_no} readOnly={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, truck_no: e.target.value }))} onFocus={selectAll} style={inp} />
        </label>
        <label style={lbl}>Transport
          <input value={header.tpt} readOnly={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, tpt: e.target.value }))} onFocus={selectAll} style={inp} />
        </label>
        <label style={lbl}>Form
          <input value={header.form} readOnly={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, form: e.target.value }))} onFocus={selectAll} style={inp} maxLength={10} />
        </label>
        <label style={lbl}>Remarks
          <input value={header.remarks} readOnly={!isEditable} onChange={(e) => setHeader((p) => ({ ...p, remarks: e.target.value }))} style={inp} />
        </label>
      </div>

      {/* Audit trail mod reason */}
      {(ctx?.G_AUDIT_TRAIL === 'Y') && isEditable && (
        <div style={{ marginBottom: '0.5rem' }}>
          <label style={lbl}>Modification Reason {mode === 'edit' ? '*' : ''}
            <input value={modReason} onChange={(e) => setModReason(e.target.value)} style={{ ...inp, width: '400px' }} />
          </label>
        </div>
      )}

      {/* Grid totals */}
      <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '0.4rem', fontSize: '12px', color: '#94a3b8' }}>
        <span>Qty: <strong>{dispNum(totalQty)}</strong></span>
        <span>Wgt: <strong>{fmtWgt(totalWgt)}</strong></span>
        <span>Amount: <strong style={{ color: '#38bdf8' }}>₹ {fmtAmt(totalAmt)}</strong></span>
      </div>

      {/* Lines grid */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
          <thead>
            <tr style={{ background: '#1e3a5f' }}>
              <th style={th}>#</th>
              <th style={th}>Item</th>
              <th style={th}>Lot</th>
              <th style={th}>B/K/H</th>
              <th style={th}>Godown</th>
              <th style={th}>Qty</th>
              <th style={th}>Pkg</th>
              <th style={th}>Weight</th>
              <th style={th}>Rate</th>
              <th style={th}>Amount</th>
              <th style={th}>Marka</th>
              <th style={th}>SO No</th>
              {isEditable && <th style={th}></th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((ln, i) => (
              <tr key={i} style={{ background: i % 2 ? '#0f172a' : '#1e293b' }}>
                <td style={td}>{i + 1}</td>
                <td style={td}>
                  {isEditable ? (
                    <select value={ln.item_code} onChange={(e) => {
                      const item = lookups.items.find((it) => (it.ITEM_CODE || it.item_code) === e.target.value);
                      updateLine(i, 'item_code', e.target.value);
                      if (item) updateLine(i, 'item_name', item.ITEM_NAME || item.item_name || '');
                    }} style={{ ...inp, minWidth: '120px' }}>
                      <option value="">—</option>
                      {lookups.items.map((it) => <option key={it.ITEM_CODE || it.item_code} value={it.ITEM_CODE || it.item_code}>{it.ITEM_NAME || it.item_name}</option>)}
                    </select>
                  ) : <span>{ln.item_name || ln.item_code}</span>}
                </td>
                <td style={td}>{isEditable ? <input value={ln.lot} onChange={(e) => updateLine(i, 'lot', e.target.value)} onFocus={selectAll} style={{ ...inp, width: '70px' }} /> : ln.lot}</td>
                <td style={td}>{isEditable ? (
                  <select value={ln.status} onChange={(e) => updateLine(i, 'status', e.target.value)} style={{ ...inp, width: '55px' }}>
                    <option>B</option><option>K</option><option>H</option>
                  </select>
                ) : ln.status}</td>
                <td style={td}>{isEditable ? (
                  <select value={ln.god_code} onChange={(e) => updateLine(i, 'god_code', e.target.value)} style={{ ...inp, width: '70px' }}>
                    <option value="">—</option>
                    {lookups.godowns.map((g) => <option key={g.GOD_CODE || g.god_code} value={g.GOD_CODE || g.god_code}>{g.GOD_CODE || g.god_code}</option>)}
                  </select>
                ) : ln.god_code}</td>
                <td style={td}>{isEditable ? <input type="number" value={dispNum(ln.qnty)} onChange={(e) => updateLine(i, 'qnty', parseNum(e.target.value))} onFocus={selectAll} style={{ ...inp, width: '65px', textAlign: 'right' }} /> : dispNum(ln.qnty)}</td>
                <td style={td}>{isEditable ? <input type="number" value={dispNum(ln.packing)} onChange={(e) => updateLine(i, 'packing', parseNum(e.target.value))} onFocus={selectAll} style={{ ...inp, width: '55px', textAlign: 'right' }} /> : dispNum(ln.packing)}</td>
                <td style={td}>{isEditable ? <input type="number" step="0.001" value={ln.weight === 0 ? '' : ln.weight} onChange={(e) => updateLine(i, 'weight', parseNum(e.target.value))} onFocus={selectAll} style={{ ...inp, width: '80px', textAlign: 'right' }} /> : fmtWgt(ln.weight)}</td>
                <td style={td}>{isEditable ? <input type="number" step="0.01" value={ln.rate === 0 ? '' : ln.rate} onChange={(e) => updateLine(i, 'rate', parseNum(e.target.value))} onFocus={selectAll} style={{ ...inp, width: '70px', textAlign: 'right' }} /> : fmtAmt(ln.rate)}</td>
                <td style={{ ...td, textAlign: 'right', color: '#38bdf8' }}>{fmtAmt(ln.amount)}</td>
                <td style={td}>{isEditable ? <input value={ln.marka} onChange={(e) => updateLine(i, 'marka', e.target.value)} style={{ ...inp, width: '60px' }} /> : ln.marka}</td>
                <td style={td}>{isEditable ? <input value={ln.so_no} onChange={(e) => updateLine(i, 'so_no', e.target.value)} style={{ ...inp, width: '60px' }} /> : ln.so_no}</td>
                {isEditable && <td style={td}><button onClick={() => removeLine(i)} title="Remove" style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: '14px' }}>✕</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isEditable && (
        <button onClick={addLine} style={{ marginTop: '0.4rem', ...btnStyle() }}>+ Add Line</button>
      )}
    </div>
  );
}

/* ── Style helpers ── */
const th = { padding: '4px 6px', borderBottom: '1px solid #334', textAlign: 'left', whiteSpace: 'nowrap', color: '#94a3b8' };
const td = { padding: '3px 5px', borderBottom: '1px solid #1e293b', verticalAlign: 'middle' };
const inp = { background: '#0f172a', color: '#e0e0e0', border: '1px solid #334', borderRadius: '3px', padding: '2px 4px', fontSize: '12px' };
const lbl = { display: 'flex', flexDirection: 'column', fontSize: '11px', color: '#94a3b8', gap: '2px' };
function btnStyle(col) {
  const colors = { green: '#166534', blue: '#1e3a5f', red: '#7f1d1d', default: '#1e293b' };
  return { background: colors[col] || colors.default, color: '#e0e0e0', border: '1px solid #334', borderRadius: '4px', padding: '4px 10px', cursor: 'pointer', fontSize: '12px' };
}
