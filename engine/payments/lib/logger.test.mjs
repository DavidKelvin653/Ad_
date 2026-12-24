import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger } from './logger.mjs';

const sink = () => { const lines = []; return { lines, write: (s) => lines.push(JSON.parse(s)) }; };
const fixed = () => new Date('2026-01-01T00:00:00Z');

test('writes one json object per line with fields', () => {
  const s = sink();
  createLogger({ stream: s, now: fixed }).info('order placed', { orderId: 42 });
  assert.deepEqual(s.lines, [{ time: '2026-01-01T00:00:00.000Z', level: 'info', message: 'order placed', orderId: 42 }]);
});

test('levels filter and child loggers bind fields', () => {
  const s = sink();
  const log = createLogger({ level: 'warn', stream: s, now: fixed, fields: { service: 'api' } });
  log.info('hidden');
  log.child({ requestId: 'r1' }).warn('slow');
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].service, 'api');
  assert.equal(s.lines[0].requestId, 'r1');
  assert.throws(() => createLogger({ level: 'loud' }), RangeError);
});

test('errors are serialized with cause and circular fields do not throw', () => {
  const s = sink();
  const log = createLogger({ stream: s, now: fixed });
  log.error('failed', { err: new Error('outer', { cause: new Error('inner') }) });
  assert.equal(s.lines[0].err.message, 'outer');
  assert.equal(s.lines[0].err.cause.message, 'inner');
  const a = {};
  a.self = a;
  log.info('circular', { a });
  assert.equal(s.lines[1].logError, 'unserializable fields');
});
