'use strict';
// Ported from the V25 review branch (review H13): rejects PNG files with data hidden
// after IEND, a broken chunk layout or a missing image.

const fs = require('fs');
const signature = Buffer.from([137,80,78,71,13,10,26,10]);

function validPngBoundary(b) {
  if (!Buffer.isBuffer(b)) return false;
  if (b.length < 45) return false;
  if (!b.subarray(0,8).equals(signature)) return false;

  let pos=8, count=0, idat=false;

  while (pos+12 <= b.length) {
    if (++count > 100000) return false;

    const len=b.readUInt32BE(pos);
    const type=b.toString('ascii',pos+4,pos+8);
    const end=pos+12+len;

    if (end>b.length) return false;
    if (!/^[A-Za-z]{4}$/.test(type)) return false;

    if (count===1 && (type!=='IHDR'||len!==13))
      return false;

    if (count>1 && type==='IHDR') return false;

    if (type==='IDAT') idat=true;

    if (type==='IEND') {
      return len===0 && idat && end===b.length;
    }

    pos=end;
  }

  return false;
}

function safePngFile(filePath) {
  try {
    const fd=fs.openSync(
      filePath,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW
    );

    try {
      const stat=fs.fstatSync(fd);
      if (!stat.isFile() || stat.size===0) return false;

      const head=Buffer.alloc(8);
      const n=fs.readSync(fd,head,0,8,0);

      if (n!==8 || !head.equals(signature)) return true;
      if (stat.size>32*1024*1024) return false;

      return validPngBoundary(fs.readFileSync(fd));
    } finally {
      fs.closeSync(fd);
    }
  } catch (_) {
    return false;
  }
}

module.exports={validPngBoundary,safePngFile};
