
'use strict';

const crypto=require('crypto');
const db=require('../db/connection');

const WINDOW=900;
const LIMIT=10;
const BLOCK=900;

function key(email,ip){
  return crypto.createHash('sha256')
    .update(JSON.stringify([
      String(email||'').trim().toLowerCase(),
      String(ip||'')
    ])).digest('hex');
}

function reserve(email,ip){
  const bucket=key(email,ip);
  const now=Math.floor(Date.now()/1000);

  return db.transaction(()=>{
    const row=db.prepare(
      'SELECT * FROM orbit_login_attempts WHERE bucket=?'
    ).get(bucket);

    if(row && row.blocked_until>now) return false;

    if(!row || now-row.window_start>=WINDOW ||
       (row.blocked_until && row.blocked_until<=now)){
      db.prepare(`
        INSERT INTO orbit_login_attempts
        (bucket,attempts,window_start,blocked_until)
        VALUES (?,1,?,0)
        ON CONFLICT(bucket) DO UPDATE SET
        attempts=1,window_start=excluded.window_start,
        blocked_until=0
      `).run(bucket,now);
      return true;
    }

    if(row.attempts>=LIMIT){
      db.prepare(`
        UPDATE orbit_login_attempts
        SET blocked_until=? WHERE bucket=?
      `).run(now+BLOCK,bucket);
      return false;
    }

    db.prepare(`
      UPDATE orbit_login_attempts
      SET attempts=attempts+1 WHERE bucket=?
    `).run(bucket);

    return true;
  }).immediate();
}

function clear(email,ip){
  db.prepare(
    'DELETE FROM orbit_login_attempts WHERE bucket=?'
  ).run(key(email,ip));
}

module.exports={reserve,clear,key};
