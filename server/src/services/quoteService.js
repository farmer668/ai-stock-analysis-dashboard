import { Agent, fetch as undiciFetch } from 'undici';

const STOOQ_HISTORY_BASE_URL = 'https://stooq.com/q/d/';
const STOOQ_QUOTE_BASE_URL = 'https://stooq.com/q/l/';
const directDispatcher = new Agent();

class QuoteError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.name = 'QuoteError';
    this.statusCode = statusCode;
  }
}

function toNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function round(value, digits = 4) {
  if (value === null) {
    return null;
  }

  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeSymbol(symbol) {
  return symbol.trim().toUpperCase();
}

function buildStooqSymbol(symbol) {
  return `${normalizeSymbol(symbol).toLowerCase()}.us`;
}

function decodeHtml(value) {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripHtml(value) {
  return decodeHtml(value.replace(/<[^>]*>/g, '').trim());
}

function parseVolume(value) {
  return toNumber(value.replace(/,/g, ''));
}

function parseStooqDate(value) {
  const parsedDate = new Date(`${value} UTC`);

  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }

  return parsedDate.toISOString().slice(0, 10);
}

function parseStooqHistoryHtml(html) {
  const tableMatch = html.match(/<table[^>]*class=fth1[^>]*>[\s\S]*?<\/table>/i);

  if (!tableMatch || html.toLowerCase().includes('no data')) {
    throw new QuoteError('Stock symbol was not found or has no quote data.', 404);
  }

  const rowMatches = [...tableMatch[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const rows = rowMatches
    .map((rowMatch) => [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => stripHtml(cell[1])))
    .filter((cells) => cells.length >= 9)
    .map((cells) => ({
      date: parseStooqDate(cells[1]),
      open: toNumber(cells[2]),
      high: toNumber(cells[3]),
      low: toNumber(cells[4]),
      close: toNumber(cells[5]),
      volume: parseVolume(cells[8]),
    }))
    .filter((row) => row.date && row.close !== null);

  if (rows.length < 2) {
    throw new QuoteError('Stock symbol does not have enough valid quote data.', 404);
  }

  rows.sort((a, b) => a.date.localeCompare(b.date));

  return {
    latest: rows.at(-1),
    previous: rows.at(-2),
  };
}

function parseCsvRow(headers, line) {
  const values = line.split(',').map((value) => value.trim());
  const row = {};

  headers.forEach((header, index) => {
    row[header.toLowerCase()] = values[index] ?? '';
  });

  return {
    date: row.date,
    open: toNumber(row.open),
    high: toNumber(row.high),
    low: toNumber(row.low),
    close: toNumber(row.close),
    volume: parseVolume(row.volume ?? ''),
    previousClose: toNumber(row.prev),
  };
}

function parseStooqQuoteCsv(csv) {
  const trimmedCsv = csv.trim();

  if (!trimmedCsv || trimmedCsv.toLowerCase().includes('no data')) {
    throw new QuoteError('Stock symbol was not found or has no quote data.', 404);
  }

  const lines = trimmedCsv.split(/\r?\n/).filter(Boolean);

  if (lines.length < 2) {
    throw new QuoteError('Stooq returned empty quote data.', 404);
  }

  const headers = lines[0].split(',').map((header) => header.trim());
  const latest = parseCsvRow(headers, lines.at(-1));

  if (!latest.date || latest.date === 'N/D' || latest.close === null || latest.previousClose === null) {
    throw new QuoteError('Stock symbol was not found or has no valid quote data.', 404);
  }

  return {
    latest,
    previous: {
      date: null,
      close: latest.previousClose,
    },
  };
}

async function fetchStooqText(url, accept) {
  let response;

  try {
    response = await undiciFetch(url, {
      dispatcher: directDispatcher,
      headers: {
        Accept: accept,
        'User-Agent': 'stock-analysis-demo/0.1',
      },
    });
  } catch (error) {
    throw new QuoteError('Failed to request Stooq quote data.', 502);
  }

  if (!response.ok) {
    throw new QuoteError('Stooq quote data request failed.', 502);
  }

  try {
    return await response.text();
  } catch (error) {
    throw new QuoteError('Failed to read Stooq quote data.', 502);
  }
}

async function fetchStooqQuoteFallback(stooqSymbol) {
  const url = `${STOOQ_QUOTE_BASE_URL}?s=${encodeURIComponent(
    stooqSymbol,
  )}&f=sd2t2ohlcvp&h&e=csv`;
  const csv = await fetchStooqText(url, 'text/csv');

  return parseStooqQuoteCsv(csv);
}

async function fetchStockQuote(symbol) {
  const normalizedSymbol = normalizeSymbol(symbol);
  const stooqSymbol = buildStooqSymbol(normalizedSymbol);
  const url = `${STOOQ_HISTORY_BASE_URL}?s=${encodeURIComponent(
    stooqSymbol,
  )}&i=d`;

  const html = await fetchStooqText(url, 'text/html');
  let quoteRows;

  try {
    quoteRows = parseStooqHistoryHtml(html);
  } catch (error) {
    if (!(error instanceof QuoteError) || error.statusCode !== 404) {
      throw error;
    }

    quoteRows = await fetchStooqQuoteFallback(stooqSymbol);
  }

  const { latest, previous } = quoteRows;
  const change = latest.close - previous.close;
  const changePercent = previous.close === 0 ? null : (change / previous.close) * 100;

  return {
    symbol: normalizedSymbol,
    price: latest.close,
    change: round(change),
    change_percent: round(changePercent),
    raw_quote: {
      source: 'stooq',
      latest: {
        date: latest.date,
        open: latest.open,
        high: latest.high,
        low: latest.low,
        close: latest.close,
        volume: latest.volume,
      },
      previous: {
        date: previous.date,
        close: previous.close,
      },
    },
  };
}

export { fetchStockQuote, QuoteError, normalizeSymbol };
