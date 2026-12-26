require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { pool, testConnection } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const glucoseRoutes = require('./routes/glucoseRoutes');
const reportRoutes = require('./routes/reportRoutes');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

app.use('/api/auth', authRoutes);
app.use('/api/readings', glucoseRoutes);
app.use('/api/reports', reportRoutes);

app.get('/api/health', async (_req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS time');
    res.status(200).json({
      status: 'ok',
      service: 'sweety-backend',
      database: 'connected',
      timestamp: result.rows[0].time,
    });
  } catch (err) {
    const code = err.code || 'CONNECTION_ERROR';
    console.error(`Health check database error (${code}).`);
    res.status(503).json({
      status: 'error',
      service: 'sweety-backend',
      database: 'disconnected',
    });
  }
});

// Return JSON instead of Express's default HTML page for unknown API routes.
app.use('/api', (_req, res) => {
  res.status(404).json({
    message: 'API endpoint not found.',
  });
});

// Global error handler: converts malformed JSON body errors to 400 and hides internal details on 500.
app.use((err, _req, res, _next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      message: 'Invalid JSON in request body.',
    });
  }

  console.error(`Unhandled server error (${err.code || err.name || 'INTERNAL_ERROR'}).`);
  return res.status(500).json({
    message: 'An unexpected server error occurred. Please try again later.',
  });
});

async function startServer() {
  await testConnection();

  app.listen(PORT, () => {
    console.log(`Sweety backend running on port ${PORT}`);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = app;
