// Explicit local operator migration, never an HTTP endpoint.
// Importing only patient roles prevents editable browser data granting staff access.
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { connectDatabase } from './db.js';
import { User } from './models.js';
import { clean, fail } from './validation.js';
export async function importLegacyPatients(records) {
  if (!Array.isArray(records) || records.length > 10000) fail(400, 'INVALID_IMPORT', 'Expected an array of legacy accounts.');
  const patients = records.filter(u => u.role === 'member');
  const documents = patients.map(u => {
    if (!/^usr_[a-f0-9]{16}$/.test(u.id) || !/^pbkdf2\$210000\$[A-Za-z0-9+/]{22}==\$[A-Za-z0-9+/]{43}=$/.test(u.passwordHash)) fail(400, 'INVALID_IMPORT', 'An account has an invalid legacy identifier or password hash.');
    const email = clean(u.email, 'email', 3, 254).toLowerCase();
    if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) fail(400, 'INVALID_IMPORT', 'An account has an invalid email.');
    if (!Number.isSafeInteger(u.anonNumber) || u.anonNumber < 1) fail(400, 'INVALID_IMPORT', 'An account has an invalid anonymous number.');
    return { id: u.id, email, passwordHash: u.passwordHash, role: 'member', anonNumber: u.anonNumber,
      displayName: `Anonymous User #${u.anonNumber}`, emailVerified: u.emailVerified === true,
      ageConfirmedAt: u.ageConfirmedAt ? new Date(u.ageConfirmedAt) : undefined,
      consent: u.consent ? { acceptedAt: new Date(u.consent.acceptedAt), version: clean(u.consent.version, 'consent version') } : undefined,
      createdAt: u.createdAt ? new Date(u.createdAt) : new Date() };
  });
  let imported = 0;
  await mongoose.connection.transaction(async session => {
    imported = 0;
    for (const doc of documents) {
      const existing = await User.findOne({ $or: [{ id: doc.id }, { email: doc.email }] }).session(session);
      if (existing) {
        if (existing.id !== doc.id || existing.email !== doc.email) fail(409, 'IMPORT_CONFLICT', 'A legacy account conflicts with an existing server account. Nothing was imported; resolve the conflict manually.');
        continue;
      }
      await User.create([doc], { session }); imported++;
    }
  });
  return { imported, skippedStaff: records.length - patients.length };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!process.argv[2]) throw new Error('Usage: node server/import-legacy.js <private-export.json>');
    const records = JSON.parse(await readFile(process.argv[2], 'utf8'));
    await connectDatabase(); const result = await importLegacyPatients(records);
    console.log(`Imported ${result.imported} patient accounts; skipped ${result.skippedStaff} staff records. No existing accounts were overwritten.`);
  } catch (error) { console.error(error.code === 'IMPORT_CONFLICT' || error.code === 'INVALID_IMPORT' ? error.message : 'Import failed. Check the private export and database. No partial import was committed.'); process.exitCode = 1; }
  finally { await mongoose.disconnect(); }
}
