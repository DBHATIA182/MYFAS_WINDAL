import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { buildReportHtml, generatePDF, sharePdfWithWhatsApp } from '../utils/pdfgenerator';
import { toInputDateString, toOracleDate, toDisplayDate } from '../utils/dateFormat';
import { DcActionBar } from '../components/DispatchChallanActionBar';
import { printHtmlDocument } from '../utils/openPrintPreviewWindow';

const reqOpts = { withCredentials: true, timeout: 120000 };

function normChType(raw) {
  const c = String(raw ?? 'I')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  return c || 'I';
}

function groupDispatchPrintRows(rows) {
  const map = new Map();
  for (const r of rows) {
    const ct = normChType(r.CH_TYPE ?? r.ch_type);
    const rn = r.R_NO ?? r.r_no;
    const key = `${ct}|${rn}`;
    if (!map.has(key)) {
      const rd = r.R_DATE ?? r.r_date;
      map.set(key, {
        ch_type: ct,
        r_no: rn,
        r_date_display: toDisplayDate(toInputDateString(rd)),
        party: {
          name: r.NAME ?? r.name,
          add1: r.ADD1 ?? r.add1,
          add2: r.ADD2 ?? r.add2,
          city: r.CITY ?? r.city,
          gst: r.GST_NO ?? r.gst_no,
          pan: r.PAN ?? r.pan,
          tel: r.TEL_NO_O ?? r.tel_no_o,
        },
        footer: {
          remarks: r.REMARKS ?? r.remarks,
          truck_no: r.TRUCK_NO ?? r.truck_no,
          tpt: r.TPT ?? r.tpt,
          gr_no: r.GR_NO ?? r.gr_no,
        },
        lines: [],
      });
    }
    map.get(key).lines.push(r);
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.ch_type !== b.ch_type) return a.ch_type.localeCompare(b.ch_type);
    return (Number(a.r_no) || 0) - (Number(b.r_no) || 0);
  });
}

/** Same iframe document wrapper as sale bill print — styles come from buildReportHtml body. */
function buildDispatchChallanIframeDoc(bodyHtml) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=820, initial-scale=0.48, minimum-scale=0.35, maximum-scale=2, user-scalable=yes" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: #e2e8f0;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
        touch-action: pan-x pan-y pinch-zoom;
      }
      body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; min-width: 820px; }
    </style>
  </head>
  <body>${bodyHtml}</body>
</html>`;
}

export default function DispatchChallanPrintScreen({
  apiBase,
  formData,
  defaultChType = 'I',
  defaultRNo = '',
  defaultRDateYmd = '',
  onClose,
}) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compName = formData.comp_name ?? formData.COMP_NAME ?? '';

  const fyStart = toInputDateString(formData.comp_s_dt ?? formData.COMP_S_DT);
  const fyEnd = toInputDateString(formData.comp_e_dt ?? formData.COMP_E_DT);

  const [sDate, setSDate] = useState(() => defaultRDateYmd || fyStart);
  const [eDate, setEDate] = useState(() => defaultRDateYmd || fyEnd);
  const [sNo, setSNo] = useState(() => String(defaultRNo ?? '').trim());
  const [eNo, setENo] = useState(() => String(defaultRNo ?? '').trim());
  const [chType, setChType] = useState(() => normChType(defaultChType));

  const [compdet, setCompdet] = useState(null);
  const [rawRows, setRawRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [ran, setRan] = useState(false);
  const previewFrameRef = useRef(null);

  const challans = useMemo(() => groupDispatchPrintRows(rawRows), [rawRows]);

  const pdfData = useMemo(
    () => ({
      compdet: compdet || {},
      challans,
    }),
    [compdet, challans]
  );

  const pdfMeta = useMemo(
    () => ({
      companyName: compName,
      apiBase,
      startDate: toDisplayDate(sDate),
      endDate: toDisplayDate(eDate),
      chTypeLabel: chType,
      sNo,
      eNo,
    }),
    [compName, apiBase, sDate, eDate, chType, sNo, eNo]
  );

  const shareText = [
    compName,
    'Dispatch challan',
    `${toDisplayDate(sDate)} to ${toDisplayDate(eDate)}`,
    `Type ${normChType(chType)} · Ch ${sNo || '0'}–${eNo || '0'}`,
  ].join('\n');

  const previewBodyHtml = useMemo(() => {
    if (!ran || !challans.length) return '';
    return buildReportHtml('dispatch-challan-print', pdfData, pdfMeta);
  }, [ran, challans.length, pdfData, pdfMeta]);

  const previewIframeHtml = useMemo(() => {
    if (!previewBodyHtml) return '';
    return buildDispatchChallanIframeDoc(previewBodyHtml);
  }, [previewBodyHtml]);

  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${apiBase}/api/compdet-print-header`, {
        params: { comp_code: compCode, comp_uid: compUid },
        ...reqOpts,
      })
      .then((res) => {
        if (!cancelled) setCompdet(res.data || null);
      })
      .catch(() => {
        if (!cancelled) setCompdet(null);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase, compCode, compUid]);

  const runReport = useCallback(async () => {
    setErr('');
    if (!sDate || !eDate) {
      setErr('Starting date and ending date are required.');
      return;
    }
    const sn = Math.max(0, Math.floor(Number(sNo) || 0));
    const en = Math.max(sn, Math.floor(Number(eNo) || 0));
    setLoading(true);
    try {
      const { data } = await axios.get(`${apiBase}/api/dispatch-challan-print`, {
        params: {
          comp_code: compCode,
          comp_uid: compUid,
          s_date: toOracleDate(sDate),
          e_date: toOracleDate(eDate),
          s_no: sn,
          e_no: en,
          ch_type: normChType(chType),
        },
        ...reqOpts,
      });
      setRawRows(Array.isArray(data) ? data : []);
      setRan(true);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Print load failed');
    } finally {
      setLoading(false);
    }
  }, [apiBase, compCode, compUid, sDate, eDate, sNo, eNo, chType]);

  const backToRange = () => {
    setRan(false);
    setRawRows([]);
    setErr('');
  };

  const handlePdf = useCallback(() => {
    generatePDF('dispatch-challan-print', pdfData, pdfMeta).catch((e) => alert(e?.message || String(e)));
  }, [pdfData, pdfMeta]);

  const handleWhatsApp = useCallback(() => {
    sharePdfWithWhatsApp('dispatch-challan-print', pdfData, pdfMeta, shareText).catch((e) =>
      alert(e?.message || String(e))
    );
  }, [pdfData, pdfMeta, shareText]);

  const handleBrowserPrint = useCallback(() => {
    printHtmlDocument(previewIframeHtml, { existingFrame: previewFrameRef.current });
  }, [previewIframeHtml]);

  const hasChallans = challans.length > 0;
  const previewReady = !!previewIframeHtml;

  const previewActionButtons = (
    <>
      <button type="button" className="btn btn-secondary" onClick={backToRange}>
        ← Change range
      </button>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Entry
      </button>
      <button type="button" className="btn btn-secondary" disabled={!previewReady} onClick={handleBrowserPrint}>
        Print
      </button>
      <button type="button" className="btn btn-export" disabled={!hasChallans} onClick={handlePdf}>
        Pdf
      </button>
      <button type="button" className="btn btn-whatsapp" disabled={!hasChallans} onClick={handleWhatsApp}>
        WhatsApp
      </button>
    </>
  );

  const filterActionButtons = (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        ← Back
      </button>
      <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runReport()}>
        {loading ? 'Loading…' : 'Show challans'}
      </button>
    </>
  );

  /* Fresh preview screen after Show challans */
  if (ran) {
    return (
      <div className="slide slide-22-dispatch-challan-print dc-print-screen">
        <header className="dc-print-screen__head">
          <h2 className="sale-bill-page__title">Dispatch challan print — preview</h2>
        </header>

        <DcActionBar position="top" label="Print actions">
          {previewActionButtons}
        </DcActionBar>

        {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}

        <section className="sale-bill-section sale-bill-section--card dc-print-results">
          <div className="dc-print-results__toolbar">
            <p className="sale-bill-totals-summary">
              {challans.length} challan(s) · {rawRows.length} line(s) · Type {chType} · Ch {sNo || '0'}–{eNo || '0'} ·{' '}
              {toDisplayDate(sDate)} – {toDisplayDate(eDate)}
            </p>
            <p className="sale-bill-section__hint dc-print-swipe-hint">
              Pinch to zoom · swipe to see full challan. Pdf / Print use full A4 layout.
            </p>
          </div>
          {challans.length ? (
            <iframe
              ref={previewFrameRef}
              title="Dispatch challan print preview"
              className="dc-print-preview-frame"
              srcDoc={previewIframeHtml}
            />
          ) : (
            <p className="sale-bill-section__hint">No challans in the selected range.</p>
          )}
        </section>

        <DcActionBar position="bottom" label="Print actions">
          {previewActionButtons}
        </DcActionBar>
      </div>
    );
  }

  /* Fresh filter / range screen */
  return (
    <div className="slide slide-22-dispatch-challan-print dc-print-screen">
      <header className="dc-print-screen__head">
        <h2 className="sale-bill-page__title">Dispatch challan print</h2>
      </header>

      <DcActionBar position="top" label="Print range">
        {filterActionButtons}
      </DcActionBar>

      <section className="sale-bill-section sale-bill-section--card dc-print-filters">
        <h3 className="sale-bill-section__title">Print range</h3>
        <div className="dc-print-filters-grid">
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Starting date</span>
            <input type="date" className="form-input" value={sDate} onChange={(e) => setSDate(e.target.value)} />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Ending date</span>
            <input type="date" className="form-input" value={eDate} onChange={(e) => setEDate(e.target.value)} />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Starting ch.no.</span>
            <input
              type="number"
              min={0}
              className="form-input"
              value={sNo}
              onChange={(e) => setSNo(e.target.value)}
            />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Ending ch.no.</span>
            <input
              type="number"
              min={0}
              className="form-input"
              value={eNo}
              onChange={(e) => setENo(e.target.value)}
            />
          </label>
          <label className="sale-bill-field">
            <span className="sale-bill-field__label">Ch.type</span>
            <input
              className="form-input dc-print-ch-type"
              maxLength={1}
              value={chType}
              onChange={(e) => setChType(normChType(e.target.value))}
            />
          </label>
        </div>
        <div className="dc-print-filters-actions">
          <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void runReport()}>
            {loading ? 'Loading…' : 'Show challans'}
          </button>
        </div>
      </section>

      {err ? <p className="deploy-update-msg deploy-update-msg--err">{err}</p> : null}
      {!loading ? (
        <p className="sale-bill-section__hint dc-print-run-hint">
          Enter date and challan number range, then click Show challans to open the print preview.
        </p>
      ) : null}

      <DcActionBar position="bottom" label="Print range">
        {filterActionButtons}
      </DcActionBar>
    </div>
  );
}
