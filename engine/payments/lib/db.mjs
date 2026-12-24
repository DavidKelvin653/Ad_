// SQLite persistence with ordered schema migrations (TorchForge recipe node.sqlite.schema-migrations).
// Uses Node's built-in node:sqlite (Node 22.13+; marked experimental by Node, so its API may still change).
import { DatabaseSync } from 'node:sqlite';

// Append new migrations to the end. Never edit or reorder a migration that has shipped.
export const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS items (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     name TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );`,
];

export function connect(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export function schemaVersion(db) {
  return db.prepare('PRAGMA user_version').get().user_version;
}

/** Run fn inside a transaction: committed if it returns, rolled back if it throws. */
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Apply pending migrations in order, each in its own transaction. Returns the new version. */
export function migrate(db, migrations = MIGRATIONS) {
  const current = schemaVersion(db);
  migrations.forEach((sql, i) => {
    const version = i + 1;
    if (version <= current) return;
    transaction(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${Number(version)}`);
    });
  });
  return schemaVersion(db);
}
