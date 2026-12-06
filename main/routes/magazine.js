const { clamavUploadGuard } =
  require('../middleware/clamavUploadGuard');
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const ROOT = path.join(
  __dirname,
  '..',
  '..',
  'uploads',
  'magazine'
);

const COVER_DIR = path.join(ROOT,'covers');
const ISSUE_DIR = path.join(ROOT,'issues');

for(const d of [ROOT,COVER_DIR,ISSUE_DIR]){
  if(!fs.existsSync(d)){
    fs.mkdirSync(d,{recursive:true});
  }
}

function text(v,max=5000){
  return String(v ?? '').trim().slice(0,max);
}

function num(v,min=0,max=999999){
  let n=Number(v);
  if(!Number.isSafeInteger(n)) return null;
  if(n<min || n>max) return null;
  return n;
}

function bool(v,defaultValue=false){
  if(v===undefined || v===null || v===''){
    return defaultValue ? 1 : 0;
  }

  return (
    v===true ||
    v===1 ||
    String(v).toLowerCase()==='true' ||
    String(v)==='1'
  ) ? 1 : 0;
}

function slugify(v){
  return String(v||'')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'')
    .slice(0,100);
}

function detectedMime(filePath){
  try{
    return String(
      execFileSync(
        '/usr/bin/file',
        ['--brief','--mime-type',filePath],
        {encoding:'utf8',timeout:3000}
      )
    ).trim().toLowerCase();
  }catch(_){
    return '';
  }
}

const storage=multer.diskStorage({
  destination(req,file,cb){
    if(file.fieldname==='cover'){
      cb(null,COVER_DIR);
    }else{
      cb(null,ISSUE_DIR);
    }
  },

  filename(req,file,cb){
    const ext=path.extname(file.originalname||'').toLowerCase();
    cb(
      null,
      Date.now()+'-'+crypto.randomBytes(12).toString('hex')+ext
    );
  }
});

const upload=multer({
  storage,
  limits:{
    fileSize: 45 * 1024 * 1024,
    files:2
  },

  fileFilter(req,file,cb){
    const ext=path.extname(file.originalname||'').toLowerCase();

    if(file.fieldname==='cover'){
      if(!['.jpg','.jpeg','.png','.webp'].includes(ext)){
        return cb(new Error('invalid_cover_type'));
      }
      return cb(null,true);
    }

    if(file.fieldname==='pdf'){
      if(ext!=='.pdf'){
        return cb(new Error('invalid_pdf_type'));
      }
      return cb(null,true);
    }

    cb(new Error('invalid_upload_field'));
  }
});

function cleanup(file){
  try{
    if(file?.path && fs.existsSync(file.path)){
      fs.unlinkSync(file.path);
    }
  }catch(_){}
}

function validateFiles(req,res,next){
  const cover=req.files?.cover?.[0];
  const pdf=req.files?.pdf?.[0];

  if(cover){
    const mime=detectedMime(cover.path);

    if(![
      'image/jpeg',
      'image/png',
      'image/webp'
    ].includes(mime)){
      cleanup(cover);
      cleanup(pdf);

      return res.status(400).json({
        error:'invalid_cover',
        message:'ملف الغلاف غير صالح'
      });
    }
  }

  if(pdf){
    const mime=detectedMime(pdf.path);

    if(mime!=='application/pdf'){
      cleanup(cover);
      cleanup(pdf);

      return res.status(400).json({
        error:'invalid_pdf',
        message:'ملف العدد يجب أن يكون PDF حقيقي'
      });
    }
  }

  next();
}

function issueWithArticles(row){
  if(!row) return null;

  const articles=db.prepare(`
    SELECT *
    FROM magazine_articles
    WHERE issue_id=?
    ORDER BY sort_order,id
  `).all(row.id);

  return {
    ...row,
    articles
  };
}

function publicIssue(row){
  if(!row) return null;

  return {
    ...row,

    cover_url:
      row.cover_file
        ? `/api/magazine/issues/${row.id}/cover`
        : null,

    read_url:
      row.pdf_file
        ? `/api/magazine/issues/${row.id}/pdf`
        : null,

    download_url:
      row.pdf_file && row.allow_download
        ? `/api/magazine/issues/${row.id}/pdf?download=1`
        : null
  };
}


// ============================================================
// PUBLIC
// ============================================================

router.get('/issues', (req,res)=>{
  const rows=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE status='published'
    ORDER BY
      featured DESC,
      date(publish_date) DESC,
      year DESC,
      issue_number DESC
  `).all();

  res.json({
    issues:rows.map(publicIssue)
  });
});


router.get('/archive', (req,res)=>{
  const rows=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE status IN ('published','archived')
    ORDER BY
      year DESC,
      issue_number DESC
  `).all();

  res.json({
    issues:rows.map(publicIssue)
  });
});


router.get('/featured', (req,res)=>{
  let row=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE status='published'
      AND featured=1
    ORDER BY updated_at DESC
    LIMIT 1
  `).get();

  if(!row){
    row=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE status='published'
      ORDER BY date(publish_date) DESC,id DESC
      LIMIT 1
    `).get();
  }

  res.json({
    issue:publicIssue(row||null)
  });
});


router.get('/issues/:id', (req,res)=>{
  const row=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE id=?
      AND status IN ('published','archived')
  `).get(Number(req.params.id));

  if(!row){
    return res.status(404).json({
      error:'not_found'
    });
  }

  db.prepare(`
    UPDATE magazine_issues
    SET views_count=views_count+1
    WHERE id=?
  `).run(row.id);

  const fresh=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE id=?
  `).get(row.id);

  res.json({
    issue:publicIssue(
      issueWithArticles(fresh)
    )
  });
});


router.get('/issues/:id/cover', (req,res)=>{
  const row=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE id=?
      AND status IN ('published','archived')
  `).get(Number(req.params.id));

  if(!row || !row.cover_file){
    return res.status(404).end();
  }

  const file=path.join(COVER_DIR,path.basename(row.cover_file));

  if(!fs.existsSync(file)){
    return res.status(404).end();
  }

  res.setHeader(
    'Cache-Control',
    'public,max-age=3600'
  );

  res.sendFile(file);
});


router.get(
  '/issues/:id/pdf',
  (req,res,next)=>{
    const row=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE id=?
        AND status IN ('published','archived')
    `).get(Number(req.params.id));

    if(!row){
      return res.status(404).end();
    }

    if(row.require_login){
      return requireAuth(req,res,()=>{
        req.magazineIssue=row;
        next();
      });
    }

    req.magazineIssue=row;
    next();
  },

  (req,res)=>{
    const row=req.magazineIssue;

    if(!row.pdf_file){
      return res.status(404).end();
    }

    const file=path.join(
      ISSUE_DIR,
      path.basename(row.pdf_file)
    );

    if(!fs.existsSync(file)){
      return res.status(404).end();
    }

    const wantsDownload=
      String(req.query.download||'')==='1';

    if(wantsDownload && !row.allow_download){
      return res.status(403).json({
        error:'download_disabled'
      });
    }

    if(wantsDownload){
      db.prepare(`
        UPDATE magazine_issues
        SET downloads_count=downloads_count+1
        WHERE id=?
      `).run(row.id);

      return res.download(
        file,
        `Orbit-Weekly-${row.year}-${row.issue_number}.pdf`
      );
    }

    res.setHeader(
      'Content-Disposition',
      'inline'
    );

    res.setHeader(
      'Cache-Control',
      'private,max-age=300'
    );

    res.sendFile(file);
  }
);


// ============================================================
// ADMIN
// ============================================================

router.get('/admin/issues', requireAdmin, (req,res)=>{
  const rows=db.prepare(`
    SELECT *
    FROM magazine_issues
    WHERE status<>'deleted'
    ORDER BY year DESC,issue_number DESC,id DESC
  `).all();

  res.json({
    issues:rows.map(row=>issueWithArticles(row))
  });
});


router.post(
  '/admin/issues',
  requireAdmin,
  upload.fields([
    {name:'cover',maxCount:1},
    {name:'pdf',maxCount:1}
  ]),
  validateFiles,
  clamavUploadGuard,

  (req,res)=>{
    const issueNumber=num(req.body.issue_number,1,100000);
    const year=num(req.body.year,2000,2200);

    const titleAr=text(req.body.title_ar,300);

    if(!issueNumber || !year || !titleAr){
      cleanup(req.files?.cover?.[0]);
      cleanup(req.files?.pdf?.[0]);

      return res.status(400).json({
        error:'missing_fields',
        message:'رقم العدد والسنة والعنوان العربي مطلوبة'
      });
    }

    let slug=slugify(req.body.slug);

    if(!slug){
      slug=`weekly-${year}-${issueNumber}`;
    }

    if(
      db.prepare(`
        SELECT id
        FROM magazine_issues
        WHERE slug=?
           OR (year=? AND issue_number=?)
      `).get(slug,year,issueNumber)
    ){
      cleanup(req.files?.cover?.[0]);
      cleanup(req.files?.pdf?.[0]);

      return res.status(409).json({
        error:'issue_exists',
        message:'رقم العدد أو الرابط مستخدم مسبقاً'
      });
    }

    const cover=req.files?.cover?.[0]?.filename||null;
    const pdf=req.files?.pdf?.[0]?.filename||null;

    const info=db.prepare(`
      INSERT INTO magazine_issues(
        issue_number,
        year,
        slug,

        title_ar,
        title_en,

        subtitle_ar,
        subtitle_en,

        description_ar,
        description_en,

        editor_note_ar,
        editor_note_en,

        category_ar,
        category_en,

        tags,

        cover_file,
        pdf_file,

        pages_count,
        publish_date,

        status,
        featured,

        allow_download,
        require_login,

        created_by,
        updated_by
      )
      VALUES(
        ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
        'draft',?,?,?, ?,?
      )
    `).run(
      issueNumber,
      year,
      slug,

      titleAr,
      text(req.body.title_en,300)||null,

      text(req.body.subtitle_ar,500)||null,
      text(req.body.subtitle_en,500)||null,

      text(req.body.description_ar,5000)||null,
      text(req.body.description_en,5000)||null,

      text(req.body.editor_note_ar,7000)||null,
      text(req.body.editor_note_en,7000)||null,

      text(req.body.category_ar,200)||null,
      text(req.body.category_en,200)||null,

      text(req.body.tags,1000)||null,

      cover,
      pdf,

      num(req.body.pages_count,1,10000),
      text(req.body.publish_date,30)||null,

      bool(req.body.featured,false),

      bool(req.body.allow_download,true),
      bool(req.body.require_login,false),

      req.user.id,
      req.user.id
    );

    const id=Number(info.lastInsertRowid);

    if(bool(req.body.featured,false)){
      db.prepare(`
        UPDATE magazine_issues
        SET featured=0
        WHERE id<>?
      `).run(id);
    }

    res.status(201).json({
      ok:true,
      id
    });
  }
);


router.patch(
  '/admin/issues/:id',
  requireAdmin,
  upload.fields([
    {name:'cover',maxCount:1},
    {name:'pdf',maxCount:1}
  ]),
  validateFiles,
  clamavUploadGuard,

  (req,res)=>{
    const id=Number(req.params.id);

    const current=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE id=?
        AND status<>'deleted'
    `).get(id);

    if(!current){
      cleanup(req.files?.cover?.[0]);
      cleanup(req.files?.pdf?.[0]);

      return res.status(404).json({
        error:'not_found'
      });
    }

    const nextIssue=
      req.body.issue_number!==undefined
        ? num(req.body.issue_number,1,100000)
        : current.issue_number;

    const nextYear=
      req.body.year!==undefined
        ? num(req.body.year,2000,2200)
        : current.year;

    if(!nextIssue || !nextYear){
      cleanup(req.files?.cover?.[0]);
      cleanup(req.files?.pdf?.[0]);
      return res.status(400).json({
        error:'invalid_issue'
      });
    }

    let slug=
      req.body.slug!==undefined
        ? slugify(req.body.slug)
        : current.slug;

    if(!slug){
      slug=`weekly-${nextYear}-${nextIssue}`;
    }

    const duplicate=db.prepare(`
      SELECT id
      FROM magazine_issues
      WHERE id<>?
        AND (
          slug=?
          OR (
            year=?
            AND issue_number=?
          )
        )
    `).get(
      id,
      slug,
      nextYear,
      nextIssue
    );

    if(duplicate){
      cleanup(req.files?.cover?.[0]);
      cleanup(req.files?.pdf?.[0]);

      return res.status(409).json({
        error:'issue_exists'
      });
    }

    let cover=current.cover_file;
    let pdf=current.pdf_file;

    const newCover=req.files?.cover?.[0];
    const newPdf=req.files?.pdf?.[0];

    if(newCover){
      if(cover){
        cleanup({
          path:path.join(COVER_DIR,path.basename(cover))
        });
      }

      cover=newCover.filename;
    }

    if(newPdf){
      if(pdf){
        cleanup({
          path:path.join(ISSUE_DIR,path.basename(pdf))
        });
      }

      pdf=newPdf.filename;
    }

    const featured=
      req.body.featured===undefined
        ? current.featured
        : bool(req.body.featured,false);

    db.prepare(`
      UPDATE magazine_issues SET

        issue_number=?,
        year=?,
        slug=?,

        title_ar=?,
        title_en=?,

        subtitle_ar=?,
        subtitle_en=?,

        description_ar=?,
        description_en=?,

        editor_note_ar=?,
        editor_note_en=?,

        category_ar=?,
        category_en=?,

        tags=?,

        cover_file=?,
        pdf_file=?,

        pages_count=?,
        publish_date=?,

        featured=?,
        allow_download=?,
        require_login=?,

        updated_by=?,
        updated_at=datetime('now')

      WHERE id=?
    `).run(

      nextIssue,
      nextYear,
      slug,

      text(req.body.title_ar ?? current.title_ar,300),
      text(req.body.title_en ?? current.title_en,300)||null,

      text(req.body.subtitle_ar ?? current.subtitle_ar,500)||null,
      text(req.body.subtitle_en ?? current.subtitle_en,500)||null,

      text(req.body.description_ar ?? current.description_ar,5000)||null,
      text(req.body.description_en ?? current.description_en,5000)||null,

      text(req.body.editor_note_ar ?? current.editor_note_ar,7000)||null,
      text(req.body.editor_note_en ?? current.editor_note_en,7000)||null,

      text(req.body.category_ar ?? current.category_ar,200)||null,
      text(req.body.category_en ?? current.category_en,200)||null,

      text(req.body.tags ?? current.tags,1000)||null,

      cover,
      pdf,

      req.body.pages_count!==undefined
        ? num(req.body.pages_count,1,10000)
        : current.pages_count,

      text(req.body.publish_date ?? current.publish_date,30)||null,

      featured,

      req.body.allow_download===undefined
        ? current.allow_download
        : bool(req.body.allow_download,true),

      req.body.require_login===undefined
        ? current.require_login
        : bool(req.body.require_login,false),

      req.user.id,
      id
    );

    if(featured){
      db.prepare(`
        UPDATE magazine_issues
        SET featured=0
        WHERE id<>?
      `).run(id);
    }

    res.json({ok:true});
  }
);


router.post(
  '/admin/issues/:id/publish',
  requireAdmin,
  (req,res)=>{

    const row=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE id=?
        AND status<>'deleted'
    `).get(Number(req.params.id));

    if(!row){
      return res.status(404).json({
        error:'not_found'
      });
    }

    if(!row.pdf_file){
      return res.status(409).json({
        error:'pdf_required',
        message:'ارفع PDF العدد قبل النشر'
      });
    }

    db.prepare(`
      UPDATE magazine_issues
      SET
        status='published',
        publish_date=COALESCE(
          publish_date,
          date('now')
        ),
        published_at=COALESCE(
          published_at,
          datetime('now')
        ),
        archived_at=NULL,
        updated_by=?,
        updated_at=datetime('now')
      WHERE id=?
    `).run(req.user.id,row.id);

    res.json({ok:true});
  }
);


router.post(
  '/admin/issues/:id/archive',
  requireAdmin,
  (req,res)=>{

    const result=db.prepare(`
      UPDATE magazine_issues
      SET
        status='archived',
        featured=0,
        archived_at=datetime('now'),
        updated_by=?,
        updated_at=datetime('now')
      WHERE id=?
        AND status<>'deleted'
    `).run(
      req.user.id,
      Number(req.params.id)
    );

    if(!result.changes){
      return res.status(404).json({
        error:'not_found'
      });
    }

    res.json({ok:true});
  }
);


router.post(
  '/admin/issues/:id/restore',
  requireAdmin,
  (req,res)=>{

    const result=db.prepare(`
      UPDATE magazine_issues
      SET
        status='draft',
        archived_at=NULL,
        updated_by=?,
        updated_at=datetime('now')
      WHERE id=?
        AND status='archived'
    `).run(
      req.user.id,
      Number(req.params.id)
    );

    if(!result.changes){
      return res.status(409).json({
        error:'not_archived'
      });
    }

    res.json({ok:true});
  }
);


router.post(
  '/admin/issues/:id/feature',
  requireAdmin,
  (req,res)=>{

    const id=Number(req.params.id);

    const row=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE id=?
        AND status='published'
    `).get(id);

    if(!row){
      return res.status(409).json({
        error:'publish_first'
      });
    }

    const tx=db.transaction(()=>{
      db.prepare(`
        UPDATE magazine_issues
        SET featured=0
      `).run();

      db.prepare(`
        UPDATE magazine_issues
        SET
          featured=1,
          updated_at=datetime('now')
        WHERE id=?
      `).run(id);
    });

    tx();

    res.json({ok:true});
  }
);


router.delete(
  '/admin/issues/:id',
  requireAdmin,
  (req,res)=>{

    const row=db.prepare(`
      SELECT *
      FROM magazine_issues
      WHERE id=?
        AND status<>'deleted'
    `).get(Number(req.params.id));

    if(!row){
      return res.status(404).json({
        error:'not_found'
      });
    }

    db.prepare(`
      UPDATE magazine_issues
      SET
        status='deleted',
        featured=0,
        updated_by=?,
        updated_at=datetime('now')
      WHERE id=?
    `).run(
      req.user.id,
      row.id
    );

    res.json({
      ok:true,
      deleted:true
    });
  }
);


// ============================================================
// ARTICLES INSIDE ISSUE
// ============================================================

router.post(
  '/admin/issues/:id/articles',
  requireAdmin,
  (req,res)=>{

    const issue=db.prepare(`
      SELECT id
      FROM magazine_issues
      WHERE id=?
        AND status<>'deleted'
    `).get(Number(req.params.id));

    if(!issue){
      return res.status(404).json({
        error:'issue_not_found'
      });
    }

    const titleAr=text(req.body.title_ar,500);

    if(!titleAr){
      return res.status(400).json({
        error:'title_required'
      });
    }

    const info=db.prepare(`
      INSERT INTO magazine_articles(
        issue_id,
        sort_order,

        title_ar,
        title_en,

        author_ar,
        author_en,

        summary_ar,
        summary_en,

        category_ar,
        category_en,

        page_from,
        page_to
      )
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(

      issue.id,
      num(req.body.sort_order,0,10000)||0,

      titleAr,
      text(req.body.title_en,500)||null,

      text(req.body.author_ar,300)||null,
      text(req.body.author_en,300)||null,

      text(req.body.summary_ar,3000)||null,
      text(req.body.summary_en,3000)||null,

      text(req.body.category_ar,200)||null,
      text(req.body.category_en,200)||null,

      num(req.body.page_from,1,10000),
      num(req.body.page_to,1,10000)
    );

    res.status(201).json({
      ok:true,
      id:Number(info.lastInsertRowid)
    });
  }
);


router.patch(
  '/admin/articles/:id',
  requireAdmin,
  (req,res)=>{

    const row=db.prepare(`
      SELECT *
      FROM magazine_articles
      WHERE id=?
    `).get(Number(req.params.id));

    if(!row){
      return res.status(404).json({
        error:'not_found'
      });
    }

    db.prepare(`
      UPDATE magazine_articles SET

        sort_order=?,

        title_ar=?,
        title_en=?,

        author_ar=?,
        author_en=?,

        summary_ar=?,
        summary_en=?,

        category_ar=?,
        category_en=?,

        page_from=?,
        page_to=?,

        updated_at=datetime('now')

      WHERE id=?
    `).run(

      req.body.sort_order!==undefined
        ? num(req.body.sort_order,0,10000)||0
        : row.sort_order,

      text(req.body.title_ar ?? row.title_ar,500),
      text(req.body.title_en ?? row.title_en,500)||null,

      text(req.body.author_ar ?? row.author_ar,300)||null,
      text(req.body.author_en ?? row.author_en,300)||null,

      text(req.body.summary_ar ?? row.summary_ar,3000)||null,
      text(req.body.summary_en ?? row.summary_en,3000)||null,

      text(req.body.category_ar ?? row.category_ar,200)||null,
      text(req.body.category_en ?? row.category_en,200)||null,

      req.body.page_from!==undefined
        ? num(req.body.page_from,1,10000)
        : row.page_from,

      req.body.page_to!==undefined
        ? num(req.body.page_to,1,10000)
        : row.page_to,

      row.id
    );

    res.json({ok:true});
  }
);


router.delete(
  '/admin/articles/:id',
  requireAdmin,
  (req,res)=>{

    const result=db.prepare(`
      DELETE FROM magazine_articles
      WHERE id=?
    `).run(Number(req.params.id));

    if(!result.changes){
      return res.status(404).json({
        error:'not_found'
      });
    }

    res.json({ok:true});
  }
);


module.exports=router;
