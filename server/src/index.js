import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import { proxyConfig } from './config/proxy.js';
import { analyzeStockQuote, LlmError } from './services/groqService.js';
import { fetchStockQuote, QuoteError, normalizeSymbol } from './services/quoteService.js';
import {
  listRecentAnalyses,
  saveStockAnalysis,
  SupabaseConfigError,
  SupabaseServiceError,
} from './services/supabaseService.js';
import { AnalysisValidationError } from './utils/validateAnalysis.js';

const app = express();
const PORT = process.env.PORT || 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const allowedOrigins = process.env.CLIENT_ORIGIN
  ? [CLIENT_ORIGIN]
  : [CLIENT_ORIGIN, 'http://127.0.0.1:5173'];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'));
    },
  }),
);
app.use(express.json());

app.use((req, res, next) => {
  console.log(`[REQUEST] ${req.method} ${req.originalUrl} origin=${req.headers.origin || 'none'}`);
  next();
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/quote', (req, res) => {
  res.status(400).json({ error: 'Stock symbol is required.' });
});

app.get('/api/quote/:symbol', async (req, res, next) => {
  const symbol = normalizeSymbol(req.params.symbol ?? '');
  console.log('[QUOTE] requested symbol:', symbol);

  if (!symbol) {
    return res.status(400).json({ error: 'Stock symbol is required.' });
  }

  try {
    const quote = await fetchStockQuote(symbol);
    return res.json(quote);
  } catch (error) {
    return next(error);
  }
});

app.post('/api/analyze', async (req, res, next) => {
  const requestSymbol = req.body?.symbol;
  const symbol = typeof requestSymbol === 'string' ? normalizeSymbol(requestSymbol) : '';

  if (!symbol) {
    return res.status(400).json({ error: 'Stock symbol is required.' });
  }

  try {
    const quote = await fetchStockQuote(symbol);
    const analysis = await analyzeStockQuote(symbol, quote);
    await saveStockAnalysis(quote, analysis);

    return res.json({
      symbol,
      quote,
      analysis,
      saved: true,
    });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/analyses', async (req, res, next) => {
  try {
    const analyses = await listRecentAnalyses();
    return res.json(analyses);
  } catch (error) {
    return next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found.' });
});

app.use((error, req, res, next) => {
  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body must be valid JSON.' });
  }

  if (error instanceof QuoteError) {
    if (error.details) {
      return res.status(error.statusCode).json({
        error: error.message,
        details: error.details,
      });
    }

    return res.status(error.statusCode).json({ error: error.message });
  }

  if (
    error instanceof LlmError ||
    error instanceof SupabaseConfigError ||
    error instanceof SupabaseServiceError ||
    error instanceof AnalysisValidationError
  ) {
    if (error.details) {
      const payload = {
        error: error.message,
        details: error.details,
      };

      if (error.metadata?.raw_preview) {
        payload.raw_preview = error.metadata.raw_preview;
      }

      if (error.metadata?.raw_analysis) {
        payload.raw_analysis = error.metadata.raw_analysis;
      }

      return res.status(error.statusCode).json(payload);
    }

    return res.status(error.statusCode).json({ error: error.message });
  }

  console.error(error);
  return res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log(`CLIENT_ORIGIN: ${CLIENT_ORIGIN}`);
  console.log(
    `Proxy environment detected: ${proxyConfig.enabled ? `yes (${proxyConfig.source})` : 'no'}`,
  );
  if (proxyConfig.enabled) {
    console.log(`Proxy dispatcher configured: ${proxyConfig.url}`);
  }
  console.log(`GROQ_MODEL: ${process.env.GROQ_MODEL || '(missing)'}`);
  console.log(`GROQ_API_KEY configured: ${process.env.GROQ_API_KEY ? 'yes' : 'no'}`);
});
