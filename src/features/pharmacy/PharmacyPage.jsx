import React, { useEffect, useRef, useState } from 'react';
import { Pill, ShieldCheck, Clock3 } from 'lucide-react';
import { api } from '../../services/api.js';
import { Button, Card, Badge, Back, PatientForm, Medicines, PrescriptionDetails, OrderDetails } from './PharmacyParts.jsx';
import { date } from './format.js';
import { Checkout } from './Checkout.jsx';
import './pharmacy.css';
export function PharmacyPage({ user }) {
  const admin = ['admin', 'pharmacist'].includes(user.role);
  const [profile, setProfile] = useState(null);
  const [prescriptions, setPrescriptions] = useState([]); const [orders, setOrders] = useState([]);
  const [page, setPage] = useState('home'); const [selected, setSelected] = useState(null);
  const [verification, setVerification] = useState(null); const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const locked = useRef(false);
  async function run(task) {
    if (locked.current) return;
    locked.current = true; setBusy(true); setError('');
    try { await task(); } catch (e) { setError(e.message); } finally { locked.current = false; setBusy(false); }
  }
  async function load() {
    if (admin) { setOrders((await api('/pharmacy/orders')).orders); return; }
    const data = await api('/profile'); setProfile(data.profile);
    if (!data.profile.dateOfBirth || !data.profile.fullName || !data.profile.phone) { setPage('profile'); return; }
    const [p, o] = await Promise.all([api('/prescriptions'), api('/orders')]); setPrescriptions(p.prescriptions); setOrders(o.orders);
  }
  // Component is keyed by the authenticated user. Initial fetch intentionally runs once.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react/set-state-in-effect
  useEffect(() => { run(load); }, []);
  const home = () => { setPage('home'); setSelected(null); setOrder(null); setNotice(''); run(load); };
  async function openOrder(orderId) {
    const data = await api(`${admin ? '/pharmacy' : ''}/orders/${orderId}`); setOrder(data.order); setPage('tracking');
  }
  const active = prescriptions.filter(p => ['ACTIVE', 'ISSUED'].includes(p.status));
  const inactive = prescriptions.filter(p => !['ACTIVE', 'ISSUED'].includes(p.status));
  return <div className="u-container u-fadein ph-page" aria-busy={busy}>
    <header className="ph-header"><span className="ph-icon"><Pill size={27} /></span><div><p className="ph-eyebrow">UNSPOKEN · PHARMACY</p><h1 className="u-display">{admin ? 'Pharmacy workspace' : 'Your prescribed medicines'}</h1><p>{admin ? 'Review prescriptions and manage demo fulfillment.' : 'A private, guided path from your prescription to delivery.'}</p></div></header>
    <div className="ph-demo"><ShieldCheck size={20} /><div><strong>Demo / mock integration · Wellness Pharmacy Chain</strong><p>No real pharmacy verification, payments or deliveries. Only doctor-issued prescriptions associated with your account are available here.</p></div></div>
    {error && <div role="alert" className="ph-error">{error} <Button secondary disabled={busy} onClick={() => run(page === 'tracking' && order ? () => openOrder(order.orderId) : load)}>Retry</Button></div>}
    {notice && <div role="status" className="ph-demo">{notice}</div>}
    {busy && <p role="status">Loading securely…</p>}
    {page !== 'home' && <Back onClick={home} />}
    {page === 'profile' && profile && <PatientForm key={profile.dateOfBirth} profile={profile} busy={busy} onSave={values => run(async () => { await api('/profile', 'PATCH', values); setPage('home'); await load(); setNotice('Patient information saved.'); })} />}
    {page === 'home' && <>
      {!admin && profile && <div className="ph-row ph-toolbar"><p><ShieldCheck size={15} /> Prescriptions stay separate from your community activity.</p><Button secondary disabled={busy} onClick={() => setPage('profile')}>Patient information</Button></div>}
      {!admin && <><h2 className="u-display">Active prescriptions</h2>{!active.length && !busy && <Card><Pill size={26} color="var(--primary)" /><h3>No active prescriptions</h3><p>A doctor must issue a prescription before you can order. Community posts and chats never create prescriptions.</p></Card>}
        <div className="ph-grid">{active.map(p => <Card key={p.prescriptionId}><div className="ph-row"><Badge value={p.status} /><Badge value={p.verificationStatus} /></div><p className="ph-reference">{p.prescriptionId}</p><h3>{p.doctorName || 'Unspoken professional'}</h3><p>Issued {date(p.issuedAt)} · Expires {date(p.expiryDate)}</p><Medicines medicines={p.medicines} /><Button disabled={busy} onClick={() => run(async () => { setSelected(p); setVerification(null); setPage('prescription'); const result = await api(`/prescriptions/${p.prescriptionId}/verify`, 'POST', {}); setVerification(result.verification); })}>Get Medicine</Button></Card>)}</div>
        {!!inactive.length && <><h2 className="u-display">Expired & previous prescriptions</h2><div className="ph-grid">{inactive.map(p => <Card key={p.prescriptionId}><Badge value={p.status} /><p className="ph-reference">{p.prescriptionId}</p><p>Expires {date(p.expiryDate)}</p><Button secondary onClick={() => { setSelected(p); setVerification(null); setPage('prescription'); }}>View prescription</Button></Card>)}</div></>}
      </>}
      <div className="ph-row"><h2 className="u-display">{admin ? 'Incoming orders' : 'Previous orders'}</h2><Button secondary disabled={busy} onClick={() => run(load)}>Refresh</Button></div>
      {!orders.length && !busy && <Card><Clock3 size={24} color="var(--primary)" /><h3>No orders yet</h3><p>{admin ? 'Submitted demo orders will appear here.' : 'Your orders and delivery updates will appear here.'}</p></Card>}
      <div className="ph-grid">{orders.map(o => <Card key={o.orderId}><Badge value={o.status} /><p className="ph-reference">{o.orderId}</p><p className="ph-reference">{o.prescriptionId}</p><p>{date(o.createdAt)} · Payment: {o.paymentStatus}</p><p>{o.medicines.map(m => m.medicineName).join(', ')}</p><Button secondary disabled={busy} onClick={() => run(() => openOrder(o.orderId))}>{admin ? 'Review order' : 'Track order'}</Button></Card>)}</div>
    </>}
    {page === 'prescription' && selected && <><PrescriptionDetails prescription={selected} />{['ACTIVE', 'ISSUED'].includes(selected.status) && <Card><h2 className="u-display">Prescription verification</h2><p>The local backend checks ownership, expiry, eligibility and prescribed medicines.</p>{verification && <p role="status">{verification.message}</p>}<Button disabled={busy} onClick={() => run(async () => { const result = await api(`/prescriptions/${selected.prescriptionId}/verify`, 'POST', {}); setVerification(result.verification); if (['VERIFIED', 'REQUIRES_PHARMACIST_REVIEW'].includes(result.verification.status)) setPage('checkout'); })}>Verify prescription & continue</Button></Card>}</>}
    {page === 'checkout' && selected && profile && <Checkout prescription={selected} profile={profile} verification={verification} busy={busy} onOrder={body => run(async () => { const data = await api('/orders', 'POST', body); setOrder(data.order); setPage('tracking'); setNotice('Demo order created. This prescription is now used and cannot create another order.'); })} />}
    {page === 'tracking' && order && <OrderDetails order={order} admin={admin} busy={busy} onRefresh={() => run(() => openOrder(order.orderId))} onStatus={status => run(async () => { const result = await api(`/pharmacy/orders/${order.orderId}/status`, 'PATCH', { status }); setOrder(result.order); setNotice('Demo order status updated.'); })} />}
  </div>;
}
