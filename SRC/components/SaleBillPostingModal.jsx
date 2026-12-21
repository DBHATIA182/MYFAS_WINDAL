import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { toOracleDate } from '../utils/dateFormat';

const reqOpts = { withCredentials: true, timeout: 120000 };

const TABS = [
  { id: 'ledger', label: 'Ledger' },
  { id: 'stock', label: 'Stock' },
  { id: 'bills', label: 'Bills' },
];

function fmtAmt(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return '';
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtQty(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n === 0) return n === 0 ? '0' : '';
  return String(n);
}

function cell(row, key) {
  const v = row?.[key] ?? row?.[String(key).toLowerCase()];
  return v == null ? '' : v;
}

export default function SaleBillPostingModal({
  open,
  apiBase,
  compCode,
  compUid,
  billDateYmd,
  billNo,
  bType,
  vrType,
  title,
  apiPath = '/api/sale-bill-posting',
  purchasePosting = false,
  onClose,
}) {
  const [tab, setTab] = useState('ledger');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
    if (!compCode || !compUid || !billNo || !billDateYmd || !vrType) return;
    setLoading(true);
    setError('');
    try {
      const oracleDt = toOracleDate(billDateYmd);
      const params = purchasePosting
        ? {
            comp_code: compCode,
            comp_uid: compUid,
            r_date: oracleDt,
            r_no: String(billNo).trim(),
            vr_type: vrType,
          }
        : {
            comp_code: compCode,
            comp_uid: compUid,
            bill_date: oracleDt,
            bill_no: String(billNo).trim(),
            b_type: String(bType || 'N').trim() || 'N',
            vr_type: vrType,
          };
      const { data: out } = await axios.get(`${apiBase}${apiPath}`, {
        params,
        ...reqOpts,
      });
      setData(out);
    } catch (err) {
      setData(null);
      setError(err?.response?.data?.error || err.message || 'Failed to load posting.');
    } finally {
      setLoading(false);
    }
  }, [apiBase, apiPath, bType, billDateYmd, billNo, compCode, compUid, purchasePosting, vrType]);

  useEffect(() => {
    if (!open) return undefined;
    setTab('ledger');
    void load();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, load, onClose]);

  if (!open) return null;

  const counts = data?.counts || { ledger: 0, stock: 0, bills: 0 };
  const totals = data?.totals || {};
  const ledger = Array.isArray(data?.ledger) ? data.ledger : [];
  const stock = Array.isArray(data?.stock) ? data.stock : [];
  const bills = Array.isArray(data?.bills) ? data.bills : [];
  const statusText =
    counts.ledger > 0 && counts.bills > 0
      ? 'Posting found in LEDGER and BILLS.'
      : counts.ledger > 0 || counts.stock > 0 || counts.bills > 0
        ? 'Some posting rows found. Check the other tabs.'
        : 'No posting rows yet. Save the bill first.';

  return createPortal(
    <div className="sale-bill-save-toast-overlay" role="presentation" onClick={onClose}>
      <div
        className="sale-posting-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title || 'Sale bill posting'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sale-posting-modal__head">
          <h3>
            Posting — {title || 'Sale bill'} {billNo} · {toOracleDate(billDateYmd) || ''}
          </h3>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="sale-posting-modal__summary">
          <span>
            Ledger <strong>{counts.ledger}</strong>
            {totals.ledger_dr || totals.ledger_cr
              ? ` (Dr ${fmtAmt(totals.ledger_dr) || '0.00'} / Cr ${fmtAmt(totals.ledger_cr) || '0.00'})`
              : ''}
          </span>
          <span>
            Stock <strong>{counts.stock}</strong>
          </span>
          <span>
            Bills <strong>{counts.bills}</strong>
            {totals.bills_dr || totals.bills_cr
              ? ` (Dr ${fmtAmt(totals.bills_dr) || '0.00'} / Cr ${fmtAmt(totals.bills_cr) || '0.00'})`
              : ''}
          </span>
          <span className="sale-posting-modal__ok">{statusText}</span>
        </div>
        <div className="sale-posting-modal__tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={`sale-posting-modal__tab${tab === t.id ? ' is-active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label} ({counts[t.id] ?? 0})
            </button>
          ))}
          <button type="button" className="btn btn-secondary" onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
        </div>
        {error ? <p className="deploy-update-msg deploy-update-msg--err">{error}</p> : null}
        {loading ? <p>Loading posting…</p> : null}
        <div className="sale-posting-modal__body">
          {!loading && tab === 'ledger' ? (
            ledger.length === 0 ? (
              <p>No LEDGER rows for this voucher.</p>
            ) : (
              <table className="sale-posting-modal__table">
                <thead>
                  <tr>
                    <th>Trn</th>
                    <th>Code</th>
                    <th>Name</th>
                    <th className="num">Dr</th>
                    <th className="num">Cr</th>
                    <th>Detail</th>
                    <th>Dc</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((r, i) => (
                    <tr key={`ld-${i}`}>
                      <td>{cell(r, 'TRN_NO')}</td>
                      <td>{cell(r, 'CODE')}</td>
                      <td>{cell(r, 'AC_NAME')}</td>
                      <td className="num">{fmtAmt(cell(r, 'DR_AMT'))}</td>
                      <td className="num">{fmtAmt(cell(r, 'CR_AMT'))}</td>
                      <td>{cell(r, 'DETAIL')}</td>
                      <td>{cell(r, 'DC_CODE')}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={3}>Grand Total</td>
                    <td className="num">{fmtAmt(totals.ledger_dr) || '0.00'}</td>
                    <td className="num">{fmtAmt(totals.ledger_cr) || '0.00'}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            )
          ) : null}
          {!loading && tab === 'stock' ? (
            stock.length === 0 ? (
              <p>No STOCK rows for this voucher.</p>
            ) : (
              <table className="sale-posting-modal__table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Name</th>
                    <th>St</th>
                    <th className="num">R Qty</th>
                    <th className="num">I Qty</th>
                    <th className="num">R Wt</th>
                    <th className="num">I Wt</th>
                    <th className="num">Rate</th>
                    <th>Godown</th>
                  </tr>
                </thead>
                <tbody>
                  {stock.map((r, i) => (
                    <tr key={`st-${i}`}>
                      <td>{cell(r, 'ITEM_CODE')}</td>
                      <td>{cell(r, 'ITEM_NAME')}</td>
                      <td>{cell(r, 'STATUS')}</td>
                      <td className="num">{fmtQty(cell(r, 'R_QNTY'))}</td>
                      <td className="num">{fmtQty(cell(r, 'I_QNTY'))}</td>
                      <td className="num">{fmtQty(cell(r, 'R_WEIGHT'))}</td>
                      <td className="num">{fmtQty(cell(r, 'I_WEIGHT'))}</td>
                      <td className="num">{fmtAmt(cell(r, 'RATE'))}</td>
                      <td>{cell(r, 'PLANT_CODE')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : null}
          {!loading && tab === 'bills' ? (
            bills.length === 0 ? (
              <p>No BILLS rows for this voucher.</p>
            ) : (
              <table className="sale-posting-modal__table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Bill Dt</th>
                    <th>Bill No</th>
                    <th>B.Type</th>
                    <th className="num">Dr</th>
                    <th className="num">Cr</th>
                    <th>Detail</th>
                    <th className="num">Days</th>
                    <th>V.Date</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((r, i) => (
                    <tr key={`bl-${i}`}>
                      <td>{cell(r, 'CODE')}</td>
                      <td>{cell(r, 'AC_NAME')}</td>
                      <td>{cell(r, 'BILL_DATE')}</td>
                      <td>{cell(r, 'BILL_NO')}</td>
                      <td>{cell(r, 'B_TYPE') || cell(r, 'TYPE')}</td>
                      <td className="num">{fmtAmt(cell(r, 'DR_AMT'))}</td>
                      <td className="num">{fmtAmt(cell(r, 'CR_AMT'))}</td>
                      <td>{cell(r, 'DETAIL')}</td>
                      <td className="num">{cell(r, 'DAYS')}</td>
                      <td>{cell(r, 'V_DATE')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
