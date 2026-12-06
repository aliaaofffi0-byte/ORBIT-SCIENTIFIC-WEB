'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const exec = promisify(execFile);

const TYPES = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv'
};

const MAX_FILE = 30 * 1024 * 1024;
const MAX_FILES = 20;
const MAX_ENTRIES = 2000;
const MAX_EXPANDED = 100 * 1024 * 1024;
const MAX_RATIO = 100;

function filesOf(req) {
  return [...(req.files || []), ...(req.file ? [req.file] : [])];
}

async function removeUploads(req) {
  await Promise.all(filesOf(req).map(f =>
    fs.promises.unlink(f.path).catch(() => {})
  ));
}

function trackUploads(req, res, next) {
  let cleanup;
  const remove = () => {
    if (!req.uploadsPersisted && !cleanup) cleanup = removeUploads(req);
    return cleanup;
  };
  res.once('finish', () => { void remove(); });
  res.once('close', () => {
    if (!res.writableFinished) void remove();
  });
  next();
}

async function inspectZip(file, ext) {
  const script = String.raw`
import json, sys, zipfile, stat
p, ext = sys.argv[1], sys.argv[2]
max_entries, max_expanded, max_ratio = map(int, sys.argv[3:6])
try:
    with zipfile.ZipFile(p) as z:
        infos = z.infolist()
        if not infos or len(infos) > max_entries:
            raise ValueError("archive_entry_limit")
        total = 0
        for i in infos:
            name = i.filename.replace("\\", "/")
            parts = name.split("/")
            if (name.startswith("/") or "\x00" in name or any(x == ".." for x in parts) or (len(name) >= 2 and name[1] == ":")):
                raise ValueError("archive_path_invalid")
            if i.flag_bits & 1:
                raise ValueError("archive_encrypted")
            mode = (i.external_attr >> 16) & 0xffff
            if stat.S_ISLNK(mode):
                raise ValueError("archive_symlink")
            total += i.file_size
            if total > max_expanded:
                raise ValueError("archive_expanded_limit")
            if i.file_size and (i.compress_size == 0 or i.file_size / i.compress_size > max_ratio):
                raise ValueError("archive_ratio_limit")
        names = {i.filename for i in infos}
        if ext == ".docx" and not {"[Content_Types].xml", "word/document.xml"} <= names:
            raise ValueError("invalid_docx_structure")
        if ext == ".xlsx" and not {"[Content_Types].xml", "xl/workbook.xml"} <= names:
            raise ValueError("invalid_xlsx_structure")
        bad_entry = z.testzip()
        if bad_entry is not None:
            raise ValueError("archive_crc_invalid")
        print(json.dumps({"entries":len(infos),"expanded":total}))
except Exception as e:
    print(str(e), file=sys.stderr)
    sys.exit(2)
`;
  try {
    await exec('python3', ['-c', script, file.path, ext, String(MAX_ENTRIES), String(MAX_EXPANDED), String(MAX_RATIO)], {
      timeout: 10000,
      maxBuffer: 1024 * 1024
    });
  } catch (e) {
    const allowed = [
      'archive_entry_limit', 'archive_path_invalid', 'archive_encrypted',
      'archive_symlink', 'archive_expanded_limit', 'archive_ratio_limit',
      'invalid_docx_structure', 'invalid_xlsx_structure',
      'archive_crc_invalid'
    ];
    const detail = String(e.stderr || '').trim().split(/\r?\n/).pop();
    const code = allowed.includes(detail) ? detail : 'archive_invalid';
    throw new Error(code);
  }
}


async function inspectPdf(file) {
  let task;

  try {
    const { getDocument } =
      await import('pdfjs-dist/legacy/build/pdf.mjs');

    const data = new Uint8Array(
      await fs.promises.readFile(file.path)
    );

    task = getDocument({
      data,
      isEvalSupported: false,
      stopAtErrors: true
    });

    const pdf = await task.promise;

    if (!pdf.numPages || pdf.numPages > 500)
      throw new Error('pdf_page_limit');

    if (await pdf.hasJSActions())
      throw new Error('pdf_active_content');

    const attachments = await pdf.getAttachments();

    if (attachments && (attachments instanceof Map ? attachments.size : Object.keys(attachments).length) > 0)
      throw new Error('pdf_embedded_files');

    const extracted = [];
    let totalChars = 0;

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();

      const text = content.items
        .map(item => typeof item.str === 'string' ? item.str : '')
        .join('');

      totalChars += text.length;

      if (totalChars > 5 * 1024 * 1024)
        throw new Error('pdf_text_limit');

      extracted.push(text);
    }

    const normalized = extracted.join('').replace(/\s+/g, '');
    const eicar =
      String.raw`X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`;

    if (normalized.includes(eicar))
      throw new Error('malware_detected');

  } catch (error) {
    const allowed = [
      'pdf_page_limit',
      'pdf_active_content',
      'pdf_embedded_files',
      'pdf_text_limit',
      'malware_detected'
    ];

    if (allowed.includes(error.message))
      throw Object.assign(error, { status: 422 });

    throw Object.assign(
      new Error('invalid_pdf_structure'),
      { status: 422 }
    );
  } finally {
    if (task) await task.destroy().catch(() => {});
  }
}

async function validateFile(file) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!TYPES[ext] || TYPES[ext] !== file.mimetype)
    throw Object.assign(new Error('file_type_mismatch'), { status: 415 });

  const st = await fs.promises.stat(file.path);
  if (!st.isFile() || st.size < 1 || st.size > MAX_FILE)
    throw new Error('file_size_invalid');

  const fd = await fs.promises.open(file.path, 'r');
  const head = Buffer.alloc(16);
  let n;
  try { ({ bytesRead: n } = await fd.read(head, 0, 16, 0)); }
  finally { await fd.close(); }
  const b = head.subarray(0, n);

  if (ext === '.pdf') {
    if (b.subarray(0, 5).toString() !== '%PDF-')
      throw new Error('invalid_pdf_signature');

    await inspectPdf(file);
  }
  if (['.jpg', '.jpeg'].includes(ext) &&
      !(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff))
    throw new Error('invalid_jpeg_signature');
  if (ext === '.png' &&
      !b.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    throw new Error('invalid_png_signature');
  if (ext === '.png' &&
      !require('./pngIntegrity').safePngFile(file.path))
    throw Object.assign(
      new Error('invalid_png_structure'),
      {status:422}
    );

  if (ext === '.webp' &&
      !(b.subarray(0, 4).toString() === 'RIFF' &&
        b.subarray(8, 12).toString() === 'WEBP'))
    throw new Error('invalid_webp_signature');

  if (['.zip', '.docx', '.xlsx'].includes(ext)) {
    if (!(b[0] === 0x50 && b[1] === 0x4b))
      throw new Error('invalid_zip_signature');
    await inspectZip(file, ext);
  }

  if (ext === '.csv') {
    const data = await fs.promises.readFile(file.path);
    if (!data.length || data.includes(0))
      throw new Error('invalid_csv_content');
    let decoded;
    try { decoded = new TextDecoder('utf-8', { fatal: true }).decode(data); }
    catch { throw new Error('invalid_csv_encoding'); }
    if (/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(decoded))
      throw new Error('invalid_csv_content');
  }
}

async function validateUploads(req, res, next) {
  try {
    const files = filesOf(req);
    if (files.length > MAX_FILES) throw new Error('file_count_invalid');
    for (const file of files) await validateFile(file);
    next();
  } catch (e) {
    await removeUploads(req);
    res.status(e.status || 422).json({ error: e.message || 'invalid_file' });
  }
}

async function scanUploads(req, res, next) {
  try {
    for (const file of filesOf(req)) {
      let result;
      try {
        result = await exec('clamdscan', ['--no-summary', '--fdpass', file.path], {
          timeout: 30000,
          maxBuffer: 1024 * 1024
        });
      } catch (e) {
        if (e.code === 1 && /FOUND/i.test(String(e.stdout) + String(e.stderr)))
          throw Object.assign(new Error('malware_detected'), { status: 422 });
        throw Object.assign(new Error('virus_scan_unavailable'), { status: 503 });
      }
      if (/FOUND/i.test(String(result.stdout) + String(result.stderr)))
        throw Object.assign(new Error('malware_detected'), { status: 422 });
    }
    next();
  } catch (e) {
    await removeUploads(req);
    res.status(e.status || 503).json({ error: e.message || 'virus_scan_unavailable' });
  }
}


async function openSafeDownloadFile(root, storedName) {
  if (typeof storedName !== 'string' || !storedName ||
      path.basename(storedName) !== storedName ||
      storedName === '.' || storedName === '..') {
    throw new Error('invalid_file_path');
  }

  const base = await fs.promises.realpath(root);
  const target = path.join(base, storedName);
  const flags = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;

  let handle;
  try {
    handle = await fs.promises.open(target, flags);
    const info = await handle.stat();

    if (!info.isFile()) throw new Error('not_a_file');

    return { handle, info };
  } catch (error) {
    if (handle) await handle.close().catch(() => {});
    throw error;
  }
}

module.exports = {
  trackUploads,
  validateUploads,
  scanUploads,
  openSafeDownloadFile,
  removeUploads
};
