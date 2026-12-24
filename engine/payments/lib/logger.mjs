// Structured JSON logging: one JSON object per line, levels, bound fields, child loggers and error details.
// Node.js built-ins only.

import process from 'node:process';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

function serialize(value) {
  if (value instanceof Error) {
    return { type: value.name, message: value.message, stack: value.stack, ...(value.cause ? { cause: serialize(value.cause) } : {}) };
  }
  return value;
}

export function createLogger({ level = 'info', stream = process.stdout, fields = {}, now = () => new Date() } = {}) {
  if (!(level in LEVELS)) throw new RangeError(`unknown level ${level}`);
  const threshold = LEVELS[level];
  const write = (lvl, message, extra = {}) => {
    if (LEVELS[lvl] < threshold) return;
    const record = { time: now().toISOString(), level: lvl, message: String(message), ...fields };
    for (const [k, v] of Object.entries(extra)) record[k] = serialize(v);
    let line;
    try {
      line = JSON.stringify(record);
    } catch {
      line = JSON.stringify({ time: record.time, level: lvl, message: record.message, logError: 'unserializable fields' });
    }
    stream.write(line + '\n');
  };
  return {
    debug: (m, x) => write('debug', m, x),
    info: (m, x) => write('info', m, x),
    warn: (m, x) => write('warn', m, x),
    error: (m, x) => write('error', m, x),
    child: (more) => createLogger({ level, stream, fields: { ...fields, ...more }, now }),
  };
}
