import { Collection, Db, Document, MongoClient } from 'mongodb';

import { env } from './env';
import {
  BookingDoc,
  CategoryDoc,
  PackageDoc,
  ReviewDoc,
  TransactionDoc,
  UserDoc,
  WishlistDoc,
} from '../types';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectDB(): Promise<Db> {
  if (db) return db;

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not configured in environment variables');
  }

  client = new MongoClient(env.mongodbUri, {
    maxPoolSize: 20,
    serverSelectionTimeoutMS: 30000, // 8000 থেকে বাড়িয়ে 30000 করুন
    family: 4, // IPv4 ফোর্স করার জন্য এটি যোগ করুন
  });

  await client.connect();
  db = env.mongodbDbName ? client.db(env.mongodbDbName) : client.db();

  await ensureIndexes(db);
  return db;
}

export function getDB(): Db {
  if (!db) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return db;
}

export function collections() {
  const database = getDB();
  return {
    users: database.collection<UserDoc>('user'),
    jwks: database.collection<Document>('jwks'),
    categories: database.collection<CategoryDoc>('categories'),
    packages: database.collection<PackageDoc>('packages'),
    bookings: database.collection<BookingDoc>('bookings'),
    transactions: database.collection<TransactionDoc>('transactions'),
    reviews: database.collection<ReviewDoc>('reviews'),
    wishlists: database.collection<WishlistDoc>('wishlists'),
  };
}

async function ensureIndexes(database: Db): Promise<void> {
  await Promise.all([
    database
      .collection('categories')
      .createIndex({ slug: 1 }, { unique: true }),
    database
      .collection('packages')
      .createIndex({ managerId: 1, createdAt: -1 }),
    database
      .collection('packages')
      .createIndex({ categoryId: 1, pricePerPerson: 1 }),
    database
      .collection('packages')
      .createIndex({ name: 'text', description: 'text' }),
    database
      .collection('bookings')
      .createIndex({ customerId: 1, createdAt: -1 }),
    database
      .collection('bookings')
      .createIndex({ managerId: 1, status: 1, eventDate: 1 }),
    database
      .collection('bookings')
      .createIndex({ bookingCode: 1 }, { unique: true }),
    database
      .collection('transactions')
      .createIndex({ transactionId: 1 }, { unique: true }),
    database
      .collection('transactions')
      .createIndex({ bookingId: 1, status: 1 }),
    database
      .collection('reviews')
      .createIndex({ bookingId: 1 }, { unique: true }),
    database.collection('reviews').createIndex({ packageId: 1, createdAt: -1 }),
    database
      .collection('wishlists')
      .createIndex({ customerId: 1, packageId: 1 }, { unique: true }),
  ]);
}

export function getCollection<T extends Document>(name: string): Collection<T> {
  return getDB().collection<T>(name);
}
