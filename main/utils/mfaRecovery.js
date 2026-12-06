
'use strict';

const crypto=require('crypto');
const db=require('../db/connection');

function digest(code){
  return crypto.createHash('sha256')
    .update(String(code||'').trim().toUpperCase())
    .digest('hex');
}

function generate(userId){
  return db.transaction(()=>{
    db.prepare(
      'DELETE FROM orbit_mfa_recovery_codes WHERE user_id=?'
    ).run(userId);

    const codes=Array.from({length:10},()=>
      crypto.randomBytes(16).toString('hex').toUpperCase()
    );

    const insert=db.prepare(`
      INSERT INTO orbit_mfa_recovery_codes
      (user_id,code_hash) VALUES (?,?)
    `);

    for(const code of codes){
      insert.run(userId,digest(code));
    }

    return codes;
  }).immediate();
}

function consume(userId,code){
  if(!/^[A-F0-9]{32}$/i.test(String(code||'').trim())){
    return false;
  }

  return db.prepare(`
    UPDATE orbit_mfa_recovery_codes
    SET used_at=datetime('now')
    WHERE user_id=? AND code_hash=? AND used_at IS NULL
  `).run(userId,digest(code)).changes===1;
}

function clear(userId){
  db.prepare(
    'DELETE FROM orbit_mfa_recovery_codes WHERE user_id=?'
  ).run(userId);
}

module.exports={generate,consume,clear,digest};
