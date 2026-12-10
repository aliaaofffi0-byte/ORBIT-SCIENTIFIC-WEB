// ORBIT_ASYNC_ERRORS_V1
// Express 4 does not catch a rejected promise from an async route handler.
// Without this, one bad request (for example a malformed id that throws inside
// an async handler) becomes an unhandled rejection and stops the whole server.
// This makes every handler's rejection go to next(err), i.e. the central
// error handler, which answers 500 and keeps the server running.
const Layer = require('express/lib/router/layer');

if (!Layer.prototype.__orbitAsyncPatched) {
  Layer.prototype.handle_request = function handle(req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return next(); // error-handling middleware is not a request handler
    try {
      const out = fn(req, res, next);
      if (out && typeof out.then === 'function' && typeof out.catch === 'function') {
        out.catch((err) => next(err || new Error('async_handler_rejected')));
      }
    } catch (err) {
      next(err);
    }
  };
  Layer.prototype.__orbitAsyncPatched = true;
}

// Last line of defence: log, never let a stray rejection stop the server.
if (!process.__orbitProcessHandlers) {
  process.on('unhandledRejection', (reason) => {
    console.error('[unhandledRejection]', reason && reason.stack ? reason.stack : reason);
  });
  process.__orbitProcessHandlers = true;
}

module.exports = {};
