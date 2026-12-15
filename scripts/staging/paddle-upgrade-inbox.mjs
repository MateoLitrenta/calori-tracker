import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, sep } from 'node:path';

// A single durable queue per operator-approved scope, outside Vite and the repository.
export function openUpgradeInbox(permit, directory = join(homedir(), '.calori-paddle-inbox')) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stat = lstatSync(directory);
  const path = realpathSync(directory);
  if (!stat.isDirectory() || path === resolve('.') || path.startsWith(resolve('.') + sep) ||
      (process.platform !== 'win32' && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    throw Error('Use a private inbox directory outside the project');
  }
  const { intent, subscription, webhookSecret } = permit;
  if (!/^[0-9a-f-]{36}$/.test(intent)) throw Error('Invalid intent');
  const db = new DatabaseSync(join(path, intent + '.sqlite'));
  db.exec(`PRAGMA busy_timeout=500; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA fullfsync=ON;
    CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, payload TEXT NOT NULL, mac TEXT NOT NULL,
      done INTEGER DEFAULT 0, attempts INTEGER DEFAULT 0, due INTEGER DEFAULT 0);`);
  const sign = payload => createHmac('sha256', webhookSecret)
    .update(JSON.stringify(['calori-inbox-v1', intent, subscription, payload])).digest('hex');
  const lookup = db.prepare('SELECT mac FROM inbox WHERE id=?');
  const insert = db.prepare('INSERT INTO inbox(id,payload,mac) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING');
  const next = db.prepare('SELECT * FROM inbox WHERE done=0 AND due<=? ORDER BY due,rowid LIMIT 1');
  const finish = db.prepare('UPDATE inbox SET done=1 WHERE id=?');
  const defer = db.prepare('UPDATE inbox SET attempts=attempts+1,due=? WHERE id=? AND done=0');
  let busy = false, timer;
  function persist(event) {
    const payload = JSON.stringify(event);
    const mac = sign(payload);
    insert.run(event.id, payload, mac);
    if (lookup.get(event.id)?.mac !== mac) throw Error('Conflicting delivery');
  }
  async function drain(processEvent) {
    if (busy) return;
    busy = true;
    try {
      const row = next.get(Date.now());
      if (!row) return;
      let applied = false;
      try {
        const event = JSON.parse(row.payload);
        if (event.id === row.id && row.mac === sign(row.payload)) applied = await processEvent(event);
      } catch { /* A lost response must be safe to replay through the durable SQL inbox. */ }
      if (applied === true) finish.run(row.id);
      else {
        defer.run(Date.now() + Math.min(60000, 1000 * 2 ** row.attempts), row.id);
        if (row.attempts === 0) console.warn('Paddle Sandbox · evento pendiente de conciliación');
      }
    } finally { busy = false; }
  }
  function start(processEvent) {
    if (timer) throw Error('Worker already running');
    timer = setInterval(() => void drain(processEvent).catch(() => console.error('Paddle Sandbox · revisar bandeja local')), 250);
    timer.unref();
  }
  return { persist, drain, start, close() { clearInterval(timer); db.close(); } };
}
