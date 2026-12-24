import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, migrate, schemaVersion, transaction } from './db.mjs';

const fresh = () => connect(join(mkdtempSync(join(tmpdir(), 'db-')), 'app.db'));

test('migrations apply in order and only once', () => {
  const db = fresh();
  assert.equal(schemaVersion(db), 0);
  const steps = ['CREATE TABLE a (x INTEGER)', 'ALTER TABLE a ADD COLUMN y TEXT'];
  assert.equal(migrate(db, steps), 2);
  assert.equal(migrate(db, steps), 2);
  db.prepare('INSERT INTO a (x, y) VALUES (?, ?)').run(1, 'one');
  assert.deepEqual({ ...db.prepare('SELECT x, y FROM a').get() }, { x: 1, y: 'one' });
});

test('a failing migration rolls back and keeps the old version', () => {
  const db = fresh();
  migrate(db, ['CREATE TABLE a (x INTEGER)']);
  assert.throws(() => migrate(db, ['CREATE TABLE a (x INTEGER)', 'CREATE TABLE b (', 'CREATE TABLE c (z)']));
  assert.equal(schemaVersion(db), 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('b', 'c')").get().n, 0);
});

test('transactions commit or roll back as a unit; default schema works', () => {
  const db = fresh();
  assert.equal(migrate(db), 1);
  assert.throws(() => transaction(db, () => {
    db.prepare('INSERT INTO items (name) VALUES (?)').run('kept?');
    throw new Error('boom');
  }));
  transaction(db, () => db.prepare('INSERT INTO items (name) VALUES (?)').run('kept'));
  assert.deepEqual(db.prepare('SELECT name FROM items').all().map((r) => r.name), ['kept']);
});
