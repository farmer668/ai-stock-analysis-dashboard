const FINNHUB_QUOTE_URL = 'https://finnhub.io/api/v1/quote';

class QuoteError extends Error {
  constructor(message, statusCode = 500, details = null) {
    super(message);
    this.name = 'QuoteError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

function normalizeSymbol(symbol) {
  return symbol.trim().toUpperCase();
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function requireFinnhubApiKey() {
  const apiKey = process.env.FINNHUB_API_KEY;

  if (!apiKey) {
    throw new QuoteError('FINNHUB_API_KEY is missing.', 500, 'Set FINNHUB_API_KEY in the server environment.');
  }

  return apiKey;
}

function buildFinnhubQuoteUrl(symbol, apiKey) {
  const url = new URL(FINNHUB_QUOTE_URL);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('token', apiKey);

  return url.toString();
}

function validateFinnhubQuote(payload) {
  const price = toNumber(payload?.c);

  if (price === null || price === 0) {
    throw new QuoteError(
      'Stock symbol was not found or has no valid quote data.',
      404,
      'Finnhub returned missing or zero current price.',
    );
  }
}

async function fetchFinnhubQuote(symbol) {
  const apiKey = requireFinnhubApiKey();
  const url = buildFinnhubQuoteUrl(symbol, apiKey);
  const logUrl = buildFinnhubQuoteUrl(symbol, '[redacted]');

  console.log('[FINNHUB] request url:', logUrl);

  let response;

  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'stock-analysis-demo/1.0',
      },
    });
  } catch (error) {
    console.error('[FINNHUB] fetch failed:', {
      message: error.message,
      cause: error.cause,
      stack: error.stack,
    });
    throw new QuoteError(
      'Failed to request Finnhub quote data.',
      502,
      error.message || 'Finnhub fetch failed.',
    );
  }

  console.log('[FINNHUB] status:', response.status);

  let payload;

  try {
    payload = await response.json();
  } catch (error) {
    throw new QuoteError(
      'Failed to request Finnhub quote data.',
      502,
      'Finnhub returned invalid JSON.',
    );
  }

  console.log('[FINNHUB] body preview:', JSON.stringify(payload).slice(0, 300));

  if (!response.ok) {
    throw new QuoteError(
      'Failed to request Finnhub quote data.',
      502,
      payload?.error || `Finnhub returned HTTP ${response.status}.`,
    );
  }

  validateFinnhubQuote(payload);

  return payload;
}

async function fetchStockQuote(symbol) {
  const normalizedSymbol = normalizeSymbol(symbol);
  const quote = await fetchFinnhubQuote(normalizedSymbol);

  return {
    symbol: normalizedSymbol,
    price: quote.c,
    change: quote.d,
    change_percent: quote.dp,
    raw_quote: {
      source: 'finnhub',
      c: quote.c,
      d: quote.d,
      dp: quote.dp,
      h: quote.h,
      l: quote.l,
      o: quote.o,
      pc: quote.pc,
    },
  };
}

export { fetchStockQuote, QuoteError, normalizeSymbol };
