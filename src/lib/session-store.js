// express-session store backed by the Postgres `sessions` table.
const session = require('express-session');
const db = require('../db');

const DAY = 24 * 60 * 60 * 1000;

class PgSessionStore extends session.Store {
  expiry(sess) {
    const ms = sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + DAY;
    return new Date(ms);
  }

  get(sid, cb) {
    db.ensureReady()
      .then(() => db.get('SELECT sess FROM sessions WHERE sid = ? AND expire > now()', sid))
      .then((row) => cb(null, row ? row.sess : null), cb);
  }

  set(sid, sess, cb = () => {}) {
    db.ensureReady()
      .then(() => db.run(`INSERT INTO sessions (sid, sess, expire) VALUES (?, ?, ?)
        ON CONFLICT (sid) DO UPDATE SET sess = EXCLUDED.sess, expire = EXCLUDED.expire`,
        sid, JSON.stringify(sess), this.expiry(sess)))
      .then(() => {
        // Occasionally clear expired sessions.
        if (Math.random() < 0.02) db.run('DELETE FROM sessions WHERE expire < now()').catch(() => {});
        cb(null);
      }, cb);
  }

  touch(sid, sess, cb = () => {}) {
    db.run('UPDATE sessions SET expire = ? WHERE sid = ?', this.expiry(sess), sid).then(() => cb(null), cb);
  }

  destroy(sid, cb = () => {}) {
    db.run('DELETE FROM sessions WHERE sid = ?', sid).then(() => cb(null), cb);
  }
}

module.exports = PgSessionStore;
