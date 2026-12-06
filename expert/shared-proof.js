'use strict';

const fs=require('node:fs');
const crypto=require('node:crypto');
const path=require('node:path');

function createRegistry(Database, filename){
  if(!filename || !path.isAbsolute(filename))
    throw new Error('absolute_registry_path_required');

  const db=new Database(filename,{
    fileMustExist:true,
    timeout:10000
  });

  db.pragma('busy_timeout=10000');
  db.pragma('synchronous=FULL');

  const reserve=db.prepare(`
    INSERT INTO shared_proofs
    (sha256,owner_token,service,user_id,route,state)
    VALUES (?,?,?,?,?,'reserved')
    ON CONFLICT(sha256) DO NOTHING
  `);

  const finish=db.prepare(`
    UPDATE shared_proofs
    SET state='committed',updated_at=CURRENT_TIMESTAMP
    WHERE sha256=? AND owner_token=?
      AND state='reserved'
  `);

  const release=db.prepare(`
    DELETE FROM shared_proofs
    WHERE sha256=? AND owner_token=?
      AND state='reserved'
  `);

  return {
    reserve(hash,service,userId,route){
      const token=crypto.randomUUID();

      const result=reserve.run(
        hash,token,service,String(userId),route
      );

      return result.changes===1?token:null;
    },

    commit(hash,token){
      if(finish.run(hash,token).changes!==1)
        throw new Error('registry_commit_failed');
    },

    release(hash,token){
      return release.run(hash,token).changes===1;
    },

    close(){db.close();}
  };
}

function createGuard(Database,businessDb,service,filename){
  const registry=createRegistry(Database,filename);

  return function protectPaymentProof(handler){
    return function(req,res,next){
      if(!req.file)
        return handler(req,res,next);

      const originalJson=res.json;
      const originalStatus=res.statusCode;

      let hash,token,response;
      let committed=false;

      function cleanup(){
        try{fs.unlinkSync(req.file.path);}
        catch(e){
          if(e.code!=='ENOENT')
            console.error('PROOF_CLEANUP_FAILED');
        }
      }

      try{
        hash=crypto.createHash('sha256')
          .update(fs.readFileSync(req.file.path))
          .digest('hex');

        token=registry.reserve(
          hash,service,req.user.id,
          req.originalUrl.split('?')[0]
        );

        if(!token){
          cleanup();
          return res.status(409).json({
            error:'duplicate_payment_proof'
          });
        }

        businessDb.transaction(()=>{
          res.json=function(body){
            if(response)
              throw new Error('multiple_responses');

            response={
              status:res.statusCode,
              body
            };

            return res;
          };

          const result=handler(req,res,next);

          if(result && typeof result.then==='function')
            throw new Error('async_handler_not_supported');

          if(!response ||
             response.status<200 ||
             response.status>=300)
            throw new Error('request_rejected');

        }).immediate();

        committed=true;
        req.uploadsPersisted=true;

        registry.commit(hash,token);

      }catch(e){
        res.json=originalJson;
        res.statusCode=originalStatus;

        if(!committed){
          req.uploadsPersisted=false;

          if(token){
            try{registry.release(hash,token);}
            catch{
              console.error('RESERVATION_REVIEW_REQUIRED');
            }
          }

          cleanup();

          if(response && response.status>=400)
            return res.status(response.status)
              .json(response.body);
        }

        console.error(
          committed
            ?'COMMITTED_PAYMENT_REVIEW_REQUIRED'
            :'PAYMENT_PROOF_FAILED'
        );

        return res.status(503).json({
          error:'payment_proof_processing_failed'
        });
      }

      res.json=originalJson;

      // Response delivery must never delete committed files.
      return res.status(response.status)
        .json(response.body);
    };
  };
}

module.exports={createRegistry,createGuard};
