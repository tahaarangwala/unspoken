import React, { useState } from 'react';
import { Pill, ShieldCheck, Package, ArrowLeft } from 'lucide-react';
import { label, date } from './format.js';
export function Button({ children, secondary, ...props }) { return <button className={`u-btn u-btn-${secondary ? 'secondary' : 'primary'} u-focus`} {...props}>{children}</button>; }
export function Card({ children }) { return <section className="u-card ph-card">{children}</section>; }
export function Badge({ value }) { return <span className="u-chip">{label(value)}</span>; }
export function Back({ onClick }) { return <Button secondary onClick={onClick}><ArrowLeft size={15} /> Back to pharmacy</Button>; }
export function Medicines({ medicines }) {
  return <div className="ph-medicines">{medicines.map((m, i) => <div key={i} className="ph-medicine">
    <Pill size={19} color="var(--primary)" /><div><strong>{m.medicineName} · {m.strength}</strong>
      <p>{m.dosage} · {m.frequency} · {m.duration} · Quantity {m.quantity}</p>
      <p>{m.route && `${m.route}. `}{m.instructions}</p>
      {m.requiresPharmacistReview && <span className="u-chip">Pharmacist verification required</span>}
    </div></div>)}</div>;
}
export function PrescriptionDetails({ prescription: p }) {
  return <Card><div className="ph-row"><h2 className="u-display">Prescription details</h2><Badge value={p.status} /></div>
    <p className="ph-reference">{p.prescriptionId}</p><p>Doctor: {p.doctorName || 'Unspoken professional'}</p>
    <p>Issued {date(p.issuedAt)} · Expires {date(p.expiryDate)}</p><Badge value={p.verificationStatus} />
    <Medicines medicines={p.medicines} /><p>{p.instructions}</p>
  </Card>;
}
export function PatientForm({ profile, onSave, busy }) {
  const [values, setValues] = useState({ fullName: profile.fullName, dateOfBirth: profile.dateOfBirth, phone: profile.phone });
  return <Card><ShieldCheck size={24} color="var(--primary)" /><h2 className="u-display">Your pharmacy information</h2>
    <p>Used privately for prescription verification and delivery. Your community identity is never shared with pharmacy staff.</p>
    <form onSubmit={e => { e.preventDefault(); onSave(values); }} className="ph-form">
      <label className="u-label">Full legal name<input required minLength={2} maxLength={200} className="u-input" autoComplete="name" value={values.fullName} onChange={e => setValues({ ...values, fullName: e.target.value })} /></label>
      <label className="u-label">Date of birth<input required type="date" className="u-input" max={new Date().toISOString().slice(0, 10)} disabled={!!profile.dateOfBirth} value={values.dateOfBirth} onChange={e => setValues({ ...values, dateOfBirth: e.target.value })} /><small>18+ required. Once recorded, this date cannot be changed here.</small></label>
      <label className="u-label">Phone<input required type="tel" minLength={10} maxLength={18} pattern="[+0-9 ()\-]{10,18}" className="u-input" autoComplete="tel" value={values.phone} onChange={e => setValues({ ...values, phone: e.target.value })} /></label>
      <label className="u-label">Account email<input className="u-input" type="email" readOnly value={profile.email} /></label>
      <Button disabled={busy}>{busy ? 'Saving…' : 'Save patient information'}</Button>
    </form></Card>;
}
export function OrderDetails({ order: o, onRefresh, busy, admin, onStatus }) {
  return <><Card><div className="ph-row"><h2 className="u-display"><Package size={22} /> {admin ? 'Pharmacy order details' : 'Order tracking'}</h2><Badge value={o.status} /></div>
    <p className="ph-reference">{o.orderId}</p><p className="ph-reference">Prescription: {o.prescriptionId}</p>
    <p>Ordered {date(o.createdAt)} · Estimated demo delivery {date(o.estimatedDelivery)}</p>
    <p>Verification: {label(o.verificationStatus)} · Pharmacist review: {label(o.pharmacistReviewStatus)}</p>
    <Medicines medicines={o.medicines} />
    <h3>Delivery</h3><p>{o.delivery.fullName} · {o.delivery.phone}</p><p>{o.delivery.address}, {o.delivery.city}, {o.delivery.state} {o.delivery.postalCode}</p>
    <p>Demo total: ₹{o.total} · {o.paymentMethod} · {label(o.paymentStatus)}</p>
    <p>No money is charged and no medicines are dispatched.</p>
    <Button secondary disabled={busy} onClick={onRefresh}>Refresh status</Button>
  </Card><Card><h2 className="u-display">Order timeline</h2><ol className="ph-timeline">{o.statusHistory.map((entry, i) => <li key={i}><strong>{label(entry.status)}</strong><span>{new Date(entry.at).toLocaleString()}</span></li>)}</ol>
    {admin && <><h3>Update demo fulfillment</h3>{o.pharmacistReviewStatus === 'PENDING' && <p>Review the prescribed medicines before confirming. Approval is a demo pharmacist action.</p>}<div className="ph-row">{o.allowedStatuses.map(status => <Button key={status} secondary disabled={busy} onClick={() => onStatus(status)}>{label(status)}</Button>)}{!o.allowedStatuses.length && <p>This order is final.</p>}</div></>}
  </Card></>;
}
