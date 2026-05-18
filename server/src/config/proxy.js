import { ProxyAgent, setGlobalDispatcher } from 'undici';

const proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '';
const proxySource = process.env.HTTPS_PROXY
  ? 'HTTPS_PROXY'
  : process.env.HTTP_PROXY
    ? 'HTTP_PROXY'
    : null;

function maskProxyUrl(value) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);

    if (url.username || url.password) {
      url.username = url.username ? '***' : '';
      url.password = url.password ? '***' : '';
    }

    return url.toString();
  } catch (error) {
    return '[invalid proxy URL]';
  }
}

function setupProxy() {
  if (!proxyUrl) {
    return {
      enabled: false,
      source: null,
      url: null,
    };
  }

  setGlobalDispatcher(new ProxyAgent(proxyUrl));

  return {
    enabled: true,
    source: proxySource,
    url: maskProxyUrl(proxyUrl),
  };
}

const proxyConfig = setupProxy();

export { proxyConfig };
