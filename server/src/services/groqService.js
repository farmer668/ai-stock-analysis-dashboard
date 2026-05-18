import { AnalysisValidationError, validateAnalysis } from '../utils/validateAnalysis.js';

const GROQ_CHAT_COMPLETIONS_URL = 'https://api.groq.com/openai/v1/chat/completions';

class LlmError extends Error {
  constructor(message, statusCode = 502, details = null, cause = null, metadata = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'LlmError';
    this.statusCode = statusCode;
    this.details = details;
    this.metadata = metadata;
  }
}

function requireGroqConfig() {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL;

  if (!apiKey) {
    throw new LlmError(
      'Invalid LLM API key',
      401,
      'GROQ_API_KEY is missing or invalid.',
    );
  }

  if (!model) {
    throw new LlmError('LLM configuration error', 500, 'GROQ_MODEL is missing.');
  }

  return { apiKey, model };
}

function buildGroqMessages(symbol, quote) {
  return [
    {
      role: 'system',
      content:
        'You are a financial analysis assistant. You must return ONLY valid JSON. Do not include markdown. Do not include code fences. Do not include explanations. Do not include any text before or after the JSON.',
    },
    {
      role: 'user',
      content: `Analyze the following stock quote data and return ONLY valid JSON with exactly this shape:
{
  "summary": "string",
  "sentiment": "Bullish",
  "risk_level": "Low"
}

Rules:
- summary must be a plain string, not an object, not null, not an array.
- sentiment must be exactly one of: Bullish, Neutral, Bearish.
- risk_level must be exactly one of: Low, Medium, High.
- Do not include markdown.
- Do not include code fences.
- Do not include explanations.
- Do not include any text before or after the JSON.

Stock symbol: ${symbol}

Quote data:
${JSON.stringify(
        quote,
        null,
        2,
      )}`,
    },
  ];
}

function cleanJsonText(text) {
  const trimmed = text.trim();
  const fencedJsonMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);

  if (fencedJsonMatch) {
    return fencedJsonMatch[1].trim();
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');

  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return trimmed;
}

function parseAnalysisJson(text) {
  try {
    return JSON.parse(cleanJsonText(text));
  } catch (error) {
    throw new LlmError(
      'LLM returned invalid JSON',
      502,
      'The model response could not be parsed as JSON.',
      error,
      {
        raw_preview: text.slice(0, 300),
      },
    );
  }
}

function validateLlmAnalysis(analysis) {
  try {
    return validateAnalysis(analysis);
  } catch (error) {
    if (error instanceof AnalysisValidationError) {
      throw new LlmError(
        'LLM returned invalid analysis schema',
        502,
        'summary must be a string, sentiment must be Bullish/Neutral/Bearish, risk_level must be Low/Medium/High',
        error,
        {
          raw_analysis: analysis,
        },
      );
    }

    throw error;
  }
}

async function readResponseBody(response) {
  try {
    return await response.text();
  } catch (error) {
    return '[Unable to read Groq response body]';
  }
}

async function requestGroqAnalysis(symbol, quote) {
  const { apiKey, model } = requireGroqConfig();

  let response;

  try {
    response = await fetch(GROQ_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: buildGroqMessages(symbol, quote),
        temperature: 0,
        response_format: {
          type: 'json_object',
        },
      }),
    });
  } catch (error) {
    console.error('Groq request failed:', error);
    throw new LlmError(
      'Groq request failed',
      502,
      error?.message || 'Failed to request Groq API.',
      error,
    );
  }

  if (!response.ok) {
    const responseBody = await readResponseBody(response);

    console.error('Groq response status:', response.status);
    console.error('Groq response statusText:', response.statusText);
    console.error('Groq response body:', responseBody);

    if (response.status === 401) {
      throw new LlmError(
        'Invalid LLM API key',
        401,
        'GROQ_API_KEY is missing or invalid.',
      );
    }

    if (response.status === 429) {
      throw new LlmError(
        'LLM quota exceeded',
        429,
        'The Groq API free-tier quota or rate limit was exceeded.',
      );
    }

    throw new LlmError(
      'Groq request failed',
      response.status,
      responseBody || response.statusText || 'Groq API returned an error.',
    );
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;

  if (!content || typeof content !== 'string') {
    throw new LlmError(
      'LLM returned invalid JSON',
      502,
      'The model response could not be parsed as JSON.',
    );
  }

  console.log('Raw LLM content:', content);

  return validateLlmAnalysis(parseAnalysisJson(content));
}

async function analyzeStockQuote(symbol, quote) {
  return requestGroqAnalysis(symbol, quote);
}

export { analyzeStockQuote, LlmError };
