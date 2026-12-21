import mongoose from 'mongoose';
import { config } from './config.js';
import { User, Session, Prescription, Order } from './models.js';
import { monitoringModels } from './monitoring/models.js';
export async function connectDatabase(uri = config.mongoUri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([User, Session, Prescription, Order, ...monitoringModels].map(model => model.init()));
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName) throw new Error('Local MongoDB must be started as a replica set (rs0). See README.');
}
