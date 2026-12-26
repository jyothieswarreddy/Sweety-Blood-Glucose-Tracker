const jwt = require('jsonwebtoken');

/**
 * Protects private routes by validating the Authorization Bearer JWT.
 * On success, attaches the verified user identity to req.user so downstream
 * controllers never have to trust user_id values sent by the client.
 */
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Authentication required. Please provide a Bearer token.',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      message: 'Authentication token is missing.',
    });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    console.error('Auth middleware error: JWT_SECRET is not configured.');
    return res.status(500).json({
      message: 'Server authentication configuration error.',
    });
  }

  try {
    const decoded = jwt.verify(token, jwtSecret);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
    };
    return next();
  } catch (err) {
    // Distinguish expiration for clearer UX without exposing token contents.
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({
        message: 'Authentication token has expired.',
      });
    }
    return res.status(401).json({
      message: 'Invalid authentication token.',
    });
  }
}

module.exports = authMiddleware;
