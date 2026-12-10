const fs = require('fs');

const signatures = {
  'image/jpeg': buffer =>
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff,

  'image/png': buffer =>
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])
    ),

  'image/webp': buffer =>
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
};

function avatarSignatureGuard(req, res, next) {
  const file = req.file;

  if (!file || !file.path) {
    return next();
  }

  try {
    const fd = fs.openSync(file.path, 'r');
    const header = Buffer.alloc(12);
    let bytesRead;

    try {
      bytesRead = fs.readSync(fd, header, 0, 12, 0);
    } finally {
      fs.closeSync(fd);
    }

    const check = signatures[file.mimetype];

    if (!check || !check(header.subarray(0, bytesRead))) {
      try { fs.unlinkSync(file.path); } catch (_) {}

      return res.status(415).json({
        error: 'invalid_avatar_signature',
        message: 'محتوى الصورة لا يطابق نوع الملف المسموح.'
      });
    }

    return next();
  } catch (_) {
    try { fs.unlinkSync(file.path); } catch (_) {}

    return res.status(503).json({
      error: 'avatar_validation_unavailable',
      message: 'تعذر التحقق من الصورة حالياً.'
    });
  }
}

module.exports = { avatarSignatureGuard };
