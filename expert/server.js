require('dotenv').config();
const express=require('express'),helmet=require('helmet'),cookieParser=require('cookie-parser'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),multer=require('multer'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const {rateLimit}=require('express-rate-limit'); const {inspectMessage}=require('./moderation');
const {trackUploads,validateUploads,scanUploads,openSafeDownloadFile}=require('./security/fileSecurity');
const { canOpenStandaloneDispute, canPayStandalonePayout, isAllowedResolutionStatus } = require('./orderSafety');
const PORT=+(process.env.PORT||4025), BASE=(process.env.BASE_PATH||'/research-experts').replace(/\/$/,''), STORE=process.env.STORAGE_PATH||path.join(__dirname,'..','storage','private'), SECRET=String(process.env.JWT_SECRET||'').trim(), COMM=+(process.env.ORBIT_COMMISSION_PERCENT||35), FEE=+(process.env.ACCREDITATION_FEE_IQD||50000), HOURS=+(process.env.OBJECTION_HOURS||72);
if(!SECRET)throw new Error('JWT_SECRET is required; refusing to start with a fallback secret');
fs.mkdirSync(STORE,{recursive:true});
const {db}=require('./db/runtime');
const protectPaymentProof =
  require('./shared-proof').createGuard(
    require('better-sqlite3'),
    db,
    'experts',
    process.env.ORBIT_SHARED_PROOF_DB
  );

const app=express();app.set('trust proxy',1);app.use(helmet({
  contentSecurityPolicy:{
    reportOnly:false,
    directives:{
      defaultSrc:["'self'"],
      scriptSrc:["'self'"],
      styleSrc:["'self'"],
      imgSrc:["'self'","data:","blob:"],
      connectSrc:["'self'"],
      fontSrc:["'self'","data:"],
      objectSrc:["'none'"],
      baseUri:["'self'"],
      frameAncestors:["'none'"],
      formAction:["'self'"]
    }
  }
}));app.use(rateLimit({windowMs:60000,limit:180}));app.use(express.json({limit:'3mb'}));app.use(express.urlencoded({extended:true,limit:'3mb'}));app.use(cookieParser());app.use(BASE,express.static(path.join(__dirname,'..','public'),{index:false}));
function orbitProofExists(name){if(typeof name!=='string'||path.basename(name)!==name||['.','..'].includes(name))return false;try{const st=fs.lstatSync(path.join(STORE,name));return st.isFile()&&st.size>0;}catch{return false;}}
const disk=multer.diskStorage({destination:(_,__,cb)=>cb(null,STORE),filename:(_,f,cb)=>cb(null,`${Date.now()}-${crypto.randomBytes(16).toString('hex')}${path.extname(f.originalname).toLowerCase()}`)});
const upload=multer({storage:disk,limits:{fileSize:30*1024*1024,files:20},fileFilter:(_,f,cb)=>{const ok=['application/pdf','image/jpeg','image/png','image/webp','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/csv'].includes(f.mimetype);cb(ok?null:new Error('unsupported_file_type'),ok)}});
const token=u=>jwt.sign({id:u.id,role:u.role},SECRET,{expiresIn:'12h'});function auth(req,res,next){try{let t=req.cookies.ore_token||(req.headers.authorization||'').replace(/^Bearer\s+/,'');let q=jwt.verify(t,SECRET),u=db.prepare('SELECT id,role,name,email,status FROM users WHERE id=?').get(q.id);if(!u||u.status!=='active')return res.status(403).json({error:'account_unavailable'});req.user=u;next()}catch{return res.status(401).json({error:'unauthorized'})}}function roles(...a){return[auth,(req,res,n)=>a.includes(req.user.role)?n():res.status(403).json({error:'forbidden'})]}function audit(req,action,type,id,meta={}){db.prepare('INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,metadata,ip)VALUES(?,?,?,?,?,?)').run(req.user?.id||null,action,type,id||null,JSON.stringify(meta),req.ip)}
app.get(`${BASE}/health`,(_,r)=>r.json({ok:true}));
app.post(`${BASE}/api/register`,async(req,res)=>{let{name,email,password,role='student'}=req.body;if(!name||!email||!password||!['student','expert'].includes(role))return res.status(400).json({error:'invalid_input'});try{let x=db.prepare('INSERT INTO users(role,name,email,password_hash)VALUES(?,?,?,?)').run(role,String(name).trim(),String(email).trim().toLowerCase(),await bcrypt.hash(String(password),12));if(role==='expert')db.prepare('INSERT INTO expert_applications(user_id)VALUES(?)').run(x.lastInsertRowid);res.json({ok:true})}catch{res.status(409).json({error:'email_exists'})}});
app.post(`${BASE}/api/login`,async(req,res)=>{let u=db.prepare('SELECT * FROM users WHERE email=?').get(String(req.body.email||'').trim().toLowerCase());if(!u||!(await bcrypt.compare(String(req.body.password||''),u.password_hash)))return res.status(401).json({error:'invalid_credentials'});res.cookie('ore_token',token(u),{httpOnly:true,secure:true,sameSite:'lax',maxAge:43200000,path:BASE||'/'});res.json({ok:true,user:{id:u.id,role:u.role,name:u.name}})});
app.post(`${BASE}/api/logout`,(_,res)=>{res.clearCookie('ore_token',{path:BASE||'/'});res.json({ok:true})});app.get(`${BASE}/api/me`,auth,(req,res)=>res.json({user:req.user}));app.get(`${BASE}/api/services`,(_,res)=>res.json({services:db.prepare('SELECT * FROM services WHERE active=1 ORDER BY sort_order,id').all()}));
app.get(`${BASE}/api/public/experts`,(_,res)=>res.json({experts:db.prepare(`SELECT p.slug,p.rating,p.completed_orders,p.avg_response_minutes,u.id user_id,u.name,a.academic_title,a.general_specialty,a.precise_specialty,a.employer,a.professional_bio,a.years_experience FROM expert_profiles p JOIN users u ON u.id=p.user_id JOIN expert_applications a ON a.id=p.application_id WHERE p.active=1 AND u.status='active' ORDER BY p.rating DESC,p.completed_orders DESC`).all()}));
app.get(`${BASE}/api/expert/application`,...roles('expert'),(req,res)=>{let a=db.prepare('SELECT * FROM expert_applications WHERE user_id=?').get(req.user.id),c=db.prepare('SELECT category,count(*) count FROM files WHERE application_id=? GROUP BY category').all(a.id);res.json({application:a,fileCounts:Object.fromEntries(c.map(x=>[x.category,x.count])),payment:db.prepare('SELECT * FROM accreditation_payments WHERE application_id=?').get(a.id)||null})});
app.put(`${BASE}/api/expert/application`,...roles('expert'),(req,res)=>{let allowed=['full_name_ar','full_name_en','phone','whatsapp','country','governorate','professional_bio','languages','academic_title','highest_degree','graduation_year','university','college','department','general_specialty','precise_specialty','employer','current_position','years_experience','orcid','google_scholar','researchgate','scopus_author_id','wos_researcher_id','teaching_experience','supervision_experience','consulting_experience','committees'],d={};for(let k of allowed)if(k in req.body)d[k]=req.body[k];if(!Object.keys(d).length)return res.status(400).json({error:'no_fields'});db.prepare(`UPDATE expert_applications SET ${Object.keys(d).map(k=>`${k}=@${k}`).join(',')},updated_at=datetime('now') WHERE user_id=@uid`).run({...d,uid:req.user.id});audit(req,'update_application','expert_application',null,{fields:Object.keys(d)});res.json({ok:true})});
app.post(`${BASE}/api/expert/application/files`,...roles('expert'),trackUploads,upload.array('files',20),validateUploads,scanUploads,(req,res)=>{let a=db.prepare('SELECT id,status FROM expert_applications WHERE user_id=?').get(req.user.id);if(!a||!['draft','needs_info'].includes(a.status))return res.status(409).json({error:'application_locked'});let cat=String(req.body.category||'');if(!['photo','cv','degree','publication','portfolio','certificate','identity'].includes(cat))return res.status(400).json({error:'invalid_category'});let q=db.prepare('INSERT INTO files(owner_user_id,application_id,category,original_name,stored_name,mime,size,public_allowed)VALUES(?,?,?,?,?,?,?,?)'),ids=[];db.transaction(()=>{for(let f of req.files||[]){let x=q.run(req.user.id,a.id,cat,f.originalname,f.filename,f.mimetype,f.size,cat==='portfolio'&&req.body.public_allowed==='1'?1:0);ids.push(x.lastInsertRowid)}})();req.uploadsPersisted=true;res.json({ok:true,ids})});
app.post(`${BASE}/api/expert/application/submit`,...roles('expert'),(req,res)=>{let a=db.prepare('SELECT * FROM expert_applications WHERE user_id=?').get(req.user.id),c=Object.fromEntries(db.prepare('SELECT category,count(*) count FROM files WHERE application_id=? GROUP BY category').all(a.id).map(x=>[x.category,x.count])),m=['full_name_ar','full_name_en','country','professional_bio','academic_title','highest_degree','university','general_specialty','precise_specialty'].filter(k=>!String(a[k]||'').trim());if((c.photo||0)<1)m.push('photo');if((c.cv||0)<1)m.push('cv');if((c.degree||0)<1)m.push('degree');if((c.publication||0)<5)m.push('five_publications');if((c.portfolio||0)<3)m.push('three_portfolio_items');if(m.length)return res.status(400).json({error:'incomplete_application',missing:m});let score=Math.min(100,60+Math.min(20,(c.publication-5)*2)+Math.min(10,(c.portfolio-3)*2)+Math.min(10,+a.years_experience||0));db.prepare("UPDATE expert_applications SET status='under_review',internal_score=?,submitted_at=datetime('now') WHERE id=?").run(score,a.id);res.json({ok:true})});
app.post(`${BASE}/api/expert/accreditation-proof`,...roles('expert'),trackUploads,upload.single('proof'),validateUploads,scanUploads,protectPaymentProof((req,res)=>{let a=db.prepare("SELECT * FROM expert_applications WHERE user_id=? AND status='preliminary_approved'").get(req.user.id);if(!a)return res.status(409).json({error:'payment_not_available'});let f=req.file;if(!f)return res.status(400).json({error:'proof_required'});db.transaction(()=>{let fi=db.prepare('INSERT INTO files(owner_user_id,application_id,category,original_name,stored_name,mime,size)VALUES(?,?,?,?,?,?,?)').run(req.user.id,a.id,'payment_proof',f.originalname,f.filename,f.mimetype,f.size);db.prepare(`INSERT INTO accreditation_payments(application_id,amount_iqd,status,proof_file_id)VALUES(?,?,'verification_pending',?) ON CONFLICT(application_id) DO UPDATE SET status='verification_pending',proof_file_id=excluded.proof_file_id`).run(a.id,FEE,fi.lastInsertRowid);db.prepare("UPDATE expert_applications SET status='payment_verification' WHERE id=?").run(a.id)})();req.uploadsPersisted=true;res.json({ok:true})}));
app.post(`${BASE}/api/requests`,...roles('student'),trackUploads,upload.array('files',10),validateUploads,scanUploads,(req,res)=>{let{expert_id,service_id,title,description,deadline,expected_budget_iqd,confidentiality_notes}=req.body;if(
      !Number.isSafeInteger(Number(expert_id)) ||
      Number(expert_id)<=0 ||
      !Number.isSafeInteger(Number(service_id)) ||
      Number(service_id)<=0 ||
      typeof title!=='string' ||
      !title.trim() ||
      typeof description!=='string' ||
      !description.trim() ||
      (expected_budget_iqd!=null &&
       expected_budget_iqd!=='' &&
       (!Number.isSafeInteger(Number(expected_budget_iqd)) ||
        Number(expected_budget_iqd)<0 ||
        Number(expected_budget_iqd)>1000000000))
    )return res.status(400).json({error:'missing_fields'});let requestId;db.transaction(()=>{let x=db.prepare('INSERT INTO service_requests(student_id,expert_id,service_id,title,description,deadline,expected_budget_iqd,confidentiality_notes)VALUES(?,?,?,?,?,?,?,?)').run(req.user.id,+expert_id,+service_id,title,description,deadline||null,+expected_budget_iqd||null,confidentiality_notes||null);requestId=x.lastInsertRowid;let q=db.prepare('INSERT INTO files(owner_user_id,request_id,category,original_name,stored_name,mime,size)VALUES(?,?,?,?,?,?,?)');for(let f of req.files||[])q.run(req.user.id,requestId,'request_file',f.originalname,f.filename,f.mimetype,f.size)})();req.uploadsPersisted=true;res.json({ok:true,id:requestId})});
app.get(`${BASE}/api/requests/mine`,auth,(req,res)=>{let sql=req.user.role==='student'?'student_id=?':'expert_id=?';res.json({requests:db.prepare(`SELECT r.*,s.name_ar service_name,u.name other_name FROM service_requests r JOIN services s ON s.id=r.service_id JOIN users u ON u.id=CASE WHEN r.student_id=? THEN r.expert_id ELSE r.student_id END WHERE ${sql} ORDER BY r.id DESC`).all(req.user.id,req.user.id)})});
app.post(`${BASE}/api/requests/:id/offers`,...roles('expert'),(req,res)=>{let r=db.prepare("SELECT * FROM service_requests WHERE id=? AND expert_id=? AND status IN ('submitted','expert_review','offer_sent')").get(+req.params.id,req.user.id);if(!r)return res.status(404).json({error:'not_found'});let{scope,total_iqd,duration_days,free_revisions=1,deliverables}=req.body;if(
      typeof scope!=='string' || !scope.trim() ||
      typeof deliverables!=='string' || !deliverables.trim() ||
      !Number.isSafeInteger(Number(total_iqd)) ||
      Number(total_iqd)<=0 ||
      Number(total_iqd)>1000000000 ||
      !Number.isSafeInteger(Number(duration_days)) ||
      Number(duration_days)<=0 ||
      Number(duration_days)>3650 ||
      !Number.isSafeInteger(Number(free_revisions)) ||
      Number(free_revisions)<0 ||
      Number(free_revisions)>100
    )return res.status(400).json({error:'missing_fields'});let x=db.transaction(()=>{
      const fresh=db.prepare(
        "SELECT id FROM service_requests WHERE id=? AND expert_id=? AND status IN ('submitted','expert_review','offer_sent')"
      ).get(r.id,req.user.id);
      if(!fresh) throw new Error('request_state_changed');

      const result=db.prepare(
        'INSERT INTO offers(request_id,expert_id,scope,total_iqd,duration_days,free_revisions,deliverables)VALUES(?,?,?,?,?,?,?)'
      ).run(r.id,req.user.id,scope,+total_iqd,+duration_days,+free_revisions,deliverables);

      db.prepare(
        "UPDATE service_requests SET status='offer_sent' WHERE id=?"
      ).run(r.id);

      return result;
    }).immediate();res.json({ok:true,id:x.lastInsertRowid})});
app.post(`${BASE}/api/offers/:id/accept`,...roles('student'),(req,res)=>{let o=db.prepare(`SELECT o.*,r.student_id,r.expert_id FROM offers o JOIN service_requests r ON r.id=o.request_id WHERE o.id=? AND r.student_id=? AND o.status='sent' AND r.status='offer_sent'`).get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});if(
      !Number.isSafeInteger(o.total_iqd) ||
      o.total_iqd<=0 ||
      o.total_iqd>1000000000 ||
      !Number.isFinite(COMM) ||
      COMM<0 || COMM>100
    ) return res.status(400).json({error:'invalid_amount'});

    let orbit=Math.round(o.total_iqd*COMM/100),
        expert=o.total_iqd-orbit;let id=db.transaction(()=>{const accepted=db.prepare(
      "UPDATE offers SET status='accepted' WHERE id=? AND status='sent'"
    ).run(o.id);

    if(accepted.changes!==1)
      throw new Error('offer_state_changed');

    db.prepare(
      "UPDATE offers SET status='rejected' WHERE request_id=? AND id<>? AND status='sent'"
    ).run(o.request_id,o.id);db.prepare("UPDATE service_requests SET status='accepted' WHERE id=?").run(o.request_id);return db.prepare('INSERT INTO orders(request_id,offer_id,student_id,expert_id,gross_iqd,commission_percent,orbit_iqd,expert_iqd)VALUES(?,?,?,?,?,?,?,?)').run(o.request_id,o.id,o.student_id,o.expert_id,o.total_iqd,COMM,orbit,expert).lastInsertRowid})();res.json({ok:true,order_id:id})});
app.post(`${BASE}/api/orders/:id/payment-proof`,...roles('student'),trackUploads,upload.single('proof'),validateUploads,scanUploads,protectPaymentProof((req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND student_id=? AND status='awaiting_payment'").get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});let f=req.file;if(!f)return res.status(400).json({error:'proof_required'});db.transaction(()=>{let fi=db.prepare('INSERT INTO files(owner_user_id,order_id,category,original_name,stored_name,mime,size)VALUES(?,?,?,?,?,?,?)').run(req.user.id,o.id,'order_payment_proof',f.originalname,f.filename,f.mimetype,f.size);db.prepare("UPDATE orders SET status='payment_verification',payment_proof_file_id=? WHERE id=?").run(fi.lastInsertRowid,o.id)})();req.uploadsPersisted=true;res.json({ok:true})}));
app.get(`${BASE}/api/orders/mine`,auth,(req,res)=>{let col=req.user.role==='student'?'student_id':'expert_id';res.json({orders:db.prepare(`SELECT o.*,r.title,s.name_ar service_name,u.name other_name FROM orders o JOIN service_requests r ON r.id=o.request_id JOIN services s ON s.id=r.service_id JOIN users u ON u.id=CASE WHEN o.student_id=? THEN o.expert_id ELSE o.student_id END WHERE o.${col}=? ORDER BY o.id DESC`).all(req.user.id,req.user.id)})});
app.post(`${BASE}/api/orders/:id/messages`,auth,(req,res)=>{let o=db.prepare('SELECT * FROM orders WHERE id=?').get(+req.params.id);if(!o||![o.student_id,o.expert_id].includes(req.user.id))return res.status(403).json({error:'forbidden'});let recent=db.prepare('SELECT message FROM order_messages WHERE order_id=? ORDER BY id DESC LIMIT 8').all(o.id).reverse().map(x=>x.message),check=inspectMessage(String(req.body.message||''),recent);if(check.blocked){db.prepare('INSERT INTO order_messages(order_id,sender_id,sender_role,message,blocked,block_reasons)VALUES(?,?,?,?,1,?)').run(o.id,req.user.id,req.user.role,String(req.body.message||''),JSON.stringify(check.reasons));db.prepare('INSERT INTO violations(user_id,order_id,message_snapshot,reasons)VALUES(?,?,?,?)').run(req.user.id,o.id,String(req.body.message||''),JSON.stringify(check.reasons));if(req.user.role==='expert'){db.prepare("UPDATE users SET status='suspended' WHERE id=?").run(req.user.id);db.prepare("UPDATE expert_profiles SET active=0,suspended_at=datetime('now'),suspension_reason='contact_sharing_review' WHERE user_id=?").run(req.user.id)}return res.status(423).json({error:'temporarily_suspended_for_review',message:'تم تعليق حسابك مؤقتًا لغرض التدقيق.'})}let x=db.prepare('INSERT INTO order_messages(order_id,sender_id,sender_role,message)VALUES(?,?,?,?)').run(o.id,req.user.id,req.user.role,String(req.body.message||'').trim());res.json({ok:true,id:x.lastInsertRowid})});
app.get(`${BASE}/api/orders/:id/messages`,auth,(req,res)=>{let o=db.prepare('SELECT * FROM orders WHERE id=?').get(+req.params.id);if(!o||![o.student_id,o.expert_id].includes(req.user.id))return res.status(403).json({error:'forbidden'});res.json({messages:db.prepare('SELECT id,sender_id,sender_role,message,created_at FROM order_messages WHERE order_id=? AND blocked=0 ORDER BY id').all(o.id)})});
app.post(`${BASE}/api/orders/:id/deliver`,...roles('expert'),trackUploads,upload.array('files',10),validateUploads,scanUploads,(req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND expert_id=? AND status IN('paid_escrow','in_progress','revision_requested')").get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});db.transaction(()=>{let v=(db.prepare('SELECT COALESCE(MAX(version_no),0)+1 v FROM deliveries WHERE order_id=?').get(o.id).v),d=db.prepare('INSERT INTO deliveries(order_id,expert_id,notes,version_no)VALUES(?,?,?,?)').run(o.id,req.user.id,String(req.body.notes||''),v);let q=db.prepare('INSERT INTO files(owner_user_id,order_id,category,original_name,stored_name,mime,size)VALUES(?,?,?,?,?,?,?)');for(let f of req.files||[])q.run(req.user.id,o.id,`delivery_${d.lastInsertRowid}`,f.originalname,f.filename,f.mimetype,f.size);db.prepare("UPDATE orders SET status='delivered',submitted_at=datetime('now') WHERE id=?").run(o.id)})();req.uploadsPersisted=true;res.json({ok:true})});
app.post(`${BASE}/api/orders/:id/approve`,...roles('student'),(req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND student_id=? AND status='delivered'").get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});let deadline=new Date(Date.now()+HOURS*3600000).toISOString();db.transaction(()=>{db.prepare("UPDATE orders SET status='completed',approved_at=datetime('now'),objection_deadline=? WHERE id=?").run(deadline,o.id);db.prepare("INSERT OR IGNORE INTO payouts(order_id,expert_id,amount_iqd,status)VALUES(?,?,?,'pending')").run(o.id,o.expert_id,o.expert_iqd);db.prepare("UPDATE expert_profiles SET completed_orders=completed_orders+1 WHERE user_id=?").run(o.expert_id)})();res.json({ok:true})});
app.post(`${BASE}/api/orders/:id/revision`,...roles('student'),(req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND student_id=? AND status='delivered'").get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});db.prepare("UPDATE orders SET status='revision_requested' WHERE id=?").run(o.id);res.json({ok:true})});
function disputePreflight(req,res,next) {
  const orderId = Number(req.params.id);

  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    return res.status(400).json({error:'invalid_order_id'});
  }

  const order = db.prepare(
    'SELECT * FROM orders WHERE id=?'
  ).get(orderId);

  if (!order || ![order.student_id,order.expert_id].includes(req.user.id)) {
    return res.status(403).json({error:'forbidden'});
  }

  const prior = db.prepare(
    'SELECT id FROM disputes WHERE order_id=?'
  ).get(orderId);

  if (prior) {
    return res.status(409).json({error:'dispute_exists'});
  }

  if (!canOpenStandaloneDispute({
    status:order.status,
    objectionDeadline:order.objection_deadline,
    existingDispute:false
  })) {
    return res.status(409).json({error:'invalid_state'});
  }

  req.disputePreflightOrderId = orderId;
  next();
}

app.post(`${BASE}/api/orders/:id/dispute`,auth,disputePreflight,trackUploads,upload.array('files',20),validateUploads,scanUploads,(req,res)=>{
  const orderId=Number(req.params.id);
  if(!Number.isSafeInteger(orderId)||orderId<=0) {
    return res.status(400).json({error:'invalid_order_id'});
  }
  const o=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if(!o||![o.student_id,o.expert_id].includes(req.user.id)) {
    return res.status(403).json({error:'forbidden'});
  }
  const reason=String((req.body||{}).reason||'').trim();
  if(!reason||reason.length>8000) return res.status(400).json({error:'reason_required'});

  const result=db.transaction(()=>{
    const fresh=db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
    if(!fresh||![fresh.student_id,fresh.expert_id].includes(req.user.id)) {
      return {error:'forbidden'};
    }
    const prior=db.prepare('SELECT id FROM disputes WHERE order_id=?').get(orderId);
    if(prior) return {error:'dispute_exists'};
    if(!canOpenStandaloneDispute({
      status:fresh.status,
      objectionDeadline:fresh.objection_deadline,
      existingDispute:false
    })) return {error:'invalid_state'};

    const changed=db.prepare(
      "UPDATE orders SET status='dispute' WHERE id=? AND status=?"
    ).run(orderId,fresh.status);
    if(changed.changes!==1) return {error:'invalid_state'};

    const d=db.prepare(
      'INSERT INTO disputes(order_id,opened_by,reason) VALUES(?,?,?)'
    ).run(orderId,req.user.id,reason);

    db.prepare(
      "UPDATE payouts SET status='frozen' WHERE order_id=? AND status='pending'"
    ).run(orderId);

    const disputeId=Number(d.lastInsertRowid);
    const insertFile=db.prepare(
      'INSERT INTO files(owner_user_id,order_id,dispute_id,category,original_name,stored_name,mime,size) VALUES(?,?,?,?,?,?,?,?)'
    );

    for(const f of req.files||[]) {
      insertFile.run(
        req.user.id,orderId,disputeId,'dispute_attachment',
        f.originalname,f.filename,f.mimetype,f.size
      );
    }

    return {id:disputeId};
  })();

  if(result.error) {
    return res.status(result.error==='forbidden'?403:409).json({error:result.error});
  }
  req.uploadsPersisted=true;
  res.json({ok:true,id:result.id});
});
app.post(`${BASE}/api/orders/:id/review`,...roles('student'),(req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND student_id=? AND status='completed'").get(+req.params.id,req.user.id);if(!o)return res.status(404).json({error:'not_found'});let q=['quality','timeliness','communication','match_score'].map(k=>Math.max(1,Math.min(5,+req.body[k]||5))),x=db.prepare('INSERT INTO reviews(order_id,student_id,expert_id,quality,timeliness,communication,match_score,comment)VALUES(?,?,?,?,?,?,?,?)').run(o.id,req.user.id,o.expert_id,...q,String(req.body.comment||''));let avg=db.prepare('SELECT AVG((quality+timeliness+communication+match_score)/4.0) a FROM reviews WHERE expert_id=?').get(o.expert_id).a;db.prepare('UPDATE expert_profiles SET rating=? WHERE user_id=?').run(avg,o.expert_id);res.json({ok:true,id:x.lastInsertRowid})});
app.get(`${BASE}/api/admin/applications`,...roles('admin','support'),(req,res)=>res.json({applications:db.prepare(`SELECT a.*,u.name,u.email,(SELECT count(*) FROM files f WHERE f.application_id=a.id AND f.category='publication') publications,(SELECT count(*) FROM files f WHERE f.application_id=a.id AND f.category='portfolio') portfolio FROM expert_applications a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC`).all()}));
app.post(`${BASE}/api/admin/applications/:id/decision`,...roles('admin','support'),(req,res)=>{let id=+req.params.id,d=String(req.body.decision||''),n=String(req.body.notes||'');if(!['needs_info','preliminary_approved','rejected'].includes(d))return res.status(400).json({error:'invalid_decision'});db.prepare(`UPDATE expert_applications SET status=?,reviewer_notes=?,preliminary_approved_at=CASE WHEN ?='preliminary_approved' THEN datetime('now') ELSE preliminary_approved_at END WHERE id=?`).run(d,n,d,id);if(d==='preliminary_approved')db.prepare(`INSERT INTO accreditation_payments(application_id,amount_iqd,status)VALUES(?,?,'awaiting_payment') ON CONFLICT(application_id) DO UPDATE SET status='awaiting_payment'`).run(id,FEE);res.json({ok:true})});
app.post(`${BASE}/api/admin/applications/:id/verify-payment`,...roles('admin'),(req,res)=>{let a=db.prepare("SELECT * FROM expert_applications WHERE id=? AND status='payment_verification'").get(+req.params.id);if(!a)return res.status(409).json({error:'not_ready'});if(Number(req.user.id)===Number(a.user_id))return res.status(403).json({error:'self_approval_forbidden'});let proof=db.prepare("SELECT f.stored_name FROM accreditation_payments p JOIN files f ON f.id=p.proof_file_id WHERE p.application_id=? AND p.status='verification_pending' AND f.application_id=? AND f.owner_user_id=? AND f.category='payment_proof'").get(a.id,a.id,a.user_id);if(!proof||!orbitProofExists(proof.stored_name))return res.status(409).json({error:'proof_required'});let slug=`expert-${a.user_id}-${crypto.randomBytes(3).toString('hex')}`;db.transaction(()=>{db.prepare("UPDATE accreditation_payments SET status='verified',verified_by=?,verified_at=datetime('now') WHERE application_id=?").run(req.user.id,a.id);db.prepare("UPDATE expert_applications SET status='active',activated_at=datetime('now') WHERE id=?").run(a.id);db.prepare(`INSERT INTO expert_profiles(user_id,application_id,slug,active)VALUES(?,?,?,1) ON CONFLICT(user_id) DO UPDATE SET active=1,suspended_at=NULL,suspension_reason=NULL`).run(a.user_id,a.id,slug)})();res.json({ok:true})});
app.get(`${BASE}/api/admin/orders`,...roles('admin','support'),(req,res)=>res.json({orders:db.prepare(`SELECT o.*,r.title,s.name_ar service_name,stu.name student_name,exp.name expert_name FROM orders o JOIN service_requests r ON r.id=o.request_id JOIN services s ON s.id=r.service_id JOIN users stu ON stu.id=o.student_id JOIN users exp ON exp.id=o.expert_id ORDER BY o.id DESC`).all()}));
app.post(`${BASE}/api/admin/orders/:id/verify-payment`,...roles('admin'),(req,res)=>{let o=db.prepare("SELECT * FROM orders WHERE id=? AND status='payment_verification'").get(+req.params.id);if(!o)return res.status(409).json({error:'not_ready'});if(Number(req.user.id)===Number(o.student_id))return res.status(403).json({error:'self_approval_forbidden'});let proof=db.prepare("SELECT stored_name FROM files WHERE id=? AND order_id=? AND owner_user_id=? AND category='order_payment_proof'").get(o.payment_proof_file_id,o.id,o.student_id);if(!proof||!orbitProofExists(proof.stored_name))return res.status(409).json({error:'proof_required'});db.prepare("UPDATE orders SET status='paid_escrow',payment_verified_by=?,payment_verified_at=datetime('now') WHERE id=?").run(req.user.id,o.id);res.json({ok:true})});
app.get(`${BASE}/api/admin/violations`,...roles('admin','support'),(req,res)=>res.json({violations:db.prepare('SELECT v.*,u.name,u.email FROM violations v JOIN users u ON u.id=v.user_id ORDER BY v.id DESC').all()}));
app.post(`${BASE}/api/admin/violations/:id/review`,...roles('admin','support'),(req,res)=>{let v=db.prepare('SELECT * FROM violations WHERE id=?').get(+req.params.id);if(!v)return res.status(404).json({error:'not_found'});let a=String(req.body.action||'keep_suspended');if(a==='restore'){db.prepare("UPDATE users SET status='active' WHERE id=?").run(v.user_id);db.prepare("UPDATE expert_profiles SET active=1,suspended_at=NULL,suspension_reason=NULL WHERE user_id=?").run(v.user_id)}db.prepare("UPDATE violations SET status=?,reviewed_by=?,review_notes=?,reviewed_at=datetime('now') WHERE id=?").run(a==='restore'?'resolved_restored':'resolved_suspended',req.user.id,String(req.body.notes||''),v.id);res.json({ok:true})});
app.get(`${BASE}/api/admin/payouts`,...roles('admin'),(req,res)=>res.json({payouts:db.prepare('SELECT p.*,u.name expert_name FROM payouts p JOIN users u ON u.id=p.expert_id ORDER BY p.id DESC').all()}));
app.post(`${BASE}/api/admin/payouts/:id/pay`,...roles('admin'),(req,res)=>{
  const payoutId=Number(req.params.id);
  if(!Number.isSafeInteger(payoutId)||payoutId<=0) {
    return res.status(400).json({error:'invalid_payout_id'});
  }
  const outcome=db.transaction(()=>{
    const p=db.prepare(`
      SELECT p.*,o.status AS order_status,o.objection_deadline,
        EXISTS(
          SELECT 1 FROM disputes d
          WHERE d.order_id=o.id AND d.status IN('open','under_review')
        ) AS has_open_dispute
      FROM payouts p JOIN orders o ON o.id=p.order_id
      WHERE p.id=? AND p.status='pending'
    `).get(payoutId);
    if(!p) return {error:'not_ready'};
    if(!canPayStandalonePayout(p)) {
      if(p.has_open_dispute) return {error:'dispute_open'};
      if(p.order_status!=='completed') return {error:'order_not_payable'};
      return {error:'objection_window_open'};
    }

    const changed=db.prepare(`
      UPDATE payouts
      SET status='paid',reference=?,processed_by=?,processed_at=datetime('now')
      WHERE id=? AND status='pending'
    `).run(String((req.body||{}).reference||'').trim().slice(0,200),req.user.id,p.id);
    if(changed.changes!==1) return {error:'not_ready'};
    return {ok:true};
  })();

  if(outcome.error) return res.status(409).json({error:outcome.error});
  res.json({ok:true});
});
app.post(`${BASE}/api/admin/disputes/:id/resolve`,...roles('admin','support'),(req,res)=>{
  const body=req.body||{};
  const disputeId=Number(req.params.id);
  const resolution=String(body.resolution||'').trim().slice(0,4000);
  const orderStatus=String(body.order_status||'completed').trim();

  if(!Number.isSafeInteger(disputeId)||disputeId<=0) {
    return res.status(400).json({error:'invalid_dispute_id'});
  }
  if(!resolution) return res.status(400).json({error:'resolution_required'});
  if(!isAllowedResolutionStatus(orderStatus)) {
    return res.status(400).json({error:'invalid_order_status'});
  }

  const outcome=db.transaction(()=>{
    const d=db.prepare(`
      SELECT d.*,o.status AS order_status
      FROM disputes d JOIN orders o ON o.id=d.order_id
      WHERE d.id=? AND d.status='open'
    `).get(disputeId);
    if(!d) return {error:'not_found'};
    if(d.order_status!=='dispute') return {error:'invalid_order_state'};

    const paid=db.prepare(
      "SELECT 1 FROM payouts WHERE order_id=? AND status='paid' LIMIT 1"
    ).get(d.order_id);
    if(paid) return {error:'payout_already_paid'};

    const changed=db.prepare(`
      UPDATE disputes
      SET status='resolved',resolution=?,resolved_by=?,resolved_at=datetime('now')
      WHERE id=? AND status='open'
    `).run(resolution,req.user.id,d.id);
    if(changed.changes!==1) return {error:'not_found'};

    const orderUpdate=db.prepare(`
      UPDATE orders SET status=? WHERE id=? AND status='dispute'
    `).run(orderStatus,d.order_id);
    if(orderUpdate.changes!==1)
      throw new Error('order_state_changed');

    if(orderStatus==='refunded'){
      db.prepare(
        "UPDATE payouts SET status='cancelled' WHERE order_id=? AND status IN('pending','frozen')"
      ).run(d.order_id);
    }else{
      const order=db.prepare(
        'SELECT * FROM orders WHERE id=?'
      ).get(d.order_id);

      if(!Number.isSafeInteger(order.expert_iqd) ||
         order.expert_iqd<=0 ||
         order.expert_iqd>1000000000)
        throw new Error('invalid_expert_amount');

      const deadline=new Date(
        Date.now()+HOURS*3600000
      ).toISOString();

      db.prepare(
        "UPDATE orders SET objection_deadline=? WHERE id=?"
      ).run(deadline,d.order_id);

      db.prepare(
        "INSERT OR IGNORE INTO payouts(order_id,expert_id,amount_iqd,status) VALUES(?,?,?,'pending')"
      ).run(order.id,order.expert_id,order.expert_iqd);

      db.prepare(`
        UPDATE payouts
        SET status='pending', amount_iqd=?
        WHERE order_id=?
          AND expert_id=?
          AND status='frozen'
          AND NOT EXISTS (
            SELECT 1 FROM disputes
            WHERE order_id=?
              AND status IN('open','under_review')
          )
      `).run(
        order.expert_iqd,
        order.id,
        order.expert_id,
        order.id
      );

    }

    return {ok:true};
  })();

  if(outcome.error) {
    const status=outcome.error==='not_found'?404:
      outcome.error==='invalid_order_state'||outcome.error==='payout_already_paid'?409:400;
    return res.status(status).json({error:outcome.error});
  }
  res.json({ok:true});
});
app.post(`${BASE}/api/admin/services`,...roles('admin'),(req,res)=>{let{slug,name_ar,name_en,description_ar}=req.body;if(!slug||!name_ar||!name_en)return res.status(400).json({error:'missing_fields'});let x=db.prepare('INSERT INTO services(slug,name_ar,name_en,description_ar,sort_order)VALUES(?,?,?,?,?)').run(slug,name_ar,name_en,description_ar||'',+req.body.sort_order||0);res.json({ok:true,id:x.lastInsertRowid})});
app.get(`${BASE}/api/files/:id`,auth,async(req,res)=>{
  let f=db.prepare('SELECT * FROM files WHERE id=?').get(+req.params.id);
  if(!f)return res.status(404).end();

  if(!['admin','support'].includes(req.user.role)&&f.owner_user_id!==req.user.id){
    let allowed=false;
    if(f.order_id){
      let o=db.prepare('SELECT * FROM orders WHERE id=?').get(f.order_id);
      allowed=o&&[o.student_id,o.expert_id].includes(req.user.id);
    }
    if(!allowed)return res.status(403).end();
  }

  let opened;
  try {
    opened=await openSafeDownloadFile(STORE,f.stored_name);
  } catch {
    return res.status(404).end();
  }

  res.setHeader('Content-Type',f.mime);
  res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(f.original_name)}`);
  res.setHeader('Content-Length',String(opened.info.size));

  const stream=opened.handle.createReadStream({autoClose:true});
  stream.once('error',err=>{
    if(!res.headersSent)res.status(404).end();
    else res.destroy(err);
  });
  res.once('close',()=>{
    if(!stream.destroyed)stream.destroy();
  });
  stream.pipe(res);
});
for(const [route,file] of [['', 'index.html'],['/apply','apply.html'],['/dashboard','dashboard.html'],['/admin','admin.html']])app.get(BASE+route,(_,res)=>res.sendFile(path.join(__dirname,'..','public',file)));
app.use((e,req,res,next)=>{
  if(res.headersSent) return next(e);

  if(e && e.message === 'unsupported_file_type') {
    return res.status(415).json({error:'unsupported_file_type'});
  }

  if(e instanceof multer.MulterError) {
    const tooLarge = ['LIMIT_FILE_SIZE','LIMIT_FILE_COUNT','LIMIT_UNEXPECTED_FILE'].includes(e.code);
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge ? 'upload_limit_exceeded' : 'upload_rejected'
    });
  }

  console.error(e);
  return res.status(500).json({error:'server_error'});
});app.listen(PORT,'127.0.0.1',()=>console.log(`ORE ${PORT}${BASE}`));
