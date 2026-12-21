import 'dotenv/config';
export const config = {
  port: Number(process.env.PORT || 3001),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/unspoken?replicaSet=rs0',
  validityDays: Number(process.env.PRESCRIPTION_VALIDITY_DAYS || 30),
  demo: process.env.DEMO_MODE === 'true',
  origins: (process.env.APP_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(','),
};
if (!Number.isFinite(config.validityDays) || config.validityDays < 1) throw new Error('Invalid prescription validity configuration');
