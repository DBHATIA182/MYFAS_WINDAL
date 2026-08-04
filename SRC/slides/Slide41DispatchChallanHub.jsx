/**
 * Slide41DispatchChallanHub — Dispatch Challan module hub
 * Offers navigation to:
 *   • Dispatch Challan entry (TYPE='DC')
 *   • Dispatch Challan Return entry (TYPE='DR')
 *   • Pending Dispatch Challan report
 */
import React, { useState } from 'react';
import Slide41DcSaleEntry from './Slide41DcSaleEntry';
import Slide39PendingDispatchChallan from './Slide39PendingDispatchChallan';

export default function Slide41DispatchChallanHub({ apiBase, formData, userName, onPrev, onReset }) {
  // sub: null = hub menu, 'DC', 'DR', 'pending'
  const [sub, setSub] = useState(null);

  if (sub === 'DC' || sub === 'DR') {
    return (
      <Slide41DcSaleEntry
        apiBase={apiBase}
        formData={formData}
        userName={userName}
        dcType={sub}
        onPrev={() => setSub(null)}
        onReset={onReset}
      />
    );
  }

  if (sub === 'pending') {
    return (
      <Slide39PendingDispatchChallan
        apiBase={apiBase}
        formData={formData}
        userName={userName}
        onPrev={() => setSub(null)}
        onReset={onReset}
      />
    );
  }

  /* Hub menu */
  return (
    <div style={{ padding: '2rem', fontFamily: 'monospace', color: '#e0e0e0', maxWidth: '480px', margin: '2rem auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <button onClick={onPrev} style={backBtn}>←</button>
        <h2 style={{ margin: 0, fontSize: '18px', color: '#38bdf8' }}>Dispatch Challan</h2>
      </div>
      <p style={{ color: '#64748b', fontSize: '12px', marginBottom: '1.5rem' }}>
        VFP module: <code>dcadd</code> · Table: <code>SALE</code> · Rights: <code>USERS.F11</code>
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <HubCard
          icon="📋"
          title="Dispatch Challan"
          subtitle="New / Edit / Delete dispatch challans  (TYPE = 'DC')"
          color="#1e3a5f"
          onClick={() => setSub('DC')}
        />
        <HubCard
          icon="↩️"
          title="DC Return"
          subtitle="New / Edit / Delete DC return entries  (TYPE = 'DR')"
          color="#3b1f0e"
          onClick={() => setSub('DR')}
        />
        <HubCard
          icon="⏳"
          title="Pending Dispatch Challan"
          subtitle="Dispatched qty not yet sale-billed"
          color="#1a2e1a"
          onClick={() => setSub('pending')}
        />
      </div>
    </div>
  );
}

function HubCard({ icon, title, subtitle, color, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        background: color,
        border: '1px solid #334',
        borderRadius: '8px',
        padding: '1rem 1.25rem',
        textAlign: 'left',
        cursor: 'pointer',
        color: '#e0e0e0',
        transition: 'filter 0.15s',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.filter = 'brightness(1.3)')}
      onMouseLeave={(e) => (e.currentTarget.style.filter = '')}
    >
      <div style={{ fontSize: '20px', marginBottom: '4px' }}>{icon}</div>
      <div style={{ fontWeight: 'bold', fontSize: '14px' }}>{title}</div>
      <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '2px' }}>{subtitle}</div>
    </button>
  );
}

const backBtn = {
  background: 'none', border: '1px solid #334', borderRadius: '4px',
  color: '#e0e0e0', cursor: 'pointer', padding: '4px 10px', fontSize: '14px',
};
