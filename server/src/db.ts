import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing");

export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }, // encrypted, but certificate not verified
  max: 5,
});