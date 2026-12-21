import { app } from './app.js';
import { connectDatabase } from './db.js';
import { config } from './config.js';
import { createServer } from 'node:https';
import { readFile } from 'node:fs/promises';
import { scanOverdueCheckIns } from './monitoring/scheduler.js';
try {
  await connectDatabase();
  let scanning = false;
  const scan = async () => { if (scanning) return; scanning = true; try { await scanOverdueCheckIns(); } catch { console.error('Monitoring follow-up scan unavailable; check configuration.'); } finally { scanning = false; } };
  await scan(); setInterval(scan, 60000).unref();
  if (process.env.TLS_CERT_PATH && process.env.TLS_KEY_PATH) {
    createServer({ cert: await readFile(process.env.TLS_CERT_PATH), key: await readFile(process.env.TLS_KEY_PATH) }, app).listen(config.port, '127.0.0.1', () => console.log(`Unspoken local HTTPS API ready on port ${config.port}`));
  } else {
    if (process.env.NODE_ENV === 'production') throw new Error('HTTPS certificate required for production mode');
    app.listen(config.port, '127.0.0.1', () => console.log(`Unspoken local demo API: http://127.0.0.1:${config.port}`));
  }
} catch { console.error('Unable to start: check local MongoDB replica set and MONGODB_URI. See README.'); process.exitCode = 1; }
