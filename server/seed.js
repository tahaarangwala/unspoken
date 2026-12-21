import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import { User, Prescription } from './models.js';
import { connectDatabase } from './db.js';
import { config } from './config.js';
import { hashPassword } from '../src/services/crypto.js';
import { createOrder, updateStatus } from './services/pharmacyService.js';
export const demoMedicine = { medicineName: 'DEMO medicine A (not a real medicine)', strength: 'Demo strength', dosage: 'As recorded by demo doctor', frequency: 'Demo schedule', duration: 'Demo course', quantity: 10, instructions: 'Software test fixture only. Do not take or dispense.', route: 'Demo route' };
export const demoDelivery = { fullName: 'Demo Patient', phone: '0000000000', address: '10 Fictional Demo Street', city: 'Demo City', state: 'Demo State', postalCode: '000000' };
export async function seedDemo() {
  if (!config.demo) throw new Error('Set DEMO_MODE=true to explicitly enable demo data.');
  const accounts = [
    ['patient@unspoken.local', 'PatientDemo123', 'member', '1995-05-12'],
    ['minor@unspoken.local', 'MinorDemo123', 'member', `${new Date().getUTCFullYear() - 15}-01-01`],
    ['pharmacy@unspoken.local', 'PharmacyDemo123', 'pharmacist'],
    ['admin@unspoken.local', 'AdminDemo123', 'admin'],
    ['dr.maya@unspoken.local', 'DoctorDemo123', 'professional'],
  ];
  const users = [];
  for (const [email, password, role, dob] of accounts) {
    let user = await User.findOne({ email });
    if (!user) user = await User.create({ email, passwordHash: await hashPassword(password), role, dateOfBirth: dob,
      fullName: 'Demo Patient', phone: demoDelivery.phone, delivery: demoDelivery, emailVerified: true,
      anonNumber: 70000 + users.length, displayName: `Anonymous User #${70000 + users.length}` });
    users.push(user);
  }
  const [patient, minor, , , doctor] = users;
  if (await Prescription.exists({ patientId: patient.id })) return users;
  const issue = (extra = {}) => Prescription.create({ patientId: patient.id, doctorId: doctor.id, doctorName: 'Dr. Demo · fictional prescriber',
    expiryDate: new Date(Date.now() + config.validityDays * 86400000), medicines: [demoMedicine], instructions: 'DEMO record. Not a medical prescription.', ...extra });
  await issue();
  await issue({ expiryDate: new Date(Date.now() - 86400000), status: 'EXPIRED', verificationStatus: 'EXPIRED' });
  await issue({ status: 'CANCELLED' });
  await issue({ medicines: [{ ...demoMedicine, medicineName: 'DEMO medicine B (review fixture)', requiresPharmacistReview: true }] });
  await issue({ patientId: minor.id });
  for (const packed of [false, true]) {
    const p = await issue();
    const order = await createOrder(patient, { prescriptionId: p.prescriptionId, delivery: demoDelivery, paymentMethod: 'COD' });
    await updateStatus(order.orderId, 'VERIFICATION'); await updateStatus(order.orderId, 'CONFIRMED');
    if (packed) { await updateStatus(order.orderId, 'PACKED'); await updateStatus(order.orderId, 'SHIPPED'); }
  }
  return users;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await connectDatabase(); await seedDemo(); console.log('Demo accounts and pharmacy scenarios ready. See README for credentials.'); }
  catch { console.error('Seed failed. Check DEMO_MODE and local MongoDB replica set.'); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
