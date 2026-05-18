# AI Stock Analysis Dashboard

## 项目简介

AI Stock Analysis Dashboard 是一个用于面试展示的全栈股票分析项目。用户输入美股代码后，React 前端请求 Express 后端；后端通过 Finnhub 获取股票行情，再调用 Groq 真实大模型生成 `summary`、`sentiment` 和 `risk_level`。后端会对 LLM 返回内容执行 `JSON.parse` 和字段校验，校验通过后写入 Supabase，最后由前端展示当前分析结果和历史记录。

## 在线访问地址

https://ai-stock-analysis-client.onrender.com/

可以直接打开该 URL 使用，不需要本地启动项目。

## 技术栈

| Layer | Technology |
| --- | --- |
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Stock Quote API | Finnhub API |
| LLM Provider | Groq API |
| Database | Supabase PostgreSQL |
| Deployment | Render |
| Version Control | Git + GitHub |

## 系统流程

User Input Stock Symbol  
→ React Frontend  
→ Express Backend  
→ Finnhub Quote API  
→ Groq LLM Analysis  
→ JSON.parse + Field Validation  
→ Supabase Storage  
→ Frontend Display

## 核心功能

- 输入股票代码
- 获取股票行情
- 调用真实 LLM 分析
- 强制 LLM 返回 JSON
- 后端校验 JSON 字段
- 保存到 Supabase
- 展示历史记录
- Render 在线部署

## Prompt 设计：强制 LLM 返回 JSON

后端调用 LLM 时使用严格 Prompt，要求模型只返回 JSON：

```text
You are a financial analysis assistant.

Analyze the following stock quote data and return ONLY valid JSON.

Do not include markdown.
Do not include explanations.
Do not include code fences.
Do not include any text before or after the JSON.

The JSON schema must be exactly:

{
  "summary": "string",
  "sentiment": "Bullish | Neutral | Bearish",
  "risk_level": "Low | Medium | High"
}

Stock symbol: {{symbol}}

Quote data:
{{quote_json}}

Rules:
- summary should be concise, within 80 words.
- sentiment must be exactly one of: Bullish, Neutral, Bearish.
- risk_level must be exactly one of: Low, Medium, High.
- If data is insufficient, use Neutral sentiment and Medium risk_level.
```

该 Prompt 明确要求模型只返回 JSON，并禁止 markdown、解释文字和代码块，避免后端 `JSON.parse` 失败。同时，Prompt 限制 `sentiment` 只能是 `Bullish` / `Neutral` / `Bearish`，`risk_level` 只能是 `Low` / `Medium` / `High`。

模型输出不能被完全信任，所以后端仍会继续做 `JSON.parse` 和字段校验。

## 后端 JSON 校验逻辑

```js
const allowedSentiments = ["Bullish", "Neutral", "Bearish"];
const allowedRiskLevels = ["Low", "Medium", "High"];

const analysis = JSON.parse(rawContent);

if (typeof analysis.summary !== "string") {
  throw new Error("LLM returned invalid summary.");
}

if (!allowedSentiments.includes(analysis.sentiment)) {
  throw new Error("LLM returned invalid sentiment.");
}

if (!allowedRiskLevels.includes(analysis.risk_level)) {
  throw new Error("LLM returned invalid risk_level.");
}
```

## API 接口

- `GET /health`
- `GET /api/quote/:symbol`
- `POST /api/analyze`
- `GET /api/analyses`

`POST /api/analyze` 返回格式示例：

```json
{
  "symbol": "AAPL",
  "quote": {
    "symbol": "AAPL",
    "price": 297.48,
    "change": -2.75,
    "change_percent": -0.916
  },
  "analysis": {
    "summary": "...",
    "sentiment": "Bearish",
    "risk_level": "Medium"
  },
  "saved": true
}
```

## Supabase 表结构

```sql
create table stock_analyses (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  price numeric,
  change numeric,
  change_percent numeric,
  summary text not null,
  sentiment text not null,
  risk_level text not null,
  raw_quote jsonb,
  created_at timestamp with time zone default now()
);
```

## 环境变量

Server:

```env
PORT=3000
FINNHUB_API_KEY=your_finnhub_api_key
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.1-8b-instant
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_secret_key
CLIENT_ORIGIN=https://ai-stock-analysis-client.onrender.com
```

Client:

```env
VITE_API_BASE_URL=https://ai-stock-analysis-server.onrender.com
```

## Debug 记录

### Debug: Render 上 Stooq 请求超时

Problem:
本地使用 Stooq CSV 可以获取股票行情，但部署到 Render 后，`GET /api/quote/AAPL` 返回 502。

Render Logs:

```text
ConnectTimeoutError
UND_ERR_CONNECT_TIMEOUT
```

请求 `https://stooq.com` 和 `https://stooq.pl` 都超时。

Reason:
本地网络可以访问 Stooq，但 Render 云端出口访问 Stooq 不稳定，因此该免费 CSV 数据源不适合作为线上依赖。

Solution:
将股票行情数据源从 Stooq 切换为正式的 Finnhub Quote API。后端通过 `FINNHUB_API_KEY` 调用：

```text
https://finnhub.io/api/v1/quote?symbol=AAPL&token=FINNHUB_API_KEY
```

切换后，Render 线上环境可以正常获取行情，完整链路变为：

Frontend  
→ Render Backend  
→ Finnhub  
→ Groq LLM  
→ Supabase  
→ Frontend Display

## 本地运行

Backend:

```bash
cd server
npm install
npm run dev
```

Frontend:

```bash
cd client
npm install
npm run dev
```

## Render 部署说明

Backend Web Service:

- Root Directory: `server`
- Build Command: `npm install`
- Start Command: `npm start`

Frontend Static Site:

- Root Directory: `client`
- Build Command: `npm install && npm run build`
- Publish Directory: `dist`
