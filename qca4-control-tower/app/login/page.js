'use client';
import { useState } from 'react';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(j.error || 'تعذر تسجيل الدخول');
        setBusy(false);
        return;
      }
      window.location.href = '/app.html';
    } catch (err) {
      setError('تعذر الاتصال بالخادم');
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#14263d', fontFamily: 'Inter,"Segoe UI",Tahoma,Arial,sans-serif', padding: 18, boxSizing: 'border-box' }}>
      <form onSubmit={submit} style={{ width: '100%', maxWidth: 380, background: '#fff', borderRadius: 16, padding: 22, boxShadow: '0 18px 50px #0a162a66', boxSizing: 'border-box' }}>
        <div style={{ fontSize: 13, letterSpacing: 1.4, color: '#718096', fontWeight: 800 }}>DARK STORE</div>
        <h1 style={{ fontSize: 20, margin: '6px 0 4px', color: '#182433' }}>Operations Control Tower</h1>
        <p style={{ fontSize: 12.5, color: '#718096', margin: '0 0 18px' }}>تسجيل الدخول للمتابعة · Sign in to continue</p>
        <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#59687b', marginBottom: 12 }}>
          البريد الإلكتروني · Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username"
            style={{ border: '1px solid #e5eaf0', borderRadius: 9, padding: '11px 12px', fontSize: 14, direction: 'ltr' }} />
        </label>
        <label style={{ display: 'grid', gap: 6, fontSize: 12, color: '#59687b' }}>
          كلمة المرور · Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password"
            style={{ border: '1px solid #e5eaf0', borderRadius: 9, padding: '11px 12px', fontSize: 14, direction: 'ltr' }} />
        </label>
        {error ? <p style={{ color: '#c83e4d', fontSize: 12.5, margin: '12px 0 0' }}>{error}</p> : null}
        <button type="submit" disabled={busy}
          style={{ width: '100%', marginTop: 18, background: '#e87932', color: '#fff', border: 0, borderRadius: 10, padding: '12px 14px', fontSize: 14, fontWeight: 700, cursor: 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? '...' : 'دخول · Sign in'}
        </button>
      </form>
    </main>
  );
}
