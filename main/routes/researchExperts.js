const { protectPaymentProof } = require('../middleware/paymentProofRegistry');
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { canOpenDispute, canPayPayout, parseIqd, validateSettlement } = require('../utils/researchOrderSafety');

// ORBIT_FILE_SIGNATURE_VALIDATION_V1

const { execFileSync } = require('child_process');

function orbitDetectedMime(filePath){
  try{
    return String(
      execFileSync(
        '/usr/bin/file',
        ['--brief','--mime-type',filePath],
        { encoding:'utf8', timeout:3000 }
      )
    ).trim().toLowerCase();
  }catch(_){
    return '';
  }
}

function orbitFileSignatureAllowed(file){
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = orbitDetectedMime(file.path);

  const rules = {
    '.pdf':  ['application/pdf'],
    '.jpg':  ['image/jpeg'],
    '.jpeg': ['image/jpeg'],
    '.png':  ['image/png'],
    '.webp': ['image/webp'],

    '.csv': [
      'text/plain',
      'text/csv',
      'application/csv'
    ],

    '.txt': [
      'text/plain'
    ],

    '.doc': [
      'application/msword',
      'application/x-ole-storage',
      'application/octet-stream'
    ],

    '.xls': [
      'application/vnd.ms-excel',
      'application/x-ole-storage',
      'application/octet-stream'
    ],

    '.ppt': [
      'application/vnd.ms-powerpoint',
      'application/x-ole-storage',
      'application/octet-stream'
    ],

    '.docx': [
      'application/zip'
    ],

    '.xlsx': [
      'application/zip'
    ],

    '.pptx': [
      'application/zip'
    ],

    '.zip': [
      'application/zip'
    ]
  };

  const allowed = rules[ext];

  if(!allowed){
    return {
      ok:false,
      reason:'extension_not_allowed',
      mime
    };
  }

  if(!allowed.includes(mime)){
    return {
      ok:false,
      reason:'signature_mismatch',
      mime
    };
  }

  return {
    ok:true,
    mime
  };
}

function orbitValidateUploadedFiles(files){
  const list = [];

  if(Array.isArray(files)){
    list.push(...files);
  }else if(files && typeof files === 'object'){
    for(const value of Object.values(files)){
      if(Array.isArray(value)){
        list.push(...value);
      }
    }
  }

  for(const file of list){
    const result = orbitFileSignatureAllowed(file);

    if(!result.ok){
      for(const cleanup of list){
        try{
          if(cleanup && cleanup.path && fs.existsSync(cleanup.path)){
            fs.unlinkSync(cleanup.path);
          }
        }catch(_){}
      }

      const err = new Error('uploaded_file_signature_invalid');
      err.code = 'ORBIT_FILE_SIGNATURE_INVALID';
      err.detectedMime = result.mime;
      throw err;
    }
  }

  return true;
}

const { uploadProof, proofSignatureGuard } = require('../middleware/upload');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');
// ORBIT_CLAMAV_ROUTE_GUARD_V1
const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const { isActivePaymentMethod, normalizePaymentMethodCode } = require('../utils/paymentMethods');

const router = express.Router();
const PRIVATE_DIR = path.join(__dirname, '..', '..', 'storage', 'research-experts-private');
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRIVATE_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomBytes(18).toString('hex')}${ext}`);
  }
});
const allowedExt = new Set(['.pdf','.png','.jpg','.jpeg','.webp','.docx','.xlsx','.csv','.zip']);
const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(allowedExt.has(ext) ? null : new Error('unsupported_file_type'), allowedExt.has(ext));
  }
});

function orbitHasPaymentProof(value){
  const match=/^\/uploads\/proofs\/([a-zA-Z0-9_.-]+)$/.exec(String(value||''));
  if(!match || ['.','..'].includes(match[1])) return false;
  try {const st=fs.lstatSync(path.join(__dirname,'..','..','uploads','proofs',match[1]));return st.isFile() && st.size>0;} catch {return false;}
}
const COMMISSION = 35;
const ACTIVATION_FEE = 50000;
const SUSPENSION_MESSAGE = 'تم تعليق حسابك مؤقتًا لغرض التدقيق.';

function text(v, max=5000){ return String(v ?? '').trim().slice(0,max); }
function int(v, min=0, max=1_000_000_000){ const n=Number(v); return Number.isFinite(n)?Math.max(min,Math.min(max,Math.round(n))):min; }
function json(v, fallback=[]){ try{return typeof v==='string'?JSON.parse(v):v;}catch{return fallback;} }
function rel(file){ return file ? file.filename : null; }
function audit(req, action, type, id, meta={}){
  db.prepare(`INSERT INTO research_audit_logs(actor_user_id,action,entity_type,entity_id,metadata_json,ip_address)
              VALUES(?,?,?,?,?,?)`).run(req.user?.id||null,action,type,id||null,JSON.stringify(meta),req.ip);
}
function isAdmin(req){ return req.user?.role === 'admin'; }
function expertProfile(userId){
  return db.prepare(`SELECT p.*,a.status application_status FROM research_expert_profiles p
    JOIN research_expert_applications a ON a.id=p.application_id WHERE p.user_id=?`).get(userId);
}
function ensureExpertActive(req,res,next){
  const p=expertProfile(req.user.id);
  if(!p || !p.active) return res.status(403).json({error:'expert_not_active',message:'حساب الخبير غير مفعّل.'});
  const s=db.prepare(`SELECT id FROM research_expert_suspensions WHERE expert_user_id=? AND active=1 ORDER BY id DESC LIMIT 1`).get(req.user.id);
  if(s) return res.status(423).json({error:'expert_suspended',message:SUSPENSION_MESSAGE});
  req.expertProfile=p; next();
}
function orderAccess(order,user){
  return user.role==='admin' || order.student_id===user.id || order.expert_user_id===user.id;
}
function normalizeDigits(s=''){
  const ar='٠١٢٣٤٥٦٧٨٩';
  return String(s).replace(/[٠-٩]/g,d=>String(ar.indexOf(d)));
}
function inspectMessage(message, recent=[]){
  const raw=normalizeDigits(`${recent.join(' ')} ${message}`).toLowerCase()
    .replace(/[\u200b-\u200f\u202a-\u202e]/g,' ').replace(/\s+/g,' ');
  const current=normalizeDigits(message).toLowerCase();
  const reasons=[];
  const contactWords=['واتس','واتساب','whatsapp','wa.me','تليكرام','تلغرام','تيليجرام','telegram','t.me','رقمي','معرفي','يوزر','راسلني خاص','تواصل خاص','اتصل','حول مباشرة','تحويل مباشر','بطاقتي','محفظتي','iban','visa','mastercard','gmail','yahoo','outlook','instagram','facebook','linkedin','discord','skype'];
  if(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(current)) reasons.push('email');
  if(/(^|\s)@[a-z0-9_]{4,}/i.test(current)) reasons.push('username');
  if(/(?:\+?\d[\s\-().]*){8,16}/.test(current)) reasons.push('phone');
  if(/(?:\d[\s-]*){13,19}/.test(current)) reasons.push('payment_card');
  if(contactWords.some(w=>raw.includes(w))) reasons.push('contact_language');
  const digits=raw.replace(/\D/g,'');
  if(digits.length>=9 && digits.length<=60 && contactWords.some(w=>raw.includes(w))) reasons.push('split_number');
  const nwords=['صفر','واحد','اثنين','اثنان','ثلاثة','اربعة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','zero','one','two','three','four','five','six','seven','eight','nine'];
  if(nwords.filter(w=>raw.includes(w)).length>=5 && contactWords.some(w=>raw.includes(w))) reasons.push('number_words');
  const scientific=/^(?:\s*(?:n\s*=\s*\d+|p\s*[<=>]\s*0?\.\d+|\d+\s*x|q[1-4]|20\d{2})[\s,;.]*)+$/i.test(current.trim());
  return {blocked:reasons.length>0&&!scientific,reasons:[...new Set(reasons)]};
}

router.get('/services', (_req,res)=>{
  res.json({services:db.prepare(`SELECT * FROM research_service_catalog WHERE active=1 ORDER BY sort_order,id`).all()});
});
router.get('/experts', (_req,res)=>{
  const experts=db.prepare(`SELECT p.slug,p.average_rating,p.completed_orders,p.response_minutes,p.badge,
    u.id user_id,u.first_name,u.last_name,a.full_name_ar,a.full_name_en,a.academic_title,a.general_specialty,
    a.precise_specialty,a.current_workplace,a.bio_ar,a.bio_en,a.years_experience
    FROM research_expert_profiles p JOIN users u ON u.id=p.user_id
    JOIN research_expert_applications a ON a.id=p.application_id
    WHERE p.active=1 AND a.status='active'
    AND NOT EXISTS(SELECT 1 FROM research_expert_suspensions s WHERE s.expert_user_id=p.user_id AND s.active=1)
    ORDER BY p.average_rating DESC,p.completed_orders DESC`).all();
  res.json({experts});
});
router.get('/experts/:slug', (req,res)=>{
  const expert=db.prepare(`SELECT p.*,u.id user_id,u.first_name,u.last_name,a.*
    FROM research_expert_profiles p JOIN users u ON u.id=p.user_id
    JOIN research_expert_applications a ON a.id=p.application_id
    WHERE p.slug=? AND p.active=1 AND a.status='active'`).get(req.params.slug);
  if(!expert) return res.status(404).json({error:'not_found'});
  const services=db.prepare(`SELECT s.*,aps.years_experience,aps.tools_used,aps.completed_project_types,
    aps.estimated_delivery,aps.starting_price_iqd,aps.price_after_review,aps.urgent_available
    FROM research_application_services aps JOIN research_service_catalog s ON s.id=aps.service_id
    WHERE aps.application_id=? AND s.active=1 ORDER BY s.sort_order`).all(expert.application_id);
  const portfolio=db.prepare(`SELECT id,title,description,file_path FROM research_application_portfolio
    WHERE application_id=? AND public_display_allowed=1 AND review_status='approved' ORDER BY id DESC`).all(expert.application_id);
  const reviews=db.prepare(`SELECT r.*,u.first_name,u.last_name FROM research_reviews r JOIN users u ON u.id=r.student_id
    WHERE r.expert_user_id=? ORDER BY r.id DESC LIMIT 20`).all(expert.user_id);
  res.json({expert,services,portfolio,reviews});
});

router.get('/my-application', requireAuth, (req,res)=>{
  const application=db.prepare(`SELECT * FROM research_expert_applications WHERE user_id=? ORDER BY id DESC LIMIT 1`).get(req.user.id);
  if(!application) return res.json({application:null});
  const services=db.prepare(`SELECT aps.*,s.code,s.name_ar,s.name_en FROM research_application_services aps
    JOIN research_service_catalog s ON s.id=aps.service_id WHERE aps.application_id=?`).all(application.id);
  const publications=db.prepare(`SELECT id,original_name,review_status,reviewer_notes FROM research_application_publications WHERE application_id=?`).all(application.id);
  const portfolio=db.prepare(`SELECT id,title,original_name,review_status FROM research_application_portfolio WHERE application_id=?`).all(application.id);
  res.json({application,services,publications,portfolio});
});

const applicationUpload=upload.fields([
  {name:'profile_photo',maxCount:1},{name:'cv',maxCount:1},{name:'degree_certificate',maxCount:1},
  {name:'publications',maxCount:15},{name:'portfolio',maxCount:10},{name:'certificates',maxCount:10}
]);
router.post('/apply', requireAuth, (req,res,next)=>applicationUpload(req,res,e=>e?res.status(400).json({error:'upload_failed',message:e.message}):next()), (req,res,next)=>{
  try{
    orbitValidateUploadedFiles(req.files);
    next();
  }catch(e){
    
    const rejectedFiles = Array.isArray(req.files)
      ? req.files : Object.values(req.files || {}).flat();
    for (const file of rejectedFiles) {
      try {
        if (file.path) require('fs').unlinkSync(file.path);
      } catch (_) {}
    }
    return res.status(400).json({
      error:'invalid_file_signature',
      message:'نوع الملف الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
    });
  }
}, clamavUploadGuard, (req,res)=>{
  const f=req.files||{};
  let applicationCommitted=false;
  const cleanupApplicationFiles=()=>{
    if(applicationCommitted) return;
    for(const file of Object.values(f).flat()){
      try{
        if(file.path) fs.unlinkSync(file.path);
      }catch(_){}
    }
  };
  res.once('finish',cleanupApplicationFiles);
  res.once('close',cleanupApplicationFiles);
  try{
    const existing=db.prepare(`SELECT id,status FROM research_expert_applications WHERE user_id=? AND status NOT IN('rejected') ORDER BY id DESC LIMIT 1`).get(req.user.id);
    if(existing) return res.status(409).json({error:'application_exists',status:existing.status});
    const publications=f.publications||[], portfolio=f.portfolio||[];
    if(!f.profile_photo?.[0]||!f.cv?.[0]||!f.degree_certificate?.[0]) return res.status(400).json({error:'required_files',message:'الصورة وCV والشهادة الأعلى إلزامية.'});
    if(publications.length<5) return res.status(400).json({error:'five_publications_required',message:'يجب رفع خمسة بحوث منشورة على الأقل.'});
    if(portfolio.length<3) return res.status(400).json({error:'three_portfolio_required',message:'يجب رفع ثلاثة نماذج أعمال على الأقل.'});
    const required=['full_name_ar','academic_title','highest_degree','general_specialty','precise_specialty','phone','email','bio_ar'];
    const missing=required.filter(k=>!text(req.body[k]));
    if(missing.length) return res.status(400).json({error:'missing_fields',fields:missing});
    const services=json(req.body.services,[]).filter(x=>int(x.service_id)>0);
    if(!services.length) return res.status(400).json({error:'services_required'});
    if(String(req.body.terms_accepted)!=='1'||String(req.body.truth_declaration_accepted)!=='1'||String(req.body.non_circumvention_accepted)!=='1')
      return res.status(400).json({error:'declarations_required'});
    const tx=db.transaction(()=>{
      const result=db.prepare(`INSERT INTO research_expert_applications(
        user_id,full_name_ar,full_name_en,profile_photo_file,academic_title,highest_degree,general_specialty,
        precise_specialty,university,college,department,current_workplace,current_position,country,governorate,
        phone,whatsapp,email,bio_ar,bio_en,years_experience,languages,orcid_url,google_scholar_url,researchgate_url,
        scopus_author_id,wos_researcher_id,teaching_experience,supervision_experience,consulting_experience,
        scientific_committees,cv_file,highest_degree_file,status,verification_score,activation_fee_iqd,
        activation_payment_status,terms_accepted,truth_declaration_accepted,non_circumvention_accepted,submitted_at
      ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'submitted',?,?, 'unavailable',1,1,1,datetime('now'))`).run(
        req.user.id,text(req.body.full_name_ar,200),text(req.body.full_name_en,200)||null,rel(f.profile_photo[0]),
        text(req.body.academic_title,150),text(req.body.highest_degree,150),text(req.body.general_specialty,200),
        text(req.body.precise_specialty,200),text(req.body.university,250)||null,text(req.body.college,250)||null,
        text(req.body.department,250)||null,text(req.body.current_workplace,300)||null,text(req.body.current_position,200)||null,
        text(req.body.country,100)||null,text(req.body.governorate,100)||null,text(req.body.phone,60),
        text(req.body.whatsapp,60)||null,text(req.body.email,200),text(req.body.bio_ar,6000),text(req.body.bio_en,6000)||null,
        int(req.body.years_experience,0,80),text(req.body.languages,500)||null,text(req.body.orcid_url,500)||null,
        text(req.body.google_scholar_url,500)||null,text(req.body.researchgate_url,500)||null,
        text(req.body.scopus_author_id,200)||null,text(req.body.wos_researcher_id,200)||null,
        text(req.body.teaching_experience,4000)||null,text(req.body.supervision_experience,4000)||null,
        text(req.body.consulting_experience,4000)||null,text(req.body.scientific_committees,4000)||null,
        rel(f.cv[0]),rel(f.degree_certificate[0]),Math.min(100,60+Math.min(20,(publications.length-5)*2)+Math.min(10,(portfolio.length-3)*2)+Math.min(10,int(req.body.years_experience,0,80))),ACTIVATION_FEE
      );
      const appId=Number(result.lastInsertRowid);
      const is=db.prepare(`INSERT INTO research_application_services(application_id,service_id,years_experience,tools_used,
        completed_project_types,estimated_delivery,starting_price_iqd,price_after_review,urgent_available) VALUES(?,?,?,?,?,?,?,?,?)`);
      for(const s of services) is.run(appId,int(s.service_id),int(s.years_experience,0,80),text(s.tools_used,1000)||null,
        text(s.completed_project_types,2500)||null,text(s.estimated_delivery,250)||null,
        s.starting_price_iqd?int(s.starting_price_iqd):null,s.price_after_review?1:0,s.urgent_available?1:0);
      const ip=db.prepare(`INSERT INTO research_application_publications(application_id,file_path,original_name) VALUES(?,?,?)`);
      publications.forEach(file=>ip.run(appId,rel(file),file.originalname));
      let portfolioMeta=[];
      if(req.body.portfolio_meta != null &&
         req.body.portfolio_meta !== ''){
        try{
          const parsed=typeof req.body.portfolio_meta==='string'
            ? JSON.parse(req.body.portfolio_meta)
            : req.body.portfolio_meta;
          if(Array.isArray(parsed)) portfolioMeta=parsed;
        }catch(_){}
      }
      const io=db.prepare(`INSERT INTO research_application_portfolio(application_id,service_id,title,description,file_path,original_name,public_display_allowed,admin_only) VALUES(?,?,?,?,?,?,?,?)`);
      portfolio.forEach((file,i)=>{const entry=portfolioMeta[i];
        const m=entry && typeof entry==='object'
          && !Array.isArray(entry) ? entry : {};io.run(appId,m.service_id?int(m.service_id):null,text(m.title,300)||`نموذج عمل ${i+1}`,
        text(m.description,2000)||'',rel(file),file.originalname,m.public_display_allowed?1:0,m.public_display_allowed?0:1);});
      return appId;
    });
    const appId=tx();
    applicationCommitted=true;
    audit(req,'submit_application','research_expert_application',appId,{publications:publications.length,portfolio:portfolio.length});
    res.status(201).json({ok:true,applicationId:appId,status:'submitted'});
  }catch(e){ console.error(e); res.status(500).json({error:'application_failed',message:e.message}); }
});

router.post('/activation-payment', requireAuth, uploadProof.single('proof'), proofSignatureGuard, clamavUploadGuard, protectPaymentProof((req,res)=>{
  const a=db.prepare(`SELECT * FROM research_expert_applications WHERE user_id=? AND status IN('preliminary_approved','awaiting_activation_payment') ORDER BY id DESC LIMIT 1`).get(req.user.id);
  if(!a) return res.status(409).json({error:'payment_not_available'});
  const paymentMethod=normalizePaymentMethodCode(req.body.paymentMethod);
  if(!isActivePaymentMethod(paymentMethod)) return res.status(400).json({error:'invalid_payment_method',message:'طريقة الدفع غير متاحة.'});
  if(!req.file) return res.status(400).json({error:'proof_required',message:'يجب رفع صورة إثبات التحويل.'});
  const proofUrl=`/uploads/proofs/${req.file.filename}`;
  db.prepare(`UPDATE research_expert_applications SET activation_payment_proof=?,activation_payment_method=?,
    activation_payment_status='under_review',status='activation_payment_review',updated_at=datetime('now') WHERE id=?`)
    .run(proofUrl,paymentMethod,a.id);
  audit(req,'submit_activation_payment','research_expert_application',a.id,{amount:ACTIVATION_FEE,paymentMethod});
  res.json({ok:true,status:'activation_payment_review',paymentMethod});
}));

router.post('/consultations', requireAuth, (req,res)=>{
  const expert=int(req.body.expert_user_id), service=req.body.service_id?int(req.body.service_id):null;
  if(!expert||!text(req.body.subject,300)) return res.status(400).json({error:'missing_fields'});
  const p=expertProfile(expert); if(!p||!p.active) return res.status(404).json({error:'expert_not_found'});
  const r=db.prepare(`INSERT INTO research_consultations(student_id,expert_user_id,service_id,subject) VALUES(?,?,?,?)`)
    .run(req.user.id,expert,service,text(req.body.subject,300));
  res.status(201).json({ok:true,id:Number(r.lastInsertRowid)});
});
router.post('/requests', requireAuth, orbitTrackDisputeUploads, upload.array('files',10), (req,res,next)=>{
  try{
    orbitValidateUploadedFiles(req.files);
    next();
  }catch(e){
    
    const rejectedFiles = Array.isArray(req.files)
      ? req.files : Object.values(req.files || {}).flat();
    for (const file of rejectedFiles) {
      try {
        if (file.path) require('fs').unlinkSync(file.path);
      } catch (_) {}
    }
    return res.status(400).json({
      error:'invalid_file_signature',
      message:'نوع الملف الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
    });
  }
}, clamavUploadGuard, (req,res)=>{
  const expert=int(req.body.expert_user_id), service=int(req.body.service_id);
  if(!expert||!service||!text(req.body.title,300)||!text(req.body.description,8000)) return res.status(400).json({error:'missing_fields'});
  const p=expertProfile(expert); if(!p||!p.active) return res.status(404).json({error:'expert_not_found'});
  const tx=db.transaction(()=>{
    const r=db.prepare(`INSERT INTO research_requests(student_id,expert_user_id,service_id,title,description,requested_deadline,
      expected_budget_iqd,confidentiality_notes) VALUES(?,?,?,?,?,?,?,?)`).run(req.user.id,expert,service,text(req.body.title,300),
      text(req.body.description,8000),text(req.body.requested_deadline,50)||null,req.body.expected_budget_iqd?int(req.body.expected_budget_iqd):null,
      text(req.body.confidentiality_notes,3000)||null);
    const id=Number(r.lastInsertRowid);
    const q=db.prepare(`INSERT INTO research_request_files(request_id,uploaded_by,file_path,original_name,mime_type,file_size) VALUES(?,?,?,?,?,?)`);
    (req.files||[]).forEach(f=>q.run(id,req.user.id,rel(f),f.originalname,f.mimetype,f.size));
    return id;
  });
  const id=tx(); req.orbitDisputeFilesCommitted=true; audit(req,'create_request','research_request',id,{expert,service}); res.status(201).json({ok:true,id});
});
router.get('/my-requests', requireAuth, (req,res)=>{
  const rows=db.prepare(`SELECT r.*,s.name_ar service_name,
    CASE WHEN r.student_id=? THEN eu.first_name||' '||eu.last_name ELSE su.first_name||' '||su.last_name END other_name
    FROM research_requests r JOIN research_service_catalog s ON s.id=r.service_id
    JOIN users su ON su.id=r.student_id JOIN users eu ON eu.id=r.expert_user_id
    WHERE r.student_id=? OR r.expert_user_id=? ORDER BY r.id DESC`).all(req.user.id,req.user.id,req.user.id);
  res.json({requests:rows});
});
router.post('/requests/:id/offers', requireAuth, ensureExpertActive, (req,res)=>{
  const r=db.prepare(`SELECT * FROM research_requests WHERE id=? AND expert_user_id=?`).get(int(req.params.id),req.user.id);
  if(!r) return res.status(404).json({error:'not_found'});
  const total=int(req.body.total_iqd); if(!total||!text(req.body.scope_of_work,8000)||!text(req.body.deliverables,4000)) return res.status(400).json({error:'missing_fields'});
  const x=db.prepare(`INSERT INTO research_offers(request_id,expert_user_id,scope_of_work,total_iqd,duration_days,free_revisions,deliverables,additional_requirements)
    VALUES(?,?,?,?,?,?,?,?)`).run(r.id,req.user.id,text(req.body.scope_of_work,8000),total,int(req.body.duration_days,1,365),
    int(req.body.free_revisions,0,20),text(req.body.deliverables,4000),text(req.body.additional_requirements,3000)||null);
  db.prepare(`UPDATE research_requests SET status='offer_sent',updated_at=datetime('now') WHERE id=?`).run(r.id);
  res.status(201).json({ok:true,id:Number(x.lastInsertRowid)});
});
router.get('/requests/:id/offers', requireAuth, (req,res)=>{
  const r=db.prepare(`SELECT * FROM research_requests WHERE id=?`).get(int(req.params.id));
  if(!r || (r.student_id!==req.user.id&&r.expert_user_id!==req.user.id&&!isAdmin(req))) return res.status(403).json({error:'forbidden'});
  res.json({offers:db.prepare(`SELECT * FROM research_offers WHERE request_id=? ORDER BY id DESC`).all(r.id)});
});
router.post('/offers/:id/accept', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT o.*,r.student_id,r.expert_user_id FROM research_offers o JOIN research_requests r ON r.id=o.request_id
    WHERE o.id=? AND r.student_id=? AND o.status='sent'`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'});
  const orbit=Math.round(o.total_iqd*COMMISSION/100), net=o.total_iqd-orbit;
  const tx=db.transaction(()=>{
    db.prepare(`UPDATE research_offers SET status='accepted',accepted_at=datetime('now') WHERE id=?`).run(o.id);
    db.prepare(`UPDATE research_requests SET status='converted',updated_at=datetime('now') WHERE id=?`).run(o.request_id);
    return Number(db.prepare(`INSERT INTO research_orders(request_id,offer_id,student_id,expert_user_id,gross_iqd,commission_percent,orbit_iqd,expert_net_iqd)
      VALUES(?,?,?,?,?,?,?,?)`).run(o.request_id,o.id,o.student_id,o.expert_user_id,o.total_iqd,COMMISSION,orbit,net).lastInsertRowid);
  });
  const id=tx(); audit(req,'accept_offer','research_order',id,{gross:o.total_iqd,commission:COMMISSION}); res.json({ok:true,orderId:id});
});
router.post('/orders/:id/payment-proof', requireAuth, uploadProof.single('proof'), proofSignatureGuard, clamavUploadGuard, protectPaymentProof((req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND student_id=? AND status='awaiting_payment'`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'});
  const paymentMethod=normalizePaymentMethodCode(req.body.paymentMethod);
  if(!isActivePaymentMethod(paymentMethod)) return res.status(400).json({error:'invalid_payment_method',message:'طريقة الدفع غير متاحة.'});
  if(!req.file) return res.status(400).json({error:'proof_required',message:'يجب رفع صورة إثبات التحويل.'});
  const proofUrl=`/uploads/proofs/${req.file.filename}`;
  db.prepare(`UPDATE research_orders SET payment_proof=?,payment_method=?,status='payment_review',updated_at=datetime('now') WHERE id=?`)
    .run(proofUrl,paymentMethod,o.id);
  audit(req,'submit_research_order_payment','research_order',o.id,{paymentMethod,gross:o.gross_iqd});
  res.json({ok:true,status:'payment_review',paymentMethod});
}));
router.get('/my-orders', requireAuth, (req,res)=>{
  const rows=db.prepare(`SELECT o.*,r.title,s.name_ar service_name,
    CASE WHEN o.student_id=? THEN eu.first_name||' '||eu.last_name ELSE su.first_name||' '||su.last_name END other_name
    FROM research_orders o JOIN research_requests r ON r.id=o.request_id JOIN research_service_catalog s ON s.id=r.service_id
    JOIN users su ON su.id=o.student_id JOIN users eu ON eu.id=o.expert_user_id
    WHERE o.student_id=? OR o.expert_user_id=? ORDER BY o.id DESC`).all(req.user.id,req.user.id,req.user.id);
  res.json({orders:rows});
});
router.get('/orders/:id/messages', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=?`).get(int(req.params.id));
  if(!o||!orderAccess(o,req.user)) return res.status(403).json({error:'forbidden'});
  res.json({messages:db.prepare(`SELECT id,sender_id,sender_role,body,created_at FROM research_messages WHERE order_id=? AND blocked=0 ORDER BY id`).all(o.id)});
});
router.post('/orders/:id/messages', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=?`).get(int(req.params.id));
  if(!o||!orderAccess(o,req.user)) return res.status(403).json({error:'forbidden'});
  const body=text(req.body.body,5000); if(!body) return res.status(400).json({error:'empty_message'});
  const recent=db.prepare(`SELECT body FROM research_messages WHERE order_id=? ORDER BY id DESC LIMIT 8`).all(o.id).reverse().map(x=>x.body);
  const check=inspectMessage(body,recent);
  if(check.blocked){
    const m=db.prepare(`INSERT INTO research_messages(order_id,sender_id,sender_role,body,blocked,block_reasons) VALUES(?,?,?,?,1,?)`)
      .run(o.id,req.user.id,req.user.role,body,JSON.stringify(check.reasons));
    const v=db.prepare(`INSERT INTO research_violations(user_id,order_id,message_snapshot,reasons) VALUES(?,?,?,?)`)
      .run(req.user.id,o.id,body,JSON.stringify(check.reasons));
    if(req.user.id===o.expert_user_id){
      db.prepare(`INSERT INTO research_expert_suspensions(expert_user_id,violation_id,reason) VALUES(?,?,?)`)
        .run(req.user.id,Number(v.lastInsertRowid),'attempted_external_contact');
      db.prepare(`UPDATE research_expert_profiles SET active=0,suspended_at=datetime('now'),suspension_reason=? WHERE user_id=?`)
        .run('attempted_external_contact',req.user.id);
      db.prepare(`UPDATE research_payouts SET status='frozen' WHERE expert_user_id=? AND status='pending'`).run(req.user.id);
    }
    audit(req,'blocked_message','research_order',o.id,{reasons:check.reasons});
    return res.status(423).json({error:'temporarily_suspended',message:SUSPENSION_MESSAGE});
  }
  const r=db.prepare(`INSERT INTO research_messages(order_id,sender_id,sender_role,body) VALUES(?,?,?,?)`).run(o.id,req.user.id,req.user.role,body);
  res.status(201).json({ok:true,id:Number(r.lastInsertRowid)});
});
router.post('/orders/:id/deliver', requireAuth, ensureExpertActive, orbitTrackDisputeUploads, upload.array('files',10), (req,res,next)=>{
  try{
    orbitValidateUploadedFiles(req.files);
    next();
  }catch(e){
    
    const rejectedFiles = Array.isArray(req.files)
      ? req.files : Object.values(req.files || {}).flat();
    for (const file of rejectedFiles) {
      try {
        if (file.path) require('fs').unlinkSync(file.path);
      } catch (_) {}
    }
    return res.status(400).json({
      error:'invalid_file_signature',
      message:'نوع الملف الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
    });
  }
}, clamavUploadGuard, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND expert_user_id=? AND status IN('paid_escrow','in_progress','revision_requested')`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'}); if(!(req.files||[]).length) return res.status(400).json({error:'files_required'});
  const tx=db.transaction(()=>{
    const version=db.prepare(`SELECT COALESCE(MAX(version_number),0)+1 v FROM research_deliveries WHERE order_id=?`).get(o.id).v;
    const d=db.prepare(`INSERT INTO research_deliveries(order_id,expert_user_id,version_number,notes) VALUES(?,?,?,?)`)
      .run(o.id,req.user.id,version,text(req.body.notes,4000)||null);
    const did=Number(d.lastInsertRowid);
    const q=db.prepare(`INSERT INTO research_delivery_files(delivery_id,file_path,original_name,mime_type,file_size) VALUES(?,?,?,?,?)`);
    req.files.forEach(f=>q.run(did,rel(f),f.originalname,f.mimetype,f.size));
    db.prepare(`UPDATE research_orders SET status='delivered',delivered_at=datetime('now'),updated_at=datetime('now') WHERE id=?`).run(o.id);
    return did;
  });
  const deliveryId=tx();
  req.orbitDisputeFilesCommitted=true;
  res.json({ok:true,deliveryId});
});
router.post('/orders/:id/revision', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND student_id=? AND status='delivered'`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'});
  db.prepare(`UPDATE research_orders SET status='revision_requested',updated_at=datetime('now') WHERE id=?`).run(o.id);
  res.json({ok:true});
});
router.post('/orders/:id/approve', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND student_id=? AND status='delivered'`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'});
  const deadline=new Date(Date.now()+72*3600000).toISOString();
  db.transaction(()=>{
    db.prepare(`UPDATE research_orders SET status='expert_payable',approved_at=datetime('now'),completed_at=datetime('now'),
      objection_deadline=?,updated_at=datetime('now') WHERE id=?`).run(deadline,o.id);
    db.prepare(`INSERT OR IGNORE INTO research_payouts(order_id,expert_user_id,amount_iqd,status) VALUES(?,?,?,'pending')`)
      .run(o.id,o.expert_user_id,o.expert_net_iqd);
    db.prepare(`UPDATE research_expert_profiles SET completed_orders=completed_orders+1 WHERE user_id=?`).run(o.expert_user_id);
  })();
  res.json({ok:true,status:'expert_payable'});
});
router.post('/orders/:id/review', requireAuth, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND student_id=? AND status IN('expert_payable','expert_paid','completed')`).get(int(req.params.id),req.user.id);
  if(!o) return res.status(404).json({error:'not_found'});
  const vals=['quality','timeliness','communication','requirement_match'].map(k=>int(req.body[k],1,5));
  db.prepare(`INSERT INTO research_reviews(order_id,student_id,expert_user_id,quality,timeliness,communication,requirement_match,comment)
    VALUES(?,?,?,?,?,?,?,?)`).run(o.id,req.user.id,o.expert_user_id,...vals,text(req.body.comment,3000)||null);
  const avg=db.prepare(`SELECT AVG((quality+timeliness+communication+requirement_match)/4.0) a FROM research_reviews WHERE expert_user_id=?`).get(o.expert_user_id).a;
  db.prepare(`UPDATE research_expert_profiles SET average_rating=? WHERE user_id=?`).run(avg,o.expert_user_id);
  res.json({ok:true});
});


function orbitTrackDisputeUploads(req,res,next){
  let cleaned=false;

  function cleanup(){
    if(cleaned || req.orbitDisputeFilesCommitted) return;
    cleaned=true;

    for(const f of req.files||[]){
      try{
        if(f.path) require('fs').unlinkSync(f.path);
      }catch(e){
        if(e.code!=='ENOENT'){
          console.error('dispute_upload_cleanup_failed');
        }
      }
    }
  }

  res.once('finish',cleanup);
  res.once('close',cleanup);
  next();
}

router.post('/orders/:id/disputes', requireAuth,
orbitTrackDisputeUploads, upload.array('files',10),
 (req,res,next)=>{
  try {
    orbitValidateUploadedFiles(req.files);
    next();
  } catch(e) {
    
    const rejectedFiles = Array.isArray(req.files)
      ? req.files : Object.values(req.files || {}).flat();
    for (const file of rejectedFiles) {
      try {
        if (file.path) require('fs').unlinkSync(file.path);
      } catch (_) {}
    }
    return res.status(400).json({
      error:'invalid_file_signature',
      message:'نوع الملف الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
    });
  }
}, clamavUploadGuard, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=?`).get(int(req.params.id));
  if(!o||!orderAccess(o,req.user)) return res.status(403).json({error:'forbidden'});
  const reason=text(req.body.reason,8000);
  if(!reason) return res.status(400).json({error:'reason_required'});

  const result=db.transaction(()=>{
    const fresh=db.prepare(`SELECT * FROM research_orders WHERE id=?`).get(o.id);
    if(!fresh||!orderAccess(fresh,req.user)) return {error:'forbidden'};
    const prior=db.prepare(`SELECT id FROM research_disputes WHERE order_id=?`).get(fresh.id);
    if(prior) return {error:'dispute_exists'};
    if(!canOpenDispute({
      status:fresh.status,
      objectionDeadline:fresh.objection_deadline,
      existingDispute:false
    })) return {error:'invalid_state'};

    const changed=db.prepare(
      `UPDATE research_orders SET status='dispute',updated_at=datetime('now')
       WHERE id=? AND status=?`
    ).run(fresh.id,fresh.status);
    if(changed.changes!==1) return {error:'invalid_state'};

    const d=db.prepare(
      `INSERT INTO research_disputes(order_id,opened_by,reason) VALUES(?,?,?)`
    ).run(fresh.id,req.user.id,reason);
    db.prepare(
      `UPDATE research_payouts SET status='frozen'
       WHERE order_id=? AND status='pending'`
    ).run(fresh.id);
    
    const disputeId=Number(d.lastInsertRowid);
    const insert=db.prepare(`
      INSERT INTO research_dispute_files
      (dispute_id,uploaded_by,file_path,original_name,mime_type,file_size)
      VALUES(?,?,?,?,?,?)
    `);
    for(const f of req.files||[]){
      insert.run(disputeId,req.user.id,rel(f),
        f.originalname,f.mimetype,f.size);
    }
    return {id:disputeId};

  })();

  if(result.error) {
    return res.status(result.error==='forbidden'?403:409).json({error:result.error});
  }

  req.orbitDisputeFilesCommitted=true;
  res.status(201).json({ok:true,id:result.id});

});
router.get('/files/:name', requireAuth, (req,res)=>{
  const name=path.basename(req.params.name);
  const app=db.prepare(`SELECT user_id FROM research_expert_applications WHERE profile_photo_file=? OR cv_file=? OR highest_degree_file=? OR activation_payment_proof=?`).get(name,name,name,name);
  let allowed=isAdmin(req)||(app&&app.user_id===req.user.id);
  if(!allowed){
    const requestFile=db.prepare(`SELECT r.student_id,r.expert_user_id FROM research_request_files f JOIN research_requests r ON r.id=f.request_id WHERE f.file_path=?`).get(name);
    const deliveryFile=db.prepare(`SELECT o.student_id,o.expert_user_id FROM research_delivery_files f JOIN research_deliveries d ON d.id=f.delivery_id JOIN research_orders o ON o.id=d.order_id WHERE f.file_path=?`).get(name);
    
    const disputeFile=db.prepare(`
      SELECT o.student_id,o.expert_user_id
      FROM research_dispute_files f
      JOIN research_disputes d ON d.id=f.dispute_id
      JOIN research_orders o ON o.id=d.order_id
      WHERE f.file_path=?
    `).get(name);
    const row=requestFile||deliveryFile||disputeFile;

    allowed=row&&(row.student_id===req.user.id||row.expert_user_id===req.user.id);
  }
  if(!allowed) return res.status(403).json({error:'forbidden'});
  const full=path.join(PRIVATE_DIR,name); if(!fs.existsSync(full)) return res.status(404).end();
  res.sendFile(full);
});

/* Admin */
router.get('/admin/dashboard', requireAdmin, (req,res)=>{
  const stats={
    applications:db.prepare(`SELECT COUNT(*) c FROM research_expert_applications`).get().c,
    pendingApplications:db.prepare(`SELECT COUNT(*) c FROM research_expert_applications WHERE status IN('submitted','under_review','activation_payment_review')`).get().c,
    activeExperts:db.prepare(`SELECT COUNT(*) c FROM research_expert_profiles WHERE active=1`).get().c,
    orders:db.prepare(`SELECT COUNT(*) c FROM research_orders`).get().c,
    escrowIqd:db.prepare(`SELECT COALESCE(SUM(gross_iqd),0) s FROM research_orders WHERE status IN('paid_escrow','in_progress','delivered','revision_requested','dispute')`).get().s,
    orbitRevenueIqd:db.prepare(`SELECT COALESCE(SUM(orbit_iqd),0) s FROM research_orders WHERE status IN('expert_payable','expert_paid','completed')`).get().s,
    openViolations:db.prepare(`SELECT COUNT(*) c FROM research_violations WHERE status='open'`).get().c,
    pendingPayoutsIqd:db.prepare(`SELECT COALESCE(SUM(amount_iqd),0) s FROM research_payouts WHERE status IN('pending','frozen')`).get().s
  };
  res.json({stats});
});
router.get('/admin/applications', requireAdmin, (req,res)=>{
  const rows=db.prepare(`SELECT a.*,u.first_name,u.last_name,
    (SELECT COUNT(*) FROM research_application_publications p WHERE p.application_id=a.id) publication_files,
    (SELECT COUNT(*) FROM research_application_portfolio p WHERE p.application_id=a.id) portfolio_files
    FROM research_expert_applications a JOIN users u ON u.id=a.user_id ORDER BY a.id DESC`).all();
  res.json({applications:rows});
});
router.post('/admin/applications/:id/decision', requireAdmin, (req,res)=>{
  const id=int(req.params.id), decision=text(req.body.decision,50), notes=text(req.body.notes,5000);
  const map={needs_information:'needs_information',preliminary_approved:'preliminary_approved',rejected:'rejected'};
  if(!map[decision]) return res.status(400).json({error:'invalid_decision'});
  const payment=decision==='preliminary_approved'?'awaiting_payment':'unavailable';
  db.prepare(`UPDATE research_expert_applications SET status=?,activation_payment_status=?,reviewer_notes=?,reviewed_by=?,
    reviewed_at=datetime('now'),updated_at=datetime('now') WHERE id=?`).run(map[decision],payment,notes||null,req.user.id,id);
  audit(req,'application_decision','research_expert_application',id,{decision});
  res.json({ok:true});
});
router.post('/admin/applications/:id/verify-activation-payment', requireAdmin, (req,res)=>{
  const a=db.prepare(`SELECT * FROM research_expert_applications WHERE id=? AND status='activation_payment_review'`).get(int(req.params.id));
  if(!a) return res.status(409).json({error:'not_ready'});
  if (!orbitHasPaymentProof(a.activation_payment_proof)) return res.status(409).json({error:'proof_required'});
  if (Number(req.user.id)===Number(a.user_id)) return res.status(403).json({error:'self_approval_forbidden'});
  const slug=`expert-${a.user_id}-${crypto.randomBytes(4).toString('hex')}`;
  db.transaction(()=>{
    db.prepare(`UPDATE research_expert_applications SET status='active',activation_payment_status='verified',
      activated_at=datetime('now'),updated_at=datetime('now') WHERE id=?`).run(a.id);
    db.prepare(`INSERT INTO research_expert_profiles(application_id,user_id,slug,active) VALUES(?,?,?,1)
      ON CONFLICT(user_id) DO UPDATE SET active=1,suspended_at=NULL,suspension_reason=NULL,updated_at=datetime('now')`).run(a.id,a.user_id,slug);
  })();
  audit(req,'activate_expert','research_expert_application',a.id,{fee:ACTIVATION_FEE});
  res.json({ok:true});
});
router.get('/admin/orders', requireAdmin, (_req,res)=>{
  res.json({orders:db.prepare(`SELECT o.*,r.title,s.name_ar service_name,
    su.first_name||' '||su.last_name student_name,eu.first_name||' '||eu.last_name expert_name
    FROM research_orders o JOIN research_requests r ON r.id=o.request_id JOIN research_service_catalog s ON s.id=r.service_id
    JOIN users su ON su.id=o.student_id JOIN users eu ON eu.id=o.expert_user_id ORDER BY o.id DESC`).all()});
});
router.post('/admin/orders/:id/verify-payment', requireAdmin, (req,res)=>{
  const o=db.prepare(`SELECT * FROM research_orders WHERE id=? AND status='payment_review'`).get(int(req.params.id));
  if(!o) return res.status(409).json({error:'not_ready'});
  if (!orbitHasPaymentProof(o.payment_proof)) return res.status(409).json({error:'proof_required'});
  if (Number(req.user.id)===Number(o.student_id)) return res.status(403).json({error:'self_approval_forbidden'});
  db.prepare(`UPDATE research_orders SET status='paid_escrow',payment_verified_by=?,payment_verified_at=datetime('now'),
    started_at=datetime('now'),updated_at=datetime('now') WHERE id=?`).run(req.user.id,o.id);
  audit(req,'verify_order_payment','research_order',o.id,{gross:o.gross_iqd});
  res.json({ok:true});
});
router.get('/admin/violations', requireAdmin, (_req,res)=>{
  res.json({violations:db.prepare(`SELECT v.*,u.first_name,u.last_name,u.email FROM research_violations v JOIN users u ON u.id=v.user_id ORDER BY v.id DESC`).all()});
});
router.post('/admin/violations/:id/review', requireAdmin, (req,res)=>{
  const v=db.prepare(`SELECT * FROM research_violations WHERE id=?`).get(int(req.params.id));
  if(!v) return res.status(404).json({error:'not_found'});
  const action=text(req.body.action,50), notes=text(req.body.notes,5000);
  if(action==='restore'){
    db.prepare(`UPDATE research_expert_suspensions SET active=0,lifted_by=?,lifted_at=datetime('now'),lift_notes=? WHERE expert_user_id=? AND active=1`)
      .run(req.user.id,notes||null,v.user_id);
    db.prepare(`UPDATE research_expert_profiles SET active=1,suspended_at=NULL,suspension_reason=NULL,updated_at=datetime('now') WHERE user_id=?`).run(v.user_id);
    db.prepare(`UPDATE research_payouts SET status='pending' WHERE expert_user_id=? AND status='frozen'
      AND EXISTS (SELECT 1 FROM research_orders o WHERE o.id=research_payouts.order_id AND o.status='expert_payable')
      AND NOT EXISTS (SELECT 1 FROM research_disputes d WHERE d.order_id=research_payouts.order_id AND d.status IN('open','under_review'))`).run(v.user_id);
    db.prepare(`UPDATE research_violations SET status='restored',reviewed_by=?,review_notes=?,reviewed_at=datetime('now') WHERE id=?`).run(req.user.id,notes||null,v.id);
  }else{
    db.prepare(`UPDATE research_violations SET status='confirmed',reviewed_by=?,review_notes=?,reviewed_at=datetime('now') WHERE id=?`).run(req.user.id,notes||null,v.id);
  }
  audit(req,'review_violation','research_violation',v.id,{action}); res.json({ok:true});
});
router.get('/admin/payouts', requireAdmin, (_req,res)=>{
  res.json({payouts:db.prepare(`SELECT p.*,u.first_name||' '||u.last_name expert_name FROM research_payouts p JOIN users u ON u.id=p.expert_user_id ORDER BY p.id DESC`).all()});
});

router.post('/admin/payouts/:id/pay', requireAdmin, (req,res)=>{
  const outcome=db.transaction(()=>{
    const p=db.prepare(`
      SELECT p.*,o.status AS order_status,o.objection_deadline,
        EXISTS(
          SELECT 1 FROM research_disputes d
          WHERE d.order_id=o.id AND d.status IN('open','under_review')
        ) AS has_open_dispute
      FROM research_payouts p
      JOIN research_orders o ON o.id=p.order_id
      WHERE p.id=? AND p.status='pending'
    `).get(int(req.params.id));

    if(!p) return {error:'not_ready'};
    if(!canPayPayout(p)) {
      if(p.has_open_dispute) return {error:'dispute_open'};
      if(p.order_status!=='expert_payable') return {error:'order_not_payable'};
      return {error:'objection_window_open'};
    }

    const marked=db.prepare(`
      UPDATE research_payouts
      SET status='paid',transfer_reference='orbit_wallet_credit',
          processed_by=?,processed_at=datetime('now')
      WHERE id=? AND status='pending'
    `).run(req.user.id,p.id);
    if(marked.changes!==1) return {error:'not_ready'};

    db.prepare(`
      INSERT INTO wallet_balances(user_id,balance_cents,updated_at)
      VALUES(?,?,datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        balance_cents=wallet_balances.balance_cents+excluded.balance_cents,
        updated_at=datetime('now')
    `).run(p.expert_user_id,p.amount_iqd*100);

    db.prepare(`
      INSERT INTO wallet_transactions(
        user_id,type,amount_cents,source_type,source_id,description
      ) VALUES(?,'credit',?,'research_service_order',?,
        'مستحقات خدمة بحثية من Orbit Research Experts')
    `).run(p.expert_user_id,p.amount_iqd*100,p.order_id);

    const orderUpdate=db.prepare(`
      UPDATE research_orders
      SET status='expert_paid',wallet_credited_at=datetime('now'),
          updated_at=datetime('now')
      WHERE id=? AND status='expert_payable'
    `).run(p.order_id);
    if(orderUpdate.changes!==1) throw new Error('order_state_changed');

    audit(req,'credit_expert_wallet','research_payout',p.id,{
      amountIqd:p.amount_iqd,amountCents:p.amount_iqd*100
    });

    return {payoutId:p.id,amountIqd:p.amount_iqd};
  })();

  if(outcome.error) return res.status(409).json({error:outcome.error});
  res.json({ok:true,status:'paid_to_orbit_wallet'});
});
router.get('/admin/disputes', requireAdmin, (_req,res)=>{
  res.json({disputes:db.prepare(`SELECT d.*,o.gross_iqd,o.expert_net_iqd,r.title FROM research_disputes d
    JOIN research_orders o ON o.id=d.order_id JOIN research_requests r ON r.id=o.request_id ORDER BY d.id DESC`).all()});
});

router.post('/admin/disputes/:id/resolve', requireAdmin, (req,res)=>{
  const body=req.body||{};
  const type=text(body.resolution_type,50);
  const notes=text(body.resolution_notes,6000);
  const refund=parseIqd(body.refund_iqd);
  const award=parseIqd(body.expert_award_iqd);

  if(!type) return res.status(400).json({error:'invalid_resolution_type'});
  if(refund===null||award===null) return res.status(400).json({error:'invalid_amount'});

  const outcome=db.transaction(()=>{
    const d=db.prepare(`
      SELECT d.*,o.expert_user_id,o.gross_iqd,o.expert_net_iqd,
             o.status AS order_status
      FROM research_disputes d
      JOIN research_orders o ON o.id=d.order_id
      WHERE d.id=? AND d.status IN('open','under_review')
    `).get(int(req.params.id));
    if(!d) return {error:'not_found'};
    if(d.order_status!=='dispute') return {error:'invalid_order_state'};
    if(!validateSettlement({
      refund,award,gross:d.gross_iqd,expertNet:d.expert_net_iqd
    })) return {error:'invalid_amount'};

    const existingPayout=db.prepare(
      `SELECT id,status FROM research_payouts WHERE order_id=?`
    ).get(d.order_id);
    if(existingPayout&&existingPayout.status==='paid') {
      return {error:'payout_already_paid'};
    }
    if(existingPayout&&!['pending','frozen'].includes(existingPayout.status)) {
      return {error:'payout_state_conflict'};
    }

    const suspension=db.prepare(`
      SELECT 1 FROM research_expert_suspensions
      WHERE expert_user_id=? AND active=1 LIMIT 1
    `).get(d.expert_user_id);
    const payoutStatus=suspension?'frozen':'pending';

    const changed=db.prepare(`
      UPDATE research_disputes
      SET status='resolved',resolution_type=?,resolution_notes=?,refund_iqd=?,
          expert_award_iqd=?,resolved_by=?,resolved_at=datetime('now')
      WHERE id=? AND status IN('open','under_review')
    `).run(type,notes||null,refund,award,req.user.id,d.id);
    if(changed.changes!==1) return {error:'not_found'};

    const status=refund>0&&award===0?'refunded':award>0?'expert_payable':'completed';
    const orderUpdate=db.prepare(`
      UPDATE research_orders SET status=?,updated_at=datetime('now')
      WHERE id=? AND status='dispute'
    `).run(status,d.order_id);
    if(orderUpdate.changes!==1) throw new Error('order_state_changed');

    if(award>0) {
      db.prepare(`
        INSERT INTO research_payouts(order_id,expert_user_id,amount_iqd,status)
        VALUES(?,?,?,?)
        ON CONFLICT(order_id) DO UPDATE SET
          amount_iqd=excluded.amount_iqd,status=excluded.status
        WHERE research_payouts.status IN('pending','frozen')
      `).run(d.order_id,d.expert_user_id,award,payoutStatus);
    } else {
      db.prepare(`
        UPDATE research_payouts SET status='frozen'
        WHERE order_id=? AND status='pending'
      `).run(d.order_id);
    }

    return {id:d.id,type,refund,award};
  })();

  if(outcome.error) {
    const status=outcome.error==='not_found'?404:
      outcome.error==='invalid_amount'||outcome.error==='invalid_resolution_type'?400:409;
    return res.status(status).json({error:outcome.error});
  }
  audit(req,'resolve_dispute','research_dispute',outcome.id,{
    type:outcome.type,refund:outcome.refund,award:outcome.award
  });
  res.json({ok:true});
});
router.post('/admin/services', requireAdmin, (req,res)=>{
  const code=text(req.body.code,100), ar=text(req.body.name_ar,200), en=text(req.body.name_en,200);
  if(!code||!ar||!en) return res.status(400).json({error:'missing_fields'});
  const r=db.prepare(`INSERT INTO research_service_catalog(code,name_ar,name_en,description_ar,description_en,sort_order) VALUES(?,?,?,?,?,?)`)
    .run(code,ar,en,text(req.body.description_ar,2000)||null,text(req.body.description_en,2000)||null,int(req.body.sort_order,0,1000));
  res.status(201).json({ok:true,id:Number(r.lastInsertRowid)});
});

module.exports = router;
