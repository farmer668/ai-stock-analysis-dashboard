import { useEffect, useMemo, useState } from 'react';
import './App.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

function formatNumber(value, digits = 2) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 'N/A';
  }

  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

function formatPercent(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 'N/A';
  }

  return `${value >= 0 ? '+' : ''}${formatNumber(value)}%`;
}

function formatDate(value) {
  if (!value) {
    return 'N/A';
  }

  return new Date(value).toLocaleString();
}

async function readApiError(response) {
  try {
    const payload = await response.json();
    return payload.details || payload.error || `Request failed with status ${response.status}`;
  } catch (error) {
    return `Request failed with status ${response.status}`;
  }
}

async function fetchJson(path, options) {
  const response = await fetch(`${API_BASE_URL}${path}`, options);

  if (!response.ok) {
    throw new Error(await readApiError(response));
  }

  return response.json();
}

function ResultMetric({ label, value }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Badge({ value }) {
  return <span className={`badge badge-${String(value).toLowerCase()}`}>{value}</span>;
}

function App() {
  const [symbol, setSymbol] = useState('AAPL');
  const [currentResult, setCurrentResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const [error, setError] = useState('');

  const normalizedSymbol = useMemo(() => symbol.trim().toUpperCase(), [symbol]);

  async function loadHistory() {
    setIsHistoryLoading(true);

    try {
      const payload = await fetchJson('/api/analyses');
      setHistory(Array.isArray(payload) ? payload : payload.analyses || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsHistoryLoading(false);
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  async function handleAnalyze(event) {
    event.preventDefault();
    setError('');

    if (!normalizedSymbol) {
      setError('Please enter a stock symbol.');
      return;
    }

    setIsAnalyzing(true);

    try {
      const result = await fetchJson('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ symbol: normalizedSymbol }),
      });

      setCurrentResult(result);
      await loadHistory();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsAnalyzing(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="page-header">
        <p className="eyebrow">Interview Project</p>
        <h1>AI Stock Analysis Dashboard</h1>
      </header>

      <section className="panel input-panel" aria-labelledby="input-title">
        <div>
          <h2 id="input-title">Analyze Stock</h2>
          <p>Enter a US stock symbol and run a real LLM-backed analysis.</p>
        </div>

        <form className="symbol-form" onSubmit={handleAnalyze}>
          <input
            aria-label="Stock symbol"
            placeholder="AAPL"
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
          />
          <button type="submit" disabled={isAnalyzing}>
            {isAnalyzing ? 'Analyzing...' : 'Analyze'}
          </button>
        </form>

        {error ? <div className="error-box">{error}</div> : null}
      </section>

      <section className="panel" aria-labelledby="result-title">
        <div className="section-heading">
          <h2 id="result-title">Current Analysis</h2>
        </div>

        {currentResult ? (
          <div className="result-layout">
            <div className="result-card">
              <div className="result-title-row">
                <h3>{currentResult.symbol}</h3>
                <div className="badge-row">
                  <Badge value={currentResult.analysis.sentiment} />
                  <Badge value={currentResult.analysis.risk_level} />
                </div>
              </div>

              <div className="metrics-grid">
                <ResultMetric label="Price" value={`$${formatNumber(currentResult.quote.price)}`} />
                <ResultMetric label="Change" value={formatNumber(currentResult.quote.change)} />
                <ResultMetric
                  label="Change %"
                  value={formatPercent(currentResult.quote.change_percent)}
                />
              </div>

              <p className="summary">{currentResult.analysis.summary}</p>
            </div>
          </div>
        ) : (
          <p className="empty-state">No analysis yet. Run an analysis to see the result here.</p>
        )}
      </section>

      <section className="panel" aria-labelledby="history-title">
        <div className="section-heading">
          <h2 id="history-title">History</h2>
          {isHistoryLoading ? <span className="muted">Loading...</span> : null}
        </div>

        {history.length ? (
          <div className="history-list">
            {history.map((item) => (
              <article className="history-item" key={item.id}>
                <div className="history-topline">
                  <strong>{item.symbol}</strong>
                  <span>{formatDate(item.created_at)}</span>
                </div>
                <div className="history-meta">
                  <span>${formatNumber(Number(item.price))}</span>
                  <span>{formatPercent(Number(item.change_percent))}</span>
                  <Badge value={item.sentiment} />
                  <Badge value={item.risk_level} />
                </div>
                <p>{item.summary}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="empty-state">No history yet.</p>
        )}
      </section>
    </main>
  );
}

export default App;
