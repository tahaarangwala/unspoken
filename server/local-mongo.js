// Downloads/runs an actual local MongoDB binary. No cloud database connection.
// Persistent project-local data; useful when MongoDB Community is not installed.
import 'dotenv/config';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
const root = path.resolve('.mongo');
await mkdir(path.join(root, 'data'), { recursive: true });
const server = await MongoMemoryReplSet.create({
  binary: { downloadDir: path.join(root, 'bin'), version: '7.0.14' },
  instanceOpts: [{ port: 27017, dbPath: path.join(root, 'data') }],
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
});
console.log('Local MongoDB ready at mongodb://127.0.0.1:27017/unspoken?replicaSet=rs0');
console.log('Data persists in .mongo/data. Keep this terminal running.');
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await server.stop({ doCleanup: false }); process.exit(0); });
