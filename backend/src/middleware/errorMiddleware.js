const logger = require('../utils/logger');

const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Not found - ${req.originalUrl.split('?')[0]}`));
};

// Consistent error shape: { success: false, message }
const errorHandler = (err, req, res, _next) => {
  let statusCode = err.statusCode || (res.statusCode && res.statusCode >= 400 ? res.statusCode : 500);
  let message = err.message || 'Server error';

  if (err.name === 'CastError') { statusCode = 400; message = 'Invalid identifier'; }
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors || {})[0]?.message || 'Invalid data';
  }
  if (err.code === 11000) { statusCode = 409; message = 'This record already exists'; }
  if (err.type === 'entity.parse.failed') { statusCode = 400; message = 'Invalid JSON body'; }
  if (err.type === 'entity.too.large') { statusCode = 413; message = 'Request body too large'; }

  if (statusCode >= 500) {
    logger.error('Unhandled server error', { path: req.originalUrl.split('?')[0], method: req.method, error: err.message, stack: err.stack });
    if (process.env.NODE_ENV !== 'development') message = 'Something went wrong on our side. Please try again.';
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(err.code && typeof err.code === 'string' ? { code: err.code } : {}),
    ...(process.env.NODE_ENV === 'development' ? { stack: err.stack } : {}),
  });
};

module.exports = { errorHandler, notFound };
