const SENTIMENT_VALUES = ['Bullish', 'Neutral', 'Bearish'];
const RISK_LEVEL_VALUES = ['Low', 'Medium', 'High'];

class AnalysisValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AnalysisValidationError';
    this.statusCode = 502;
  }
}

function validateAnalysis(analysis) {
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) {
    throw new AnalysisValidationError('LLM returned invalid analysis schema.');
  }

  if (typeof analysis.summary !== 'string') {
    throw new AnalysisValidationError('LLM returned invalid summary.');
  }

  if (!SENTIMENT_VALUES.includes(analysis.sentiment)) {
    throw new AnalysisValidationError('LLM returned invalid sentiment.');
  }

  if (!RISK_LEVEL_VALUES.includes(analysis.risk_level)) {
    throw new AnalysisValidationError('LLM returned invalid risk_level.');
  }

  return {
    summary: analysis.summary,
    sentiment: analysis.sentiment,
    risk_level: analysis.risk_level,
  };
}

export { AnalysisValidationError, validateAnalysis };
