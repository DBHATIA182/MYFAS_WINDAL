import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import SaleEntryScreenHeader from '../components/SaleEntryScreenHeader';
import SaleEntryTopBar from '../components/SaleEntryTopBar';
import SaleBillPostingModal from '../components/SaleBillPostingModal';
import PurchaseBillListScreen from './PurchaseBillListScreen';
import { toInputDateString, toOracleDate } from '../utils/dateFormat';
import { clampYmdToFinYear, defaultDocDateInFinYear, resolveSaleEntryFinYear } from '../utils/saleEntryFinYear';

const reqOpts = { withCredentials: true, timeout: 120000 };

function fmtRs(v) {
  const n = Number(v) || 0;
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function rnd(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function emptyLine() {
  return {
    item_code: '',
    item_name: '',
    p_code: '',
    pur_name: '',
    weight: '',
    rate: '',
    freight: '',
    cgst_per: '',
    sgst_per: '',
    igst_per: '',
  };
}

function rowField(row, key) {
  if (!row) return '';
  return row[key] ?? row[key.toLowerCase()] ?? '';
}

function normCode(v) {
  const s = String(v ?? '').trim();
  if (!s || s === '0') return '';
  const n = Number(s);
  if (Number.isFinite(n) && Math.trunc(n) === n) return String(Math.trunc(n));
  return s.replace(/\.0+$/, '');
}

function sameCode(a, b) {
  const na = normCode(a);
  const nb = normCode(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const xa = Number(na);
  const xb = Number(nb);
  return Number.isFinite(xa) && Number.isFinite(xb) && xa === xb;
}

function isEvFocusable(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.getAttribute('tabindex') === '-1') return false;
  const tag = el.tagName;
  if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') return false;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (type === 'hidden' || type === 'button' || type === 'submit') return false;
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return true;
}

function focusEvInput(el) {
  if (!el || el.disabled) return;
  try {
    el.focus();
    if (typeof el.select === 'function' && el.tagName === 'INPUT') el.select();
  } catch (_) {}
}

function focusNextInForm(rootEl, currentEl) {
  if (!rootEl || !currentEl) return false;
  const list = Array.from(rootEl.querySelectorAll('input, select, textarea')).filter(isEvFocusable);
  const i = list.indexOf(currentEl);
  if (i < 0) return false;
  for (let j = i + 1; j < list.length; j += 1) {
    focusEvInput(list[j]);
    return true;
  }
  return false;
}

function focusNextGridCell(table, row, currentEl) {
  const rows = Array.from(table.querySelectorAll('tbody tr'));
  const rowIdx = rows.indexOf(row);
  const inputs = Array.from(row.querySelectorAll('input, select')).filter(isEvFocusable);
  const colIdx = inputs.indexOf(currentEl);
  if (colIdx >= 0 && colIdx < inputs.length - 1) {
    focusEvInput(inputs[colIdx + 1]);
    return true;
  }
  if (rowIdx >= 0 && rowIdx < rows.length - 1) {
    const below = Array.from(rows[rowIdx + 1].querySelectorAll('input, select')).filter(isEvFocusable);
    if (below.length) {
      focusEvInput(below[0]);
      return true;
    }
  }
  return false;
}

function purchaseOtherCompactMobile(viewMode) {
  if (viewMode === 'mobile') return true;
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 768px)').matches;
}

export default function Slide50PurchaseOther({ apiBase, formData, userName, viewMode, onPrev }) {
  const compCode = formData.comp_code ?? formData.COMP_CODE;
  const compUid = formData.comp_uid ?? formData.COMP_UID;
  const compYearLogin = formData.comp_year ?? formData.COMP_YEAR ?? '';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [perm, setPerm] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [lookups, setLookups] = useState({ parties: [], items: [], plants: [], accounts: [] });
  const [mode, setMode] = useState('new');
  const [rDateYmd, setRDateYmd] = useState('');
  const [rNo, setRNo] = useState('');
  const [billDateYmd, setBillDateYmd] = useState('');
  const [billNo, setBillNo] = useState('');
  const [code, setCode] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyLc, setPartyLc] = useState('L');
  const [partyQ, setPartyQ] = useState('');
  const [plantCode, setPlantCode] = useState('');
  const [inputYn, setInputYn] = useState('');
  const [remarks, setRemarks] = useState('');
  const [cgstCode, setCgstCode] = useState('');
  const [sgstCode, setSgstCode] = useState('');
  const [igstCode, setIgstCode] = useState('');
  const [tcsPer, setTcsPer] = useState('');
  const [tcsCode, setTcsCode] = useState('');
  const [ntdsPer, setNtdsPer] = useState('');
  const [ntdsCode, setNtdsCode] = useState('');
  const [nature, setNature] = useState('');
  const [lines, setLines] = useState([emptyLine(), emptyLine(), emptyLine()]);
  const [listOpen, setListOpen] = useState(false);
  const [postingOpen, setPostingOpen] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [itemHelp, setItemHelp] = useState(null);
  const [isCompactMobile, setIsCompactMobile] = useState(() => purchaseOtherCompactMobile(viewMode));
  const [natureHelp, setNatureHelp] = useState(null);
  const [natures, setNatures] = useState([]);

  const { fyMinYmd, fyMaxYmd } = useMemo(() => resolveSaleEntryFinYear(formData, ctx), [formData, ctx]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = () => setIsCompactMobile(purchaseOtherCompactMobile(viewMode));
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [viewMode]);
  const can = perm || {};
  const fieldsDisabled = busy || (mode === 'new' ? can.canAdd === false : can.canEdit === false);
  const isCentral = String(partyLc || 'L').toUpperCase() === 'C';

  const priced = useMemo(() => {
    return lines.map((ln) => {
      const weight = Number(ln.weight) || 0;
      const rate = Number(ln.rate) || 0;
      const amount = rnd(weight * rate);
      const freight = rnd(ln.freight);
      const base = rnd(amount + freight);
      let cgst_per = 0;
      let sgst_per = 0;
      let igst_per = 0;
      let cgst_amt = 0;
      let sgst_amt = 0;
      let igst_amt = 0;
      if (isCentral) {
        igst_per = Number(ln.igst_per) || 0;
        igst_amt = rnd((base * igst_per) / 100);
      } else {
        cgst_per = Number(ln.cgst_per) || 0;
        sgst_per = Number(ln.sgst_per) || 0;
        cgst_amt = rnd((base * cgst_per) / 100);
        sgst_amt = rnd((base * sgst_per) / 100);
      }
      return { ...ln, amount, freight, cgst_per, sgst_per, igst_per, cgst_amt, sgst_amt, igst_amt };
    });
  }, [isCentral, lines]);

  const totals = useMemo(() => {
    const amount = rnd(priced.reduce((s, r) => s + (r.item_code ? r.amount : 0), 0));
    const freight = rnd(priced.reduce((s, r) => s + (r.item_code ? r.freight : 0), 0));
    const cgst = rnd(priced.reduce((s, r) => s + (r.item_code ? r.cgst_amt : 0), 0));
    const sgst = rnd(priced.reduce((s, r) => s + (r.item_code ? r.sgst_amt : 0), 0));
    const igst = rnd(priced.reduce((s, r) => s + (r.item_code ? r.igst_amt : 0), 0));
    const bill = rnd(amount + freight + cgst + sgst + igst);
    const tcs = rnd((bill * (Number(tcsPer) || 0)) / 100);
    const ntds = rnd((amount * (Number(ntdsPer) || 0)) / 100);
    return { amount, freight, cgst, sgst, igst, bill, tcs, ntds, net: rnd(bill - ntds) };
  }, [priced, tcsPer, ntdsPer]);

  const partyHits = useMemo(() => {
    const q = partyQ.trim().toLowerCase();
    if (!q) return [];
    return (lookups.parties || [])
      .filter((p) => {
        const blob = `${p.CODE ?? p.code} ${p.NAME ?? p.name} ${p.CITY ?? p.city}`.toLowerCase();
        return blob.includes(q);
      })
      .slice(0, 12);
  }, [lookups.parties, partyQ]);

  const applyParty = (p) => {
    const pc = String(p.CODE ?? p.code ?? '').trim();
    setCode(pc);
    setPartyName(String(p.NAME ?? p.name ?? '').trim());
    setPartyLc(String(p.L_C ?? p.l_c ?? 'L').trim().toUpperCase() || 'L');
    setPartyQ('');
  };

  const patchLine = (idx, patch) => {
    setLines((prev) => prev.map((ln, i) => (i === idx ? { ...ln, ...patch } : ln)));
  };

  const accountName = (pc) => {
    const code = normCode(pc);
    if (!code) return '';
    const ac = (lookups.accounts || []).find((a) => sameCode(a.CODE ?? a.code, code));
    return ac ? String(ac.NAME ?? ac.name ?? '').trim() : '';
  };

  const expenseHead = (ln) => String(ln?.pur_name || '').trim() || accountName(ln?.p_code);

  const applyItemMaster = (idx, item, typedCode) => {
    const itemCode = String(item?.ITEM_CODE ?? item?.item_code ?? typedCode ?? '').trim().toUpperCase();
    const patch = { item_code: itemCode };
    if (item) {
      patch.item_name = String(item.ITEM_NAME ?? item.item_name ?? '').trim();
      const pc = normCode(item.P_CODE ?? item.p_code);
      patch.p_code = pc;
      patch.pur_name = pc ? accountName(pc) : '';
      const tax = Number(item.TAX_PER ?? item.tax_per) || 0;
      if (tax) {
        if (isCentral) {
          patch.igst_per = String(tax);
          patch.cgst_per = '';
          patch.sgst_per = '';
        } else {
          const half = String(rnd(tax / 2));
          patch.cgst_per = half;
          patch.sgst_per = half;
          patch.igst_per = '';
        }
      }
    }
    patchLine(idx, patch);
  };

  const onItemCode = (idx, value) => {
    const itemCode = value.trim().toUpperCase();
    const item = (lookups.items || []).find(
      (it) => String(it.ITEM_CODE ?? it.item_code ?? '').trim().toUpperCase() === itemCode
    );
    applyItemMaster(idx, item, itemCode);
  };

  const natureHelpRows = useMemo(() => {
    if (!natureHelp) return [];
    const q = String(natureHelp.q ?? '').trim().toLowerCase();
    const list = natures || [];
    const filtered = q
      ? list.filter((row) => String(row.NATURE ?? row.nature ?? '').toLowerCase().includes(q))
      : list;
    return filtered;
  }, [natureHelp, natures]);

  const pickNature = (value) => {
    setNature(String(value ?? '').trim());
    setNatureHelp(null);
  };

  const itemHelpRows = useMemo(() => {
    if (!itemHelp) return [];
    const q = String(itemHelp.q ?? '').trim().toLowerCase();
    const list = lookups.items || [];
    const filtered = q
      ? list.filter((it) =>
          `${it.ITEM_CODE ?? it.item_code ?? ''} ${it.ITEM_NAME ?? it.item_name ?? ''}`.toLowerCase().includes(q)
        )
      : list;
    return filtered.slice(0, 40);
  }, [itemHelp, lookups.items]);

  const onPurCode = (idx, value) => {
    const pc = value.replace(/\D/g, '').slice(0, 8);
    patchLine(idx, { p_code: pc, pur_name: pc ? accountName(pc) : '' });
  };

  const applyRows = useCallback((rows) => {
    if (!rows?.length) return false;
    const h = rows[0];
    setCode(String(rowField(h, 'CODE')).trim());
    setPartyName(String(rowField(h, 'NAME')).trim());
    setBillDateYmd(toInputDateString(rowField(h, 'BILL_DATE')) || toInputDateString(rowField(h, 'R_DATE')) || '');
    setBillNo(String(rowField(h, 'BILL_NO')).trim());
    setPlantCode(String(rowField(h, 'PLANT_CODE')).trim());
    setRemarks(String(rowField(h, 'REMARKS')).trim());
    setInputYn(String(rowField(h, 'INPUT_YN')).trim());
    setCgstCode(String(rowField(h, 'CGST_CODE') || '').trim());
    setSgstCode(String(rowField(h, 'SGST_CODE') || '').trim());
    setIgstCode(String(rowField(h, 'IGST_CODE') || '').trim());
    setTcsPer(String(rowField(h, 'TCS_PER') || ''));
    setTcsCode(String(rowField(h, 'TCS_CODE') || '').trim());
    setNtdsPer(String(rowField(h, 'NTDS_PER') || ''));
    setNtdsCode(String(rowField(h, 'NTDS_CODE') || '').trim());
    setNature(String(rowField(h, 'NATURE') || '').trim());
    setLines(
      rows.map((r) => ({
        item_code: String(rowField(r, 'ITEM_CODE')).trim(),
        item_name: String(rowField(r, 'ITEM_NAME')).trim(),
        p_code: normCode(rowField(r, 'P_CODE')),
        pur_name: String(rowField(r, 'PUR_NAME')).trim(),
        weight: String(rowField(r, 'WEIGHT') ?? ''),
        rate: String(rowField(r, 'RATE') ?? ''),
        freight: String(rowField(r, 'FREIGHT') ?? ''),
        cgst_per: String(rowField(r, 'CGST_PER') ?? ''),
        sgst_per: String(rowField(r, 'SGST_PER') ?? ''),
        igst_per: String(rowField(r, 'IGST_PER') ?? ''),
      }))
    );
    setMode('edit');
    setSavedOnce(true);
    return true;
  }, []);

  const loadVoucher = useCallback(
    async (dateYmd, no) => {
      const oracle = toOracleDate(dateYmd);
      const rn = String(no ?? '').trim();
      if (!oracle || !rn) return false;
      const { data } = await axios.get(`${apiBase}/api/purchase-bill-raw`, {
        params: { comp_code: compCode, comp_uid: compUid, type: 'EV', r_date: oracle, r_no: rn },
        ...reqOpts,
      });
      const rows = Array.isArray(data) ? data : [];
      if (!rows.length) return false;
      applyRows(rows);
      setRNo(rn);
      setRDateYmd(dateYmd);
      return true;
    },
    [apiBase, applyRows, compCode, compUid]
  );

  useEffect(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      setErr('');
      try {
        const [pRes, cRes] = await Promise.all([
          axios.get(`${apiBase}/api/purchase-bill-user-permissions`, {
            params: { comp_code: compCode, comp_uid: compUid, user_name: userName || '' },
            ...reqOpts,
          }),
          axios.get(`${apiBase}/api/purchase-bill-form-context`, {
            params: { comp_code: compCode, comp_uid: compUid, ...(compYearLogin ? { comp_year: compYearLogin } : {}) },
            ...reqOpts,
          }),
        ]);
        if (cancel) return;
        setPerm(pRes.data);
        setCtx(cRes.data);
        if (!pRes.data?.canOpen) setErr('Access Denied');
        const doc = defaultDocDateInFinYear(
          toInputDateString(cRes.data?.COMP_S_DT),
          toInputDateString(cRes.data?.COMP_E_DT)
        );
        setRDateYmd(doc);
        setBillDateYmd(doc);
        setPlantCode(String(cRes.data?.G_PLANT_CODE ?? '').trim());
        setCgstCode(String(cRes.data?.G_CGST_CODE ?? '').trim());
        setSgstCode(String(cRes.data?.G_SGST_CODE ?? '').trim());
        setIgstCode(String(cRes.data?.G_IGST_CODE ?? '').trim());
        setTcsCode(String(cRes.data?.G_TCS_CODE ?? '').trim());
        setNtdsCode(String(cRes.data?.G_NTDS_CODE ?? '').trim());
        const oracle = toOracleDate(doc);
        if (oracle) {
          const nRes = await axios.get(`${apiBase}/api/purchase-bill-next-r-no`, {
            params: { comp_code: compCode, comp_uid: compUid, type: 'EV', scope: 'date', r_date: oracle },
            ...reqOpts,
          });
          if (!cancel) setRNo(String(nRes.data?.next_r_no ?? '1'));
        }
      } catch (e) {
        if (!cancel) setErr(e?.response?.data?.error || e.message || 'Load failed');
      } finally {
        if (!cancel) setLoading(false);
      }
      try {
        const lRes = await axios.get(`${apiBase}/api/purchase-bill-lookups`, {
          params: { comp_code: compCode, comp_uid: compUid },
          ...reqOpts,
        });
        if (cancel) return;
        setLookups({
          parties: lRes.data?.parties || [],
          items: lRes.data?.items || [],
          plants: lRes.data?.plants || [],
          accounts: lRes.data?.expenseCodes || [],
        });
      } catch (e) {
        if (!cancel) setErr(e?.response?.data?.error || e.message || 'Lookup failed');
      }
      try {
        const nRes = await axios.get(`${apiBase}/api/purchase-nature-list`, {
          params: { comp_code: compCode, comp_uid: compUid },
          ...reqOpts,
        });
        if (!cancel) setNatures(Array.isArray(nRes.data) ? nRes.data : []);
      } catch (_) {
        if (!cancel) setNatures([]);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [apiBase, compCode, compUid, compYearLogin, userName]);

  useEffect(() => {
    if (!code) return;
    const p = (lookups.parties || []).find((x) => String(x.CODE ?? x.code) === String(code));
    if (!p) return;
    setPartyName(String(p.NAME ?? p.name ?? '').trim());
    setPartyLc(String(p.L_C ?? p.l_c ?? 'L').trim().toUpperCase() || 'L');
  }, [code, lookups.parties]);

  useEffect(() => {
    if (!(lookups.accounts || []).length) return;
    setLines((prev) => {
      let changed = false;
      const next = prev.map((ln) => {
        if (!ln.p_code) return ln;
        const name = accountName(ln.p_code);
        if (name && name !== ln.pur_name) {
          changed = true;
          return { ...ln, pur_name: name };
        }
        return ln;
      });
      return changed ? next : prev;
    });
  }, [lookups.accounts]);

  const startNew = () => {
    const doc = defaultDocDateInFinYear(fyMinYmd, fyMaxYmd);
    setMode('new');
    setSavedOnce(false);
    setRDateYmd(doc);
    setBillDateYmd(doc);
    setRNo('');
    setBillNo('');
    setCode('');
    setPartyName('');
    setPartyLc('L');
    setRemarks('');
    setInputYn('');
    setNature('');
    setTcsPer('');
    setNtdsPer('');
    setLines([emptyLine(), emptyLine(), emptyLine()]);
    setNotice('');
    setErr('');
  };

  const suggestNextNo = async (dateYmd) => {
    const oracle = toOracleDate(dateYmd);
    if (!oracle || mode !== 'new') return;
    try {
      const { data } = await axios.get(`${apiBase}/api/purchase-bill-next-r-no`, {
        params: { comp_code: compCode, comp_uid: compUid, type: 'EV', scope: 'date', r_date: oracle },
        ...reqOpts,
      });
      setRNo(String(data?.next_r_no ?? ''));
    } catch (_) {}
  };

  const save = async (saveMode) => {
    setErr('');
    setNotice('');
    const oracle = toOracleDate(rDateYmd);
    if (!oracle) {
      setErr('Enter the voucher date');
      return;
    }
    if (saveMode === 'delete') {
      if (!window.confirm('Delete this purchase other-items voucher?')) return;
    }
    setBusy(true);
    try {
      const { data } = await axios.post(
        `${apiBase}/api/purchase-other-save`,
        {
          comp_code: compCode,
          comp_uid: compUid,
          comp_year: compYearLogin,
          user_name: userName,
          mode: saveMode,
          r_date: oracle,
          r_no: rNo,
          header: {
            bill_date: toOracleDate(billDateYmd) || oracle,
            bill_no: billNo,
            code,
            plant_code: plantCode,
            remarks,
            input_yn: inputYn,
            l_c: partyLc,
            cgst_code: cgstCode,
            sgst_code: sgstCode,
            igst_code: igstCode,
            tcs_per: tcsPer,
            tcs_code: tcsCode,
            ntds_per: ntdsPer,
            ntds_code: ntdsCode,
            nature,
          },
          lines: priced
            .filter((ln) => String(ln.item_code || '').trim())
            .map((ln) => ({
              item_code: ln.item_code,
              p_code: ln.p_code,
              weight: ln.weight,
              rate: ln.rate,
              freight: ln.freight,
              cgst_per: ln.cgst_per,
              sgst_per: ln.sgst_per,
              igst_per: ln.igst_per,
            })),
        },
        reqOpts
      );
      if (saveMode === 'delete') {
        setNotice('Deleted');
        startNew();
        return;
      }
      setRNo(String(data?.r_no ?? rNo));
      setMode('edit');
      setSavedOnce(true);
      setNotice(`Saved. Bill ${fmtRs(data?.bill_amt)} · Net payable ${fmtRs(data?.net_payable)}`);
    } catch (e) {
      setErr(e?.response?.data?.error || e.message || 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const handleEnterKey = (e) => {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (!t) return;
    if (natureHelp) {
      if (t.closest('.pb-ev-help')) {
        e.preventDefault();
        const first = natureHelpRows[0];
        if (first) pickNature(first.NATURE ?? first.nature);
      }
      return;
    }
    if (itemHelp) {
      if (t.closest('.pb-ev-help')) {
        e.preventDefault();
        const first = itemHelpRows[0];
        if (first) {
          const lineIdx = itemHelp.idx;
          applyItemMaster(lineIdx, first);
          setItemHelp(null);
          window.requestAnimationFrame(() => {
            const root = document.querySelector('.slide-25-purchase-bill');
            const row = root?.querySelectorAll('.pb-other-table tbody tr')?.[lineIdx];
            const inputs = row ? Array.from(row.querySelectorAll('input, select')).filter(isEvFocusable) : [];
            if (inputs[1]) focusEvInput(inputs[1]);
            else if (inputs[0]) focusEvInput(inputs[0]);
          });
        }
      }
      return;
    }
    if (t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON') return;
    if (t.tagName === 'INPUT' && (t.type === 'button' || t.type === 'submit')) return;
    if (partyHits.length && t.closest('.pb-ev-field--party')) {
      e.preventDefault();
      applyParty(partyHits[0]);
      window.requestAnimationFrame(() => {
        const root = t.closest('.slide-25-purchase-bill');
        if (root) focusNextInForm(root, t);
      });
      return;
    }
    e.preventDefault();
    const row = t.closest('.pb-other-table tbody tr');
    const table = t.closest('.pb-other-table');
    if (row && table && focusNextGridCell(table, row, t)) return;
    if (row && table) {
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      if (rows.indexOf(row) === rows.length - 1 && !fieldsDisabled) {
        setLines((prev) => [...prev, emptyLine()]);
        window.requestAnimationFrame(() => {
          const nextRow = table.querySelectorAll('tbody tr')[rows.length];
          const first = nextRow && Array.from(nextRow.querySelectorAll('input, select')).find(isEvFocusable);
          if (first) focusEvInput(first);
        });
        return;
      }
    }
    const root = t.closest('.slide-25-purchase-bill');
    if (root) focusNextInForm(root, t);
  };

  if (listOpen) {
    return (
      <PurchaseBillListScreen
        apiBase={apiBase}
        formData={formData}
        lookups={{ parties: lookups.parties, items: lookups.items, plants: lookups.plants }}
        docType="EV"
        onClose={() => setListOpen(false)}
        onOpenBill={(row) => {
          const ymd = toInputDateString(row.R_DATE ?? row.r_date);
          const no = row.R_NO ?? row.r_no;
          setListOpen(false);
          void loadVoucher(ymd, no).catch((e) => setErr(e?.response?.data?.error || e.message));
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="slide slide-25-purchase-bill sale-bill-page">
        <p className="sale-list-hint">Loading purchase other items…</p>
      </div>
    );
  }

  return (
    <div
      className={`slide slide-25-purchase-bill sale-bill-page pb-other-entry${isCompactMobile ? ' pb-layout--mobile' : ' sale-entry-desktop'}`}
      onKeyDown={handleEnterKey}
      role="presentation"
    >
      <SaleBillPostingModal
        open={postingOpen}
        apiBase={apiBase}
        compCode={compCode}
        compUid={compUid}
        billDateYmd={rDateYmd}
        billNo={rNo}
        vrType="EV"
        title="Purchase other items"
        apiPath="/api/purchase-bill-posting"
        purchasePosting
        onClose={() => setPostingOpen(false)}
      />
      <SaleEntryScreenHeader
        title="Purchase other items"
        topBar={
          <SaleEntryTopBar
            formData={formData}
            ctx={ctx}
            userName={userName}
            can={can}
            helpReportId="purchase-other-entry"
          />
        }
        extra={
          <p className="pb-header-payable">
            Net payable <strong>{fmtRs(totals.net)}</strong>
            <span>Bill {fmtRs(totals.bill)}</span>
          </p>
        }
      >
        <button type="button" className="btn btn-secondary" onClick={onPrev}>
          ← Back
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setListOpen(true)}>
          List
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={startNew}>
          New
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={!rNo || !rDateYmd || (mode === 'new' && !savedOnce)}
          onClick={() => setPostingOpen(true)}
        >
          Posting
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={fieldsDisabled || can.canOpen === false}
          onClick={() => void save(mode === 'edit' ? 'edit' : 'add')}
        >
          {mode === 'edit' ? 'Update' : 'Save'}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={mode !== 'edit' || can.canDelete === false || busy}
          onClick={() => void save('delete')}
        >
          Delete
        </button>
      </SaleEntryScreenHeader>

      {err ? <p className="form-api-error">{err}</p> : null}
      {notice ? <p className="sale-list-hint">{notice}</p> : null}
      {can.canOpen === false ? <p className="form-api-error">Access Denied</p> : null}

      <section className="sale-bill-section sale-bill-section--card pb-ev-head">
        <div className="pb-ev-head__row">
          <label className="pb-ev-field pb-ev-field--vrdate">
            <span>Vr.Date</span>
            <input
              type="date"
              className="form-input"
              value={rDateYmd}
              min={fyMinYmd || undefined}
              max={fyMaxYmd || undefined}
              disabled={fieldsDisabled}
              onChange={(e) => {
                const ymd = clampYmdToFinYear(e.target.value, fyMinYmd, fyMaxYmd);
                setRDateYmd(ymd);
                if (mode === 'new') void suggestNextNo(ymd);
              }}
            />
          </label>
          <label className="pb-ev-field pb-ev-field--vrno">
            <span>Vr.No.</span>
            <input
              className="form-input"
              value={rNo}
              disabled={fieldsDisabled}
              onChange={(e) => setRNo(e.target.value.replace(/\D/g, '').slice(0, 8))}
              onBlur={() => {
                if (mode === 'new' && !rNo) void suggestNextNo(rDateYmd);
              }}
            />
          </label>
          <label className="pb-ev-field pb-ev-field--billdate">
            <span>Bill Date</span>
            <input
              type="date"
              className="form-input"
              value={billDateYmd}
              min={fyMinYmd || undefined}
              max={fyMaxYmd || undefined}
              disabled={fieldsDisabled}
              onChange={(e) => setBillDateYmd(clampYmdToFinYear(e.target.value, fyMinYmd, fyMaxYmd))}
            />
          </label>
          <label className="pb-ev-field pb-ev-field--billno">
            <span>Bill No.</span>
            <input
              className="form-input"
              value={billNo}
              maxLength={16}
              disabled={fieldsDisabled}
              onChange={(e) => setBillNo(e.target.value)}
            />
          </label>
          <label className="pb-ev-field pb-ev-field--yn">
            <span>Input Y/N</span>
            <select className="form-input" value={inputYn} disabled={fieldsDisabled} onChange={(e) => setInputYn(e.target.value)}>
              <option value="" />
              <option value="Y">Y</option>
              <option value="N">N</option>
            </select>
          </label>
        </div>
        <div className="pb-ev-head__row">
          <label className="pb-ev-field pb-ev-field--party">
            <span>Party</span>
            <input
              className="form-input"
              value={partyQ || code}
              disabled={fieldsDisabled}
              placeholder="Code, name, or city"
              onChange={(e) => {
                setPartyQ(e.target.value);
                setCode('');
                setPartyName('');
                setPartyLc('L');
              }}
            />
            {partyHits.length ? (
              <div className="pb-ev-party-hits" role="listbox">
                {partyHits.map((p) => (
                  <button key={String(p.CODE ?? p.code)} type="button" onClick={() => applyParty(p)}>
                    <span>{p.CODE ?? p.code}</span>
                    <span>{p.NAME ?? p.name}</span>
                    <span>{p.CITY ?? p.city}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </label>
          <label className="pb-ev-field pb-ev-field--name">
            <span>Name</span>
            <input className="form-input" value={partyName} readOnly />
          </label>
          <label className="pb-ev-field pb-ev-field--lc">
            <span>L/C</span>
            <input className="form-input" value={code ? partyLc : ''} readOnly title={isCentral ? 'Central — IGST' : 'Local — CGST and SGST'} />
          </label>
        </div>
        <div className="pb-ev-head__row">
          <label className="pb-ev-field pb-ev-field--plant">
            <span>Plant</span>
            <select className="form-input" value={plantCode} disabled={fieldsDisabled} onChange={(e) => setPlantCode(e.target.value)}>
              <option value="">Select</option>
              {(lookups.plants || []).map((pl) => {
                const pc = String(pl.PLANT_CODE ?? pl.plant_code ?? '');
                return (
                  <option key={pc} value={pc}>
                    {pc} — {pl.PLANT_NAME ?? pl.plant_name}
                  </option>
                );
              })}
            </select>
          </label>
        </div>
      </section>

      <section className="sale-bill-section sale-bill-section--card pb-lines-section">
        <h3 className="pb-section-title">Items</h3>
        <p className="sale-list-hint">F1 on Code opens the item list. PurCd is filled from the item’s purchase code.</p>
        <div className="pb-lines-wrap">
          <table className="report-table pb-lines-table pb-lines-table--fox pb-other-table">
            <colgroup>
              <col className="pb-ev-col-sno" />
              <col className="pb-ev-col-code" />
              <col className="pb-ev-col-iname" />
              <col className="pb-ev-col-pur" />
              <col className="pb-ev-col-pname" />
              <col className="pb-ev-col-num" />
              <col className="pb-ev-col-num" />
              <col className="pb-ev-col-amt" />
              <col className="pb-ev-col-num" />
              <col className="pb-ev-col-tax" />
              <col className="pb-ev-col-tax" />
              <col className="pb-ev-col-amt" />
              <col className="pb-ev-col-amt" />
              <col className="pb-ev-col-tax" />
              <col className="pb-ev-col-amt" />
            </colgroup>
            <thead>
              <tr>
                <th>S.No.</th>
                <th>Code</th>
                <th>Item Name</th>
                <th>PurCd</th>
                <th>Name</th>
                <th className="num">Qty.</th>
                <th className="num">Rate</th>
                <th className="num">Amount</th>
                <th className="num">FGT</th>
                <th className="num">Cgst</th>
                <th className="num">Sgst</th>
                <th className="num">CgstAmt</th>
                <th className="num">SgstAmt</th>
                <th className="num">Igst</th>
                <th className="num">IgstAmt</th>
              </tr>
            </thead>
            <tbody>
              {priced.map((ln, idx) => (
                <tr key={idx}>
                  <td>{idx + 1}</td>
                  <td>
                    <div className="pb-ev-item">
                      <input
                        className="form-input"
                        value={ln.item_code}
                        disabled={fieldsDisabled}
                        onChange={(e) => onItemCode(idx, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'F1') {
                            e.preventDefault();
                            setItemHelp({ idx, q: ln.item_code || '' });
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={fieldsDisabled}
                        title="Item list (F1)"
                        onClick={() => setItemHelp({ idx, q: ln.item_code || '' })}
                      >
                        F1
                      </button>
                    </div>
                  </td>
                  <td>{ln.item_name}</td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.p_code}
                      disabled={fieldsDisabled}
                      onChange={(e) => onPurCode(idx, e.target.value)}
                    />
                  </td>
                  <td className="pb-ev-headname" title={expenseHead(ln)}>{expenseHead(ln)}</td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.weight}
                      disabled={fieldsDisabled}
                      onChange={(e) => patchLine(idx, { weight: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.rate}
                      disabled={fieldsDisabled}
                      onChange={(e) => patchLine(idx, { rate: e.target.value })}
                    />
                  </td>
                  <td className="num">{ln.item_code ? fmtRs(ln.amount) : ''}</td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.freight}
                      disabled={fieldsDisabled}
                      onChange={(e) => patchLine(idx, { freight: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.cgst_per}
                      disabled={fieldsDisabled || isCentral}
                      onChange={(e) => {
                        const v = e.target.value;
                        patchLine(idx, { cgst_per: v, sgst_per: v, igst_per: '' });
                      }}
                    />
                  </td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.sgst_per}
                      disabled={fieldsDisabled || isCentral}
                      onChange={(e) => patchLine(idx, { sgst_per: e.target.value, igst_per: '' })}
                    />
                  </td>
                  <td className="num">{ln.item_code ? fmtRs(ln.cgst_amt) : ''}</td>
                  <td className="num">{ln.item_code ? fmtRs(ln.sgst_amt) : ''}</td>
                  <td>
                    <input
                      className="form-input"
                      value={ln.igst_per}
                      disabled={fieldsDisabled || !isCentral}
                      onChange={(e) => patchLine(idx, { igst_per: e.target.value, cgst_per: '', sgst_per: '' })}
                    />
                  </td>
                  <td className="num">{ln.item_code ? fmtRs(ln.igst_amt) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={fieldsDisabled}
          onClick={() => setLines((prev) => [...prev, emptyLine()])}
        >
          Add line
        </button>
      </section>

      <section className="sale-bill-section sale-bill-section--card pb-ev-foot">
        <div className="pb-ev-foot__row">
          <span>Total</span>
          <span />
          <strong>{fmtRs(totals.amount)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>Freight</span>
          <span />
          <strong>{fmtRs(totals.freight)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>CGST</span>
          <input className="form-input" value={cgstCode} disabled={fieldsDisabled} onChange={(e) => setCgstCode(e.target.value.replace(/\D/g, ''))} />
          <strong>{fmtRs(totals.cgst)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>SGST</span>
          <input className="form-input" value={sgstCode} disabled={fieldsDisabled} onChange={(e) => setSgstCode(e.target.value.replace(/\D/g, ''))} />
          <strong>{fmtRs(totals.sgst)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>IGST</span>
          <input className="form-input" value={igstCode} disabled={fieldsDisabled} onChange={(e) => setIgstCode(e.target.value.replace(/\D/g, ''))} />
          <strong>{fmtRs(totals.igst)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>Tcs %</span>
          <input className="form-input" value={tcsPer} disabled={fieldsDisabled} onChange={(e) => setTcsPer(e.target.value)} />
          <strong>{fmtRs(totals.tcs)}</strong>
          <input className="form-input" value={tcsCode} disabled={fieldsDisabled} title="TCS code" onChange={(e) => setTcsCode(e.target.value.replace(/\D/g, ''))} />
        </div>
        <div className="pb-ev-foot__row">
          <span>Net Amount</span>
          <span />
          <strong>{fmtRs(totals.bill)}</strong>
        </div>
        <div className="pb-ev-foot__row">
          <span>- TDS</span>
          <input className="form-input" value={ntdsPer} disabled={fieldsDisabled} title="TDS %" onChange={(e) => setNtdsPer(e.target.value)} />
          <strong>{fmtRs(totals.ntds)}</strong>
          <input className="form-input" value={ntdsCode} disabled={fieldsDisabled} title="TDS code" onChange={(e) => setNtdsCode(e.target.value.replace(/\D/g, ''))} />
        </div>
        <div className="pb-ev-foot__row pb-ev-foot__row--pay">
          <span>Net Payable Amount</span>
          <span />
          <strong>{fmtRs(totals.net)}</strong>
        </div>
        <label className="pb-ev-foot__wide">
          <span>Nature</span>
          <div className="pb-ev-nature">
            <input
              className="form-input"
              value={nature}
              disabled={fieldsDisabled}
              readOnly={isCompactMobile}
              placeholder={isCompactMobile ? 'Tap Help to choose nature' : ''}
              onChange={(e) => setNature(e.target.value)}
              onClick={() => {
                if (isCompactMobile && !fieldsDisabled) setNatureHelp({ q: nature || '' });
              }}
              onKeyDown={(e) => {
                if (e.key === 'F1') {
                  e.preventDefault();
                  setNatureHelp({ q: nature || '' });
                }
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={fieldsDisabled}
              title={isCompactMobile ? 'Nature list' : 'Nature list (F1)'}
              onClick={() => setNatureHelp({ q: nature || '' })}
            >
              {isCompactMobile ? 'Help' : 'F1'}
            </button>
          </div>
        </label>
        <label className="pb-ev-foot__wide">
          <span>Remarks</span>
          <input className="form-input" value={remarks} disabled={fieldsDisabled} onChange={(e) => setRemarks(e.target.value)} />
        </label>
      </section>
      {natureHelp ? (
        <div className="pb-ev-help" role="dialog" aria-label="Nature list">
          <div className="pb-ev-help__panel">
            <div className="pb-ev-help__head">
              <strong>Nature</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setNatureHelp(null)}>
                Close
              </button>
            </div>
            <input
              className="form-input"
              autoFocus
              placeholder="Nature"
              value={natureHelp.q}
              onChange={(e) => setNatureHelp((prev) => ({ ...prev, q: e.target.value }))}
            />
            <div className="pb-ev-help__list pb-ev-help__list--nature">
              {natureHelpRows.length === 0 ? <p>No nature found.</p> : null}
              {natureHelpRows.map((row) => {
                const name = String(row.NATURE ?? row.nature ?? '').trim();
                return (
                  <button key={name} type="button" onClick={() => pickNature(name)}>
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
      {itemHelp ? (
        <div className="pb-ev-help" role="dialog" aria-label="Item list">
          <div className="pb-ev-help__panel">
            <div className="pb-ev-help__head">
              <strong>Item</strong>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setItemHelp(null)}>
                Close
              </button>
            </div>
            <input
              className="form-input"
              autoFocus
              placeholder="Item code or name"
              value={itemHelp.q}
              onChange={(e) => setItemHelp((prev) => ({ ...prev, q: e.target.value }))}
            />
            <div className="pb-ev-help__list">
              {itemHelpRows.length === 0 ? <p>No item found.</p> : null}
              {itemHelpRows.map((it) => {
                const ic = String(it.ITEM_CODE ?? it.item_code ?? '').trim();
                const pc = normCode(it.P_CODE ?? it.p_code);
                return (
                  <button key={ic} type="button" onClick={() => { applyItemMaster(itemHelp.idx, it); setItemHelp(null); }}>
                    <span>{ic}</span>
                    <span>{it.ITEM_NAME ?? it.item_name}</span>
                    <span>{pc && pc !== '0' ? `Pur ${pc}` : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
