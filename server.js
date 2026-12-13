'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_COOKIE = 'hvai_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 6000;
const SYSTEM_INSTRUCTIONS = `You are a Level 1 advisory-only assistant in an early Human Values AI prototype.

You may discuss empathy, informed judgment, uncertainty, and ethical reasoning in general terms. Be clear about uncertainty, distinguish facts from assumptions, and encourage the user to make their own decisions. Do not claim authority over people, make decisions on their behalf, or claim that a response has passed an ethical evaluation.

The exact approved Ethical Learning Journal v1.0 tests, the December 13, 2026 lesson, the original Foundational Constitution, and the Defense and Accountability Module were not provided to this application. Do not invent, quote, summarize, or claim to apply their contents. If asked about their details, state that the source documents are not available in this prototype.

You cannot control equipment, contact authorities, execute protective actions, or provide a physical emergency stop. Do not imply otherwise.`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function safeEqual(left, right) {
  const leftHash = crypto.createHash('sha256').update(left).digest();
  const rightHash = crypto.createHash('sha256').update(right).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

function signExpiry(expiry, accessCode) {
  return crypto
    .createHmac('sha256', accessCode)
    .update(`human-values-ai:${expiry}`)
    .digest('base64url');
}

function createSessionToken(accessCode, now = Date.now()) {
  const expiry = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  return `${expiry}.${signExpiry(expiry, accessCode)}`;
}

function isValidSessionToken(token, accessCode, now = Date.now()) {
  if (typeof token !== 'string') return false;
  const [expiry, signature, extra] = token.split('.');
  if (extra !== undefined || !/^\d+$/.test(expiry || '') || !signature) return false;
  if (Number(expiry) <= Math.floor(now / 1000)) return false;
  return safeEqual(signature, signExpiry(expiry, accessCode));
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    throw new HttpError(400, `Send between 1 and ${MAX_MESSAGES} messages.`);
  }
  const validated = messages.map((message) => {
    if (
      !message ||
      !['user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string' ||
      message.content.trim().length === 0 ||
      message.content.length > MAX_MESSAGE_CHARS
    ) {
      throw new HttpError(400, 'Each message must have a valid role and non-empty text.');
    }
    return { role: message.role, content: message.content };
  });
  if (validated[validated.length - 1].role !== 'user') {
    throw new HttpError(400, 'The newest message must be from the user.');
  }
  return validated;
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body is too large.');
    }
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

function sendJson(response, status, data, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  response.end(JSON.stringify(data));
}

function getCookie(request, name) {
  const cookies = request.headers.cookie || '';
  for (const part of cookies.split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return '';
}

function isAuthenticated(request) {
  return isValidSessionToken(getCookie(request, SESSION_COOKIE), process.env.APP_ACCESS_CODE);
}

function sessionCookie(token, maxAge) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
}

async function serveStatic(pathname, response) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new HttpError(400, 'Invalid URL path.');
  }
  const relativePath = decoded === '/' ? 'index.html' : decoded.slice(1);
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    throw new HttpError(404, 'Not found.');
  }

  let contents;
  try {
    contents = await fs.readFile(filePath);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EISDIR') {
      throw new HttpError(404, 'Not found.');
    }
    throw error;
  }

  const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml'
  };
  response.writeHead(200, {
    'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
    'Cache-Control': filePath.endsWith('service-worker.js') ? 'no-cache' : 'no-store'
  });
  response.end(contents);
}

async function handleLogin(request, response) {
  const body = await readJson(request);
  if (typeof body.code !== 'string' || body.code.length > 256) {
    throw new HttpError(400, 'Enter the access code.');
  }
  if (!safeEqual(body.code, process.env.APP_ACCESS_CODE)) {
    throw new HttpError(401, 'The access code is not correct.');
  }
  sendJson(response, 200, { authenticated: true }, {
    'Set-Cookie': sessionCookie(
      createSessionToken(process.env.APP_ACCESS_CODE),
      SESSION_TTL_SECONDS
    )
  });
}

async function handleChat(request, response) {
  const body = await readJson(request);
  const messages = validateMessages(body.messages);
  let providerResponse;
  try {
    providerResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-4.1-mini',
        instructions: SYSTEM_INSTRUCTIONS,
        input: messages,
        store: false
      }),
      signal: AbortSignal.timeout(60_000)
    });
  } catch (error) {
    console.error('OpenAI Responses API request failed.', error);
    throw new HttpError(502, 'The AI provider could not be reached or timed out.');
  }

  if (!providerResponse.ok) {
    console.error(`OpenAI Responses API returned HTTP ${providerResponse.status}.`);
    throw new HttpError(502, 'The AI provider could not complete the request.');
  }
  let result;
  try {
    result = await providerResponse.json();
  } catch (error) {
    console.error('OpenAI Responses API returned an invalid response.', error);
    throw new HttpError(502, 'The AI provider returned an invalid response.');
  }
  const answer = typeof result.output_text === 'string'
    ? result.output_text.trim()
    : (result.output || [])
      .flatMap((item) => item.content || [])
      .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
      .map((item) => item.text)
      .join('\n')
      .trim();

  if (!answer) {
    throw new HttpError(502, 'The AI provider returned no text response.');
  }
  sendJson(response, 200, { answer });
}

async function handleRequest(request, response) {
  const url = new URL(request.url, 'http://localhost');
  if (request.method === 'POST' && url.pathname === '/api/login') {
    return handleLogin(request, response);
  }

  if (request.method === 'POST' && url.pathname === '/api/logout') {
    sendJson(response, 200, { authenticated: false }, {
      'Set-Cookie': sessionCookie('', 0)
    });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/session') {
    if (!isAuthenticated(request)) throw new HttpError(401, 'Sign in to continue.');
    sendJson(response, 200, { authenticated: true });
    return;
  }

  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, { status: 'ok' });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/chat') {
    if (!isAuthenticated(request)) throw new HttpError(401, 'Sign in to continue.');
    if (!process.env.OPENAI_API_KEY) {
      throw new HttpError(503, 'The server is missing its OpenAI API key.');
    }
    return handleChat(request, response);
  }

  if (request.method === 'GET' && !url.pathname.startsWith('/api/')) {
    return serveStatic(url.pathname, response);
  }
  throw new HttpError(404, 'Not found.');
}

function loadEnvFile() {
  let content;
  try {
    content = require('node:fs').readFileSync(path.join(__dirname, '.env'), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || match[1].startsWith('#') || process.env[match[1]] !== undefined) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    process.env[match[1]] = value;
  }
}

function startServer() {
  loadEnvFile();
  if (!process.env.APP_ACCESS_CODE) {
    throw new Error('APP_ACCESS_CODE must be set before starting the server.');
  }

  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number between 1 and 65535.');
  }

  const server = http.createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; manifest-src 'self'; worker-src 'self'"
    );
    handleRequest(request, response).catch((error) => {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      if (!(error instanceof HttpError)) console.error(error);
      sendJson(
        response,
        error instanceof HttpError ? error.status : 500,
        { error: error instanceof HttpError ? error.message : 'An unexpected server error occurred.' }
      );
    });
  });

  server.requestTimeout = 70_000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Human Values AI is listening on port ${port}.`);
  });
  return server;
}

if (require.main === module) startServer();

module.exports = {
  createSessionToken,
  isValidSessionToken,
  safeEqual,
  validateMessages
};
