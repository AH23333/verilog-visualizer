#!/usr/bin/env node
/**
 * 只读连接探针：stdin 收 JSON，stdout 回一行安全结果。
 *
 * Claude   → GET {base}/v1/models，x-api-key + anthropic-version: 2023-06-01
 * OpenAI 兼容 → GET {base}/models，非空 apiKey 才带 Authorization: Bearer
 *
 * 安全纪律：key 只走 stdin；手动 redirect；8s 超时；响应体 1MB 帽；
 * 错误文案固定且不回显 URL/key，模型名册再次清洗。任何失败都不会退化成推理请求。
 */
import { pathToFileURL } from 'node:url';

const CAP = 1024 * 1024;
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const URL_LIKE = /[a-z][a-z0-9+.-]*:\/\//i;

export function redact(text, secrets) {
  let out = String(text ?? '');
  for (const s of [...new Set(secrets.map((x) => String(x ?? '').trim()).filter(Boolean))].sort((a, b) => b.length - a.length)) {
    out = out.split(s).join('[redacted]');
  }
  return out;
}

export function trimBase(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

function failure(kind, status = 0) {
  const messages = {
    invalid_backend: '仅支持 claude 或 opencode 后端。',
    invalid_config: '连接配置格式无效。',
    api_key_required: 'Claude 连接测试需要 API 密钥。',
    base_url_required: 'OpenAI 兼容连接测试需要 HTTP(S) 服务地址。',
    invalid_url: '接口地址无效，或包含凭据、查询参数、片段、控制字符或危险编码。',
    invalid_key: 'API 密钥含有无效字符。',
    invalid_model: '模型名称含有无效字符或超出长度限制。',
    timeout: '连接测试超时，请检查网络、代理或服务响应。',
    network: '无法连接到服务，请检查网络、代理或证书配置。',
    tls: 'TLS 证书校验失败，请检查证书配置。',
    redirect: '服务返回重定向；为防止凭据泄露，测试不会跟随。',
    body_too_large: '服务响应超过连接测试的大小限制。',
    protocol: '服务响应格式不符合模型目录协议。',
    probe_failed: '连接测试失败。',
  };
  let message = messages[kind] || '连接测试返回了无效结果。';
  if (kind === 'http') {
    if (status === 401 || status === 403) message = `认证失败（HTTP ${status}），请检查 API 密钥。`;
    else if ([404, 405, 501].includes(status)) message = `端点未提供模型目录接口（HTTP ${status}）；测试不会发送推理请求。`;
    else if (status === 429) message = `请求受限（HTTP ${status}），请稍后重试。`;
    else if (status >= 500) message = `服务错误（HTTP ${status}）。`;
    else message = `服务拒绝模型目录请求（HTTP ${status}）。`;
  }
  return { ok: false, status, modelFound: false, kind, message };
}

function configText(value, name, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(name === 'apiKey' ? 'invalid_key' : (name === 'baseUrl' ? 'invalid_url' : 'invalid_model'));
  if (CONTROL.test(value)) throw new Error(name === 'apiKey' ? 'invalid_key' : (name === 'baseUrl' ? 'invalid_url' : 'invalid_model'));
  const s = value.trim();
  if (s.length > max) throw new Error(name === 'apiKey' ? 'invalid_key' : (name === 'baseUrl' ? 'invalid_url' : 'invalid_model'));
  return s;
}

function dangerousEncoding(pathname) {
  let value = pathname;
  for (let i = 0; i < 4; i += 1) {
    if (/[\u0000-\u0020\u007f-\u009f\\?#@]/.test(value) || /%(?![0-9a-f]{2})/i.test(value)) return true;
    if (!/%[0-9a-f]{2}/i.test(value)) return false;
    try { value = decodeURIComponent(value); } catch { return true; }
  }
  return /%(?:00|0a|0d|5c)/i.test(value);
}

function modelsEndpoint(raw, backend) {
  if (!raw || raw.length > 4096 || CONTROL.test(raw) || /[\s\\?#]/.test(raw)) throw new Error('invalid_url');
  let u;
  try { u = new URL(raw); } catch { throw new Error('invalid_url'); }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname || u.username || u.password || u.search || u.hash) {
    throw new Error('invalid_url');
  }
  if (dangerousEncoding(u.pathname)) throw new Error('invalid_url');
  const path = u.pathname.replace(/\/+$/, '');
  if (backend === 'claude') {
    if (/\/v1\/models$/i.test(path)) return u.origin + path;
    return u.origin + path + (/\/v1$/i.test(path) ? '/models' : '/v1/models');
  }
  return u.origin + path + (/\/models$/i.test(path) ? '' : '/models');
}

async function jsonBody(res) {
  if (!res.body || typeof res.body.getReader !== 'function') return { json: await res.json().catch(() => null) };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > CAP) {
        await reader.cancel().catch(() => {});
        return { tooLarge: true };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  try { return { json: JSON.parse(text) }; } catch { return { json: null }; }
}

function cleanModels(json, secrets) {
  const rows = Array.isArray(json?.data) ? json.data : (Array.isArray(json?.models) ? json.models : null);
  if (!rows) return null;
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    const id = typeof row === 'string' ? row : (typeof row?.id === 'string' ? row.id : row?.name);
    if (typeof id !== 'string') continue;
    const s = id.trim();
    if (!s || s.length > 200 || CONTROL.test(s)) continue;
    let decoded = s;
    for (let i = 0; i < 3; i += 1) {
      if (URL_LIKE.test(decoded)) continue;
      try { decoded = decodeURIComponent(decoded); } catch { break; }
    }
    if (URL_LIKE.test(decoded)) continue;
    if (secrets.some((x) => x && s.includes(x))) continue;
    if (!seen.has(s)) { seen.add(s); out.push(s); }
  }
  if (rows.length && !out.length) return null;
  return out.sort().slice(0, 100);
}

function foundModel(model, models) {
  if (!model) return true;
  return models.some((name) => name === model || model.endsWith(`:${name}`) || model.endsWith(`/${name}`));
}

function requestFailure(error, signal) {
  if (signal.aborted || error?.name === 'TimeoutError') return failure('timeout');
  const code = String(error?.cause?.code || '');
  return failure(/CERT|TLS|SELF_SIGNED|ALTNAME|VERIFY/.test(code) ? 'tls' : 'network');
}

export async function probeConnection(args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return failure('invalid_config');
  const backend = 'backend' in args ? args.backend : 'opencode';
  if (backend !== 'claude' && backend !== 'opencode') return failure('invalid_backend');
  const c = 'config' in args ? args.config : args;
  if (!c || typeof c !== 'object' || Array.isArray(c) || 'command' in c) return failure('invalid_config');
  if (c.permissionMode !== undefined && c.permissionMode !== null && typeof c.permissionMode !== 'string') {
    return failure('invalid_config');
  }
  let model;
  let apiKey;
  let rawBase;
  try {
    model = configText(c.model, 'model', 512);
    apiKey = configText(c.apiKey, 'apiKey', 8192);
    rawBase = configText(c.baseUrl, 'baseUrl', 4096);
  } catch (error) { return failure(error.message); }
  if (backend === 'claude' && !apiKey) return failure('api_key_required');
  if (backend === 'opencode' && !rawBase) return failure('base_url_required');

  let endpoint;
  let headers;
  try {
    const base = rawBase || 'https://api.anthropic.com';
    endpoint = modelsEndpoint(base, backend);
    headers = backend === 'claude'
      ? { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
      : (apiKey ? { Authorization: `Bearer ${apiKey}` } : {});
  } catch (error) { return failure(error.message); }

  const timeoutValue = Number(args.timeoutMs);
  const timeoutMs = Number.isFinite(timeoutValue) && timeoutValue > 0 ? Math.min(timeoutValue, 8000) : 8000;
  const signal = AbortSignal.timeout(timeoutMs);
  let res;
  try {
    res = await (args.fetchImpl || fetch)(endpoint, { method: 'GET', headers, redirect: 'manual', signal });
  } catch (error) { return requestFailure(error, signal); }
  const status = Number.isInteger(res?.status) && res.status >= 0 && res.status <= 599 ? res.status : 0;
  if (status >= 300 && status < 400) {
    try { await res.body?.cancel?.(); } catch {}
    return failure('redirect', status);
  }
  if (status < 200 || status >= 300) {
    try { await res.body?.cancel?.(); } catch {}
    return failure('http', status);
  }

  let body;
  try { body = await jsonBody(res); } catch (error) { return requestFailure(error, signal); }
  if (body.tooLarge) return failure('body_too_large', status);
  const secrets = [apiKey, rawBase, endpoint, (() => { try { return new URL(endpoint).origin; } catch { return ''; } })()];
  const models = cleanModels(body.json, secrets);
  if (models === null) return failure('protocol', status);
  const modelFound = foundModel(model, models);
  const message = !modelFound
    ? '连接成功，但模型名册中未找到所选模型。'
    : (models.length ? '连接成功，已读取模型列表。' : '连接成功，端点未返回可用模型。');
  return { ok: true, status, modelFound, kind: 'models', message, models };
}

async function emit(value) {
  await new Promise((resolve) => process.stdout.write(JSON.stringify(value) + '\n', resolve));
  process.exit(0);
}

export async function runConnectionProbe() {
  let raw = '';
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (Buffer.byteLength(raw, 'utf8') > 32768) return emit(failure('invalid_config'));
  }
  let args;
  try { args = JSON.parse(raw || '{}'); } catch { return emit(failure('invalid_config')); }
  try { return await emit(await probeConnection(args)); } catch { return emit(failure('probe_failed')); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runConnectionProbe();
}
