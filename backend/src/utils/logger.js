// Minimal structured logger: one JSON line per event, never logs secrets.
const SECRET_KEYS = /pass|secret|token|authorization|cookie|api[_-]?key|signature/i;

const redact = (value, depth = 0) => {
  if (!value || typeof value !== 'object' || depth > 4) return value;
  if (value instanceof Error) return { name: value.name, message: value.message };
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1);
  }
  return out;
};

const write = (level, message, meta) => {
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...(meta ? redact(meta) : {}) });
  (level === 'error' ? console.error : console.log)(line);
};

module.exports = {
  info:  (msg, meta) => write('info', msg, meta),
  warn:  (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
