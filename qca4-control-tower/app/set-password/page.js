'use client';
import { useState } from 'react';

export default function SetPassword() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (pw.length < 8) { setMsg('كلمة المرور يجب أن تكون 8 أحرف على الأقل · Use at least 8 characters'); return; }
    if (pw !== pw2) { setMsg('الكلمتان غير متطابقتين · The two passwords do not match'); return; }
    setBusy(true); setMsg('');
    const token = new URLSearchParams(window.location.search).get('t') || '';
    const r = await fetch('/api/set-password', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password: pw }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error || 'تعذر حفظ كلمة المرور'); setBusy(false); return; }
    window.location.href = '/app.html';
  }

  const input = { border: '1px solid #e5eaf0', borderRadius: 9, padding: '11px 12px', fontSize: 14, direction: 'ltr' };
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#14263d', fontFamily: 'Inter,"Segoe UI",Tahoma,Arial,sans-serif', padding: 18, boxSizing: 'border-box' }}>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: 380, background: '#fff', borderRadius: 16, padding: 22, boxShadow: '0 18px 50px #0a162a66', boxSizing: 'border-box' }}>
        <div style={{ fontSize: 13, letterSpacing: 1.4, color: '#718096', fontWeight: 800 }}>DARK STORE</div>
        <h1 style={{ fontSize: 19, margin: '6px 0 4px', color: '#182433' }}>اختر كلمة المرور</h1>
        <p style={{ fontSize: 12.5, color: '#718096', margin: '0 0 16px' }}>Choose your password · this link works once</p>
        <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#59687b', marginBottom: 12 }}>
          كلمة المرور · Password
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="new-password" style={input} />
        </label>
        <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#59687b' }}>
          تأكيد كلمة المرور · Confirm
          <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} required autoComplete="new-password" style={input} />
        </label>
        {msg ? <p style={{ color: '#c83e4d', fontSize: 12.5, margin: '12px 0 0' }}>{msg}</p> : null}
        <button type="submit" disabled={busy} style={{ width: '100%', marginTop: 18, background: '#e87932', color: '#fff', border: 0, borderRadius: 10, padding: '12px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? '...' : 'حفظ ودخول · Save and sign in'}
        </button>
      </form>
    </main>
  );
}
