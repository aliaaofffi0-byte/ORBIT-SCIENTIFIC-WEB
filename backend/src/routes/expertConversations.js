const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { clamavUploadGuard } = require('../middleware/clamavUploadGuard');
// ORBIT_CLAMAV_ROUTE_GUARD_V1

// ORBIT_CHAT_FILE_SIGNATURE_VALIDATION_V1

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


const db = require('../db/connection');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const STORAGE_DIR =
  path.join(__dirname, '../../storage/expert-chat');

fs.mkdirSync(STORAGE_DIR, { recursive: true });


// =========================================================
// SECURITY
// =========================================================

const MAX_FILE_SIZE = 20 * 1024 * 1024;

const allowedExtensions = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.csv',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp'
]);

function safeOriginalName(name) {
  return path.basename(String(name || 'file'))
    .replace(/[^\p{L}\p{N}._() -]/gu, '_')
    .slice(0, 180);
}

const storage = multer.diskStorage({

  destination(req, file, cb) {
    cb(null, STORAGE_DIR);
  },

  filename(req, file, cb) {

    const ext =
      path.extname(file.originalname || '').toLowerCase();

    const random =
      crypto.randomBytes(24).toString('hex');

    cb(null, random + ext);
  }
});


const upload = multer({

  storage,

  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 5
  },

  fileFilter(req, file, cb) {

    const ext =
      path.extname(file.originalname || '').toLowerCase();

    if (!allowedExtensions.has(ext)) {
      return cb(
        new Error('file_type_not_allowed')
      );
    }

    cb(null, true);
  }
});


// =========================================================
// HELPERS
// =========================================================

function conversationById(id) {

  return db.prepare(`
    SELECT *
    FROM expert_conversations
    WHERE id = ?
  `).get(id);
}


function canAccessConversation(user, conversation) {

  if (!user || !conversation) return false;

  if (user.role === 'admin') return true;

  return (
    Number(conversation.client_user_id) === Number(user.id) ||
    Number(conversation.expert_user_id) === Number(user.id)
  );
}


function assertConversationAccess(req, res) {

  const conversation =
    conversationById(req.params.id);

  if (!conversation) {

    res.status(404).json({
      error: 'conversation_not_found',
      message: 'المحادثة غير موجودة'
    });

    return null;
  }

  if (!canAccessConversation(req.user, conversation)) {

    res.status(403).json({
      error: 'forbidden',
      message: 'لا تملك صلاحية الوصول إلى هذه المحادثة'
    });

    return null;
  }

  return conversation;
}


// =========================================================
// CREATE CONVERSATION
// Student/client -> Expert
// =========================================================

router.post(
  '/conversations',
  requireAuth,
  express.json(),
  (req, res) => {

    const expertUserId =
      Number(req.body?.expertUserId);

    const serviceId =
      req.body?.serviceId
        ? Number(req.body.serviceId)
        : null;

    const subject =
      String(req.body?.subject || '')
        .trim()
        .slice(0, 250);

    const firstMessage =
      String(req.body?.message || '')
        .trim()
        .slice(0, 10000);


    if (
      !Number.isInteger(expertUserId) ||
      expertUserId <= 0
    ) {
      return res.status(400).json({
        error: 'invalid_expert'
      });
    }


    if (expertUserId === Number(req.user.id)) {

      return res.status(400).json({
        error: 'self_conversation',
        message: 'لا يمكن بدء محادثة مع حسابك'
      });
    }


    /*
      Validate that this user really belongs
      to an approved/active expert profile.
    */

    // ORBIT_ACTIVE_EXPERT_CHECK_V1 (review H13): only an active, not suspended
    // expert whose user account is active can receive a new conversation.
    let expert = null;
    try {
      expert = db.prepare(`
        SELECT e.*
        FROM research_experts e
        JOIN users u ON u.id = e.user_id
        WHERE e.user_id = ?
          AND e.active = 1
          AND COALESCE(e.suspended, 0) = 0
          AND u.status = 'active'
        LIMIT 1
      `).get(expertUserId);
    } catch (err) {
      console.error('[expert conversation] expert lookup failed:', err.message);
      return res.status(503).json({ error: 'experts_unavailable' });
    }


    if (!expert) {

      return res.status(404).json({
        error: 'expert_not_found',
        message: 'الخبير غير موجود'
      });
    }


    /*
      Reuse an existing open conversation
      for same client/expert/service instead
      of creating unlimited duplicates.
    */

    const existing = db.prepare(`
      SELECT *
      FROM expert_conversations

      WHERE client_user_id = ?
        AND expert_user_id = ?
        AND (
          service_id = ?
          OR (
            service_id IS NULL
            AND ? IS NULL
          )
        )
        AND status IN (
          'open',
          'negotiating',
          'agreed'
        )

      ORDER BY id DESC
      LIMIT 1
    `).get(
      req.user.id,
      expertUserId,
      serviceId,
      serviceId
    );


    if (existing) {

      return res.json({
        ok: true,
        reused: true,
        conversation: existing
      });
    }


    const tx = db.transaction(() => {

      const info = db.prepare(`
        INSERT INTO expert_conversations (
          client_user_id,
          expert_user_id,
          service_id,
          subject,
          status
        )
        VALUES (?, ?, ?, ?, 'open')
      `).run(
        req.user.id,
        expertUserId,
        serviceId,
        subject || null
      );


      const conversationId =
        Number(info.lastInsertRowid);


      if (firstMessage) {

        db.prepare(`
          INSERT INTO expert_conversation_messages (
            conversation_id,
            sender_user_id,
            body
          )
          VALUES (?, ?, ?)
        `).run(
          conversationId,
          req.user.id,
          firstMessage
        );
      }


      return conversationId;
    });


    const conversationId = tx();

    res.status(201).json({
      ok: true,
      conversation:
        conversationById(conversationId)
    });
  }
);


// =========================================================
// MY CONVERSATIONS
// =========================================================

router.get(
  '/conversations',
  requireAuth,
  (req, res) => {

    const rows = db.prepare(`
      SELECT
        c.*,

        client.first_name AS client_first_name,
        client.last_name  AS client_last_name,

        expert.first_name AS expert_first_name,
        expert.last_name  AS expert_last_name,

        (
          SELECT body
          FROM expert_conversation_messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.id DESC
          LIMIT 1
        ) AS last_message,

        (
          SELECT created_at
          FROM expert_conversation_messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.id DESC
          LIMIT 1
        ) AS last_message_at

      FROM expert_conversations c

      LEFT JOIN users client
        ON client.id = c.client_user_id

      LEFT JOIN users expert
        ON expert.id = c.expert_user_id

      WHERE
        c.client_user_id = ?
        OR c.expert_user_id = ?

      ORDER BY
        COALESCE(last_message_at, c.created_at) DESC
    `).all(
      req.user.id,
      req.user.id
    );


    res.json({
      conversations: rows
    });
  }
);


// =========================================================
// GET ONE CONVERSATION + MESSAGES + ATTACHMENTS
// =========================================================

router.get(
  '/conversations/:id',
  requireAuth,
  (req, res) => {

    const conversation =
      assertConversationAccess(req, res);

    if (!conversation) return;


    const messages = db.prepare(`
      SELECT
        m.*,
        u.first_name,
        u.last_name,
        u.role

      FROM expert_conversation_messages m

      LEFT JOIN users u
        ON u.id = m.sender_user_id

      WHERE m.conversation_id = ?

      ORDER BY m.id ASC
    `).all(conversation.id);


    const attachments = db.prepare(`
      SELECT
        id,
        conversation_id,
        message_id,
        uploader_user_id,
        original_name,
        mime_type,
        file_size,
        created_at

      FROM expert_conversation_attachments

      WHERE conversation_id = ?

      ORDER BY id ASC
    `).all(conversation.id);


    const byMessage = new Map();

    for (const a of attachments) {

      const key =
        Number(a.message_id || 0);

      if (!byMessage.has(key)) {
        byMessage.set(key, []);
      }

      byMessage.get(key).push({
        ...a,
        download_url:
          `/api/expert-conversations/attachments/${a.id}/download`
      });
    }


    const result = messages.map(m => ({
      ...m,
      attachments:
        byMessage.get(Number(m.id)) || []
    }));


    res.json({
      conversation,
      messages: result
    });
  }
);


// =========================================================
// SEND TEXT MESSAGE
// =========================================================

router.post(
  '/conversations/:id/messages',
  requireAuth,
  express.json(),
  (req, res) => {

    const conversation =
      assertConversationAccess(req, res);

    if (!conversation) return;


    if (conversation.status === 'closed') {

      return res.status(409).json({
        error: 'conversation_closed',
        message: 'هذه المحادثة مغلقة'
      });
    }


    const body =
      String(req.body?.body || '')
        .trim()
        .slice(0, 10000);


    if (!body) {

      return res.status(400).json({
        error: 'empty_message',
        message: 'اكتب رسالة أولاً'
      });
    }


    const info = db.prepare(`
      INSERT INTO expert_conversation_messages (
        conversation_id,
        sender_user_id,
        body
      )
      VALUES (?, ?, ?)
    `).run(
      conversation.id,
      req.user.id,
      body
    );


    db.prepare(`
      UPDATE expert_conversations
      SET
        updated_at = datetime('now'),

        status =
          CASE
            WHEN status = 'open'
            THEN 'negotiating'
            ELSE status
          END

      WHERE id = ?
    `).run(conversation.id);


    res.status(201).json({
      ok: true,
      messageId:
        Number(info.lastInsertRowid)
    });
  }
);


// =========================================================
// SEND MESSAGE WITH ATTACHMENTS
// Both student and expert
// =========================================================

router.post(
  '/conversations/:id/attachments',
  requireAuth,
  // review M-d: check the user belongs to the conversation before accepting any file.
  (req, res, next) => { if (!assertConversationAccess(req, res)) return; next(); },
  upload.array('files', 5),

  (req, res, next) => {
    try{
      orbitValidateUploadedFiles(req.files);
      next();
    }catch(e){
      return res.status(400).json({
        error:'invalid_file_signature',
        message:'نوع الملف الحقيقي لا يطابق الامتداد أو الملف غير مسموح'
      });
    }
  }, clamavUploadGuard, (req, res) => {

    const conversation =
      assertConversationAccess(req, res);

    if (!conversation) {

      for (const file of req.files || []) {
        try { fs.unlinkSync(file.path); } catch (_) {}
      }

      return;
    }


    if (conversation.status === 'closed') {

      for (const file of req.files || []) {
        try { fs.unlinkSync(file.path); } catch (_) {}
      }

      return res.status(409).json({
        error: 'conversation_closed'
      });
    }


    const body =
      String(req.body?.body || '')
        .trim()
        .slice(0, 10000);


    const files =
      Array.isArray(req.files)
        ? req.files
        : [];


    if (!body && !files.length) {

      return res.status(400).json({
        error: 'empty_message'
      });
    }


    const tx = db.transaction(() => {

      const message = db.prepare(`
        INSERT INTO expert_conversation_messages (
          conversation_id,
          sender_user_id,
          body
        )
        VALUES (?, ?, ?)
      `).run(
        conversation.id,
        req.user.id,
        body || null
      );


      const messageId =
        Number(message.lastInsertRowid);


      const insertAttachment = db.prepare(`
        INSERT INTO expert_conversation_attachments (
          conversation_id,
          message_id,
          uploader_user_id,
          original_name,
          stored_name,
          file_path,
          mime_type,
          file_size
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);


      for (const file of files) {

        insertAttachment.run(
          conversation.id,
          messageId,
          req.user.id,

          safeOriginalName(
            file.originalname
          ),

          file.filename,

          file.path,

          file.mimetype || null,

          Number(file.size || 0)
        );
      }


      db.prepare(`
        UPDATE expert_conversations
        SET
          updated_at = datetime('now'),

          status =
            CASE
              WHEN status = 'open'
              THEN 'negotiating'
              ELSE status
            END

        WHERE id = ?
      `).run(conversation.id);


      return messageId;
    });


    try {

      const messageId = tx();

      res.status(201).json({
        ok: true,
        messageId,
        uploaded: files.length
      });

    } catch (error) {

      for (const file of files) {
        try { fs.unlinkSync(file.path); } catch (_) {}
      }

      throw error;
    }
  }
);


// =========================================================
// DOWNLOAD ATTACHMENT
// Permission checked before file access
// =========================================================

router.get(
  '/attachments/:attachmentId/download',
  requireAuth,
  (req, res) => {

    const attachment = db.prepare(`
      SELECT *
      FROM expert_conversation_attachments
      WHERE id = ?
    `).get(req.params.attachmentId);


    if (!attachment) {

      return res.status(404).json({
        error: 'attachment_not_found'
      });
    }


    const conversation =
      conversationById(
        attachment.conversation_id
      );


    if (!canAccessConversation(req.user, conversation)) {

      return res.status(403).json({
        error: 'forbidden'
      });
    }


    if (!fs.existsSync(attachment.file_path)) {

      return res.status(404).json({
        error: 'file_missing'
      });
    }


    res.download(
      attachment.file_path,
      attachment.original_name
    );
  }
);


// =========================================================
// CHANGE CONVERSATION STATUS
// participant or admin
// =========================================================

router.patch(
  '/conversations/:id/status',
  requireAuth,
  express.json(),
  (req, res) => {

    const conversation =
      assertConversationAccess(req, res);

    if (!conversation) return;


    const status =
      String(req.body?.status || '');


    const allowed =
      new Set([
        'open',
        'negotiating',
        'agreed',
        'closed'
      ]);


    if (!allowed.has(status)) {

      return res.status(400).json({
        error: 'invalid_status'
      });
    }

    // ORBIT_CONVERSATION_STATUS_RULES_V1 (review M-g): participants follow fixed steps;
    // only the expert marks an agreement; a closed conversation is reopened only by an admin.
    if (req.user.role !== 'admin') {
      const isExpert = Number(conversation.expert_user_id) === Number(req.user.id);
      const steps = {
        open: ['negotiating', 'closed'],
        negotiating: ['open', 'agreed', 'closed'],
        agreed: ['closed'],
        closed: []
      };
      const from = String(conversation.status || 'open');
      if (!(steps[from] || []).includes(status) || (status === 'agreed' && !isExpert)) {
        return res.status(409).json({ error: 'status_change_not_allowed', message: 'لا يمكن تغيير حالة المحادثة بهذه الطريقة' });
      }
    }


    db.prepare(`
      UPDATE expert_conversations
      SET
        status = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      status,
      conversation.id
    );


    res.json({
      ok: true
    });
  }
);


// =========================================================
// ADMIN — MONITOR ALL CONVERSATIONS
// =========================================================

router.get(
  '/admin/conversations',
  requireAuth,
  requireAdmin,
  (req, res) => {

    const rows = db.prepare(`
      SELECT
        c.*,

        client.email AS client_email,
        client.first_name AS client_first_name,
        client.last_name AS client_last_name,

        expert.email AS expert_email,
        expert.first_name AS expert_first_name,
        expert.last_name AS expert_last_name,

        (
          SELECT COUNT(*)
          FROM expert_conversation_messages m
          WHERE m.conversation_id = c.id
        ) AS message_count,

        (
          SELECT COUNT(*)
          FROM expert_conversation_attachments a
          WHERE a.conversation_id = c.id
        ) AS attachment_count

      FROM expert_conversations c

      LEFT JOIN users client
        ON client.id = c.client_user_id

      LEFT JOIN users expert
        ON expert.id = c.expert_user_id

      ORDER BY c.updated_at DESC
    `).all();


    res.json({
      conversations: rows
    });
  }
);


router.get(
  '/admin/conversations/:id',
  requireAuth,
  requireAdmin,
  (req, res) => {

    const conversation =
      conversationById(req.params.id);


    if (!conversation) {

      return res.status(404).json({
        error: 'conversation_not_found'
      });
    }


    const messages = db.prepare(`
      SELECT
        m.*,
        u.email,
        u.first_name,
        u.last_name,
        u.role

      FROM expert_conversation_messages m

      LEFT JOIN users u
        ON u.id = m.sender_user_id

      WHERE m.conversation_id = ?

      ORDER BY m.id ASC
    `).all(conversation.id);


    const attachments = db.prepare(`
      SELECT
        id,
        conversation_id,
        message_id,
        uploader_user_id,
        original_name,
        mime_type,
        file_size,
        created_at

      FROM expert_conversation_attachments

      WHERE conversation_id = ?

      ORDER BY id ASC
    `).all(conversation.id);


    res.json({
      conversation,
      messages,
      attachments
    });
  }
);


// =========================================================
// MULTER ERROR HANDLER
// =========================================================

router.use((err, req, res, next) => {

  if (
    err instanceof multer.MulterError
  ) {

    return res.status(400).json({
      error: 'upload_error',
      message:
        err.code === 'LIMIT_FILE_SIZE'
          ? 'حجم الملف أكبر من الحد المسموح'
          : 'تعذر رفع الملف'
    });
  }


  if (
    err &&
    err.message === 'file_type_not_allowed'
  ) {

    return res.status(400).json({
      error: 'file_type_not_allowed',
      message: 'نوع الملف غير مسموح'
    });
  }


  next(err);
});


module.exports = router;
