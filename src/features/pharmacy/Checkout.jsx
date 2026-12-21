import React, { useState } from 'react';
import { Button, Card, PrescriptionDetails } from './PharmacyParts.jsx';
import { StepBar } from '../../ui/primitives.jsx';
export function Checkout({ prescription, profile, verification, busy, onOrder }) {
  const [delivery, setDelivery] = useState({ fullName: profile.fullName, phone: profile.phone, address: '', city: '', state: '', postalCode: '', ...profile.delivery });
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const review = verification.status === 'REQUIRES_PHARMACIST_REVIEW';
  return <><StepBar step={2} labels={['Prescription', 'Verification', 'Checkout', 'Tracking']} />
    <Card><h2 className="u-display">{review ? 'Submit for pharmacist review' : 'Confirm your demo order'}</h2><p>{verification.message}</p><p>Medicines and quantities are locked to your prescription. A prescription can be used for only one order, including a review request.</p></Card>
    <PrescriptionDetails prescription={prescription} />
    <Card><form onSubmit={e => { e.preventDefault(); onOrder({ prescriptionId: prescription.prescriptionId, delivery, paymentMethod }); }}>
      <h2 className="u-display">Delivery details</h2><div className="ph-form ph-grid">
        {Object.entries({ fullName: 'Full legal name', phone: 'Phone number', address: 'Full delivery address', city: 'City', state: 'State', postalCode: 'PIN / postal code' }).map(([key, title]) => <label className="u-label" key={key}>{title}<input required className="u-input" type={key === 'phone' ? 'tel' : 'text'} minLength={key === 'address' ? 8 : key === 'phone' ? 10 : key === 'postalCode' ? 3 : 2} maxLength={key === 'postalCode' ? 12 : key === 'phone' ? 18 : 200} autoComplete={{ fullName: 'name', phone: 'tel', address: 'street-address', city: 'address-level2', state: 'address-level1', postalCode: 'postal-code' }[key]} value={delivery[key]} onChange={e => setDelivery({ ...delivery, [key]: e.target.value })} /></label>)}
      </div><p>Confirm carefully: delivery details are locked after submission.</p>
      <fieldset className="ph-payment"><legend>Demo payment</legend>{[['COD', 'Cash on Delivery (Demo)'], ['UPI', 'Pay with UPI (Demo)']].map(([key, title]) => <label key={key}><input type="radio" name="payment" checked={paymentMethod === key} onChange={() => setPaymentMethod(key)} /> {title}</label>)}</fieldset>
      <p>No payment details are collected. UPI simulates payment success; no money moves. Demo pricing is ₹10 per prescribed unit; the backend calculates the final total.</p>
      <Button disabled={busy}>{busy ? 'Submitting…' : review ? 'Submit demo review request' : 'Place demo order'}</Button>
    </form></Card></>;
}
