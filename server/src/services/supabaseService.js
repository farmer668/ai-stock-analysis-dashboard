import { createClient } from '@supabase/supabase-js';

const STOCK_ANALYSES_TABLE = 'stock_analyses';

class SupabaseConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SupabaseConfigError';
    this.statusCode = 500;
  }
}

class SupabaseServiceError extends Error {
  constructor(message, cause = null) {
    super(message, cause ? { cause } : undefined);
    this.name = 'SupabaseServiceError';
    this.statusCode = 500;
  }
}

function requireSupabaseConfig() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new SupabaseConfigError('SUPABASE_URL is missing.');
  }

  if (!serviceRoleKey) {
    throw new SupabaseConfigError('SUPABASE_SERVICE_ROLE_KEY is missing.');
  }

  return { supabaseUrl, serviceRoleKey };
}

function createSupabaseClient() {
  const { supabaseUrl, serviceRoleKey } = requireSupabaseConfig();

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

async function saveStockAnalysis(quote, analysis) {
  const supabase = createSupabaseClient();
  const row = {
    symbol: quote.symbol,
    price: quote.price,
    change: quote.change,
    change_percent: quote.change_percent,
    summary: analysis.summary,
    sentiment: analysis.sentiment,
    risk_level: analysis.risk_level,
    raw_quote: quote.raw_quote,
  };

  const { error } = await supabase.from(STOCK_ANALYSES_TABLE).insert(row);

  if (error) {
    console.error('Supabase insert failed:', error.message);
    throw new SupabaseServiceError('Failed to save analysis to Supabase.', error);
  }
}

async function listRecentAnalyses() {
  const supabase = createSupabaseClient();
  const { data, error } = await supabase
    .from(STOCK_ANALYSES_TABLE)
    .select(
      'id, symbol, price, change, change_percent, summary, sentiment, risk_level, raw_quote, created_at',
    )
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.error('Supabase query failed:', error.message);
    throw new SupabaseServiceError('Failed to fetch analysis history from Supabase.', error);
  }

  return data;
}

export {
  listRecentAnalyses,
  saveStockAnalysis,
  SupabaseConfigError,
  SupabaseServiceError,
};
