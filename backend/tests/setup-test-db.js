import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

let mongoServer = null;

export async function setupTestDb() {
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (process.env.USE_EXTERNAL_TEST_DB === "true" && process.env.MONGO_URI) {
    try {
      await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
      return mongoose.connection;
    } catch (err) {
      console.warn("External MONGO_URI connection failed, starting in-memory MongoDB fallback:", err.message);
    }
  }

  // Transactions require a replica set, so use a disposable in-memory replset.
  if (!mongoServer) {
    mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  }
  const uri = mongoServer.getUri();
  process.env.MONGO_URI = uri;

  await mongoose.connect(uri);
  return mongoose.connection;
}

export async function teardownTestDb() {
  if (mongoose.connection && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}

export default { setupTestDb, teardownTestDb };
