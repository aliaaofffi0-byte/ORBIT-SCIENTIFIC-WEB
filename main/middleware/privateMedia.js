'use strict';

module.exports = function privateMedia(req,res) {
  res.set('Cache-Control','private, no-store');
  return res.status(403).json({
    error:'direct_media_access_denied'
  });
};
