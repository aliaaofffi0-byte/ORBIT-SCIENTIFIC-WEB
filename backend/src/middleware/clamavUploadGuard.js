const fs = require('fs');

// ORBIT_CLAMAV_UPLOAD_GUARD_V1

function collectFiles(req) {
  const files = [];

  if (req.file) {
    files.push(req.file);
  }

  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    for (const value of Object.values(req.files)) {
      if (Array.isArray(value)) {
        files.push(...value);
      }
    }
  }

  return files.filter(file => file && file.path);
}

function removeFiles(files) {
  for (const file of files) {
    try {
      if (file && file.path && fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
    } catch (_) {}
  }
}

// review M-d: the scan runs in the background (execFile), so one upload never freezes the server.
const { promisify } = require('util');
const execFileAsync = promisify(require('child_process').execFile);
async function scanFile(filePath) {
  try {
    await execFileAsync(
      'clamdscan',
      [
        '--no-summary',
        '--fdpass',
        filePath
      ],
      {
        encoding: 'utf8',
        timeout: 30000,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );

    return {
      clean: true,
      infected: false
    };

  } catch (err) {

    const code =
      typeof err.code === 'number' ? err.code
        : typeof err.status === 'number' ? err.status
        : null;

    const output =
      `${err.stdout || ''}\n${err.stderr || ''}`;

    // clamdscan exit code:
    // 0 = clean
    // 1 = virus found
    // 2 = scanner/error condition

    if (code === 1 || /\bFOUND\b/i.test(output)) {
      return {
        clean: false,
        infected: true
      };
    }

    return {
      clean: false,
      infected: false,
      scannerError: true
    };
  }
}

async function clamavUploadGuard(req, res, next) {
  const files = collectFiles(req);

  if (!files.length) {
    return next();
  }

  for (const file of files) {

    const result = await scanFile(file.path);

    if (!result.clean) {

      removeFiles(files);

      if (result.infected) {
        console.warn(
          '[ORBIT SECURITY] Malware upload blocked',
          {
            ip: req.ip,
            userId: req.user?.id || null,
            route: req.originalUrl
          }
        );

        return res.status(400).json({
          error: 'malware_detected',
          message: 'تم رفض الملف لأسباب أمنية.'
        });
      }

      console.error(
        '[ORBIT SECURITY] ClamAV scan failed',
        {
          ip: req.ip,
          userId: req.user?.id || null,
          route: req.originalUrl
        }
      );

      return res.status(503).json({
        error: 'file_security_scan_unavailable',
        message: 'تعذر فحص الملف أمنيًا حاليًا. يرجى المحاولة لاحقًا.'
      });
    }
  }

  next();
}

module.exports = {
  clamavUploadGuard
};
