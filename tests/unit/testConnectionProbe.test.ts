// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { probeConnection, redact, trimBase } from '../../sidecar/test-connection.mjs';

interface ProbeArgs {
  backend?: 'claude' | 'opencode' | null;
  config?: Record<string, unknown> | null;
  baseUrl?: unknown;
  apiKey?: unknown;
  model?: unknown;
  timeoutMs?: number;
  fetchImpl?: (url: string, init: any) => Promise<any>;
  permissionMode?: unknown;
  command?: unknown;
}

interface ProbeResult {
  ok: boolean;
  status: number;
  modelFound: boolean;
  kind: string;
  message: string;
  models?: string[];
}

const probe = probeConnection as unknown as (args: ProbeArgs) => Promise<ProbeResult>;
const fakeFetch = (impl: (url: string, init: any) => Promise<any>) => impl;
const jsonResponse = (status: number, json: unknown) => ({
  status,
  body: null,
  json: async () => json,
  text: async () => '',
});

interface RecordedRequest {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
}

let server: Server;
let baseUrl = '';
let requests: RecordedRequest[] = [];
let posts = 0;
const timers = new Set<ReturnType<typeof setTimeout>>();
const secret = 'sk-local-connection-secret';

function sendJson(res: import('node:http').ServerResponse, status: number, value: unknown) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const method = req.method || 'GET';
    const url = req.url || '/';
    requests.push({ method, url, headers: req.headers });
    if (method !== 'GET') posts += 1;
    res.on('error', () => {});

    if (url === '/claude/v1/models') {
      if (req.headers['x-api-key'] !== secret || req.headers['anthropic-version'] !== '2023-06-01') {
        return sendJson(res, 400, { error: 'missing Claude GET headers' });
      }
      return sendJson(res, 200, { data: [{ id: 'claude-sonnet' }, { id: 'claude-opus' }] });
    }
    if (url === '/openai/v1/models') {
      if (req.headers.authorization !== `Bearer ${secret}`) return sendJson(res, 401, { error: 'bad key' });
      return sendJson(res, 200, { data: [{ id: 'local-model' }, { id: 'other-model' }] });
    }
    if (url === '/public/models') {
      if (req.headers.authorization) return sendJson(res, 400, { error: 'empty key must omit Authorization' });
      return sendJson(res, 200, { models: ['public-model'] });
    }
    if (url === '/forbidden/models') return sendJson(res, 403, { error: secret });
    if (url === '/missing/models') return sendJson(res, 200, { data: [{ id: 'only-other-model' }] });
    if (url === '/empty/models') return sendJson(res, 200, { data: [] });
    if (url === '/malformed/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end('not-json');
    }
    if (url === '/unexpected/models') return sendJson(res, 200, { unexpected: true });
    if (url === '/redirect/models') {
      res.writeHead(302, { location: '/openai/v1/models' });
      return res.end();
    }
    if (url === '/drop/models') {
      req.socket.destroy();
      return;
    }
    if (url === '/large/models') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'a'.repeat(1024 * 1024 + 1) }] }));
    }
    if (url === '/slow/models') {
      const timer = setTimeout(() => sendJson(res, 200, { data: [{ id: 'too-late' }] }), 150);
      timers.add(timer);
      res.on('close', () => { clearTimeout(timer); timers.delete(timer); });
      return;
    }
    if (url === '/leak/models') {
      return sendJson(res, 200, { data: [
        { id: `prefix-${secret}` },
        { id: baseUrl },
        { id: `${baseUrl}/leak/models` },
        { id: 'https://remote.example/path' },
        { id: 'bad\u0000model' },
        { id: 'safe-model' },
      ] });
    }
    const statusMatch = /^\/status\/(\d+)\/models$/.exec(url);
    if (statusMatch) return sendJson(res, Number(statusMatch[1]), { error: `failure ${secret}` });
    if (url === '/audit/models') return sendJson(res, 200, { data: [{ id: `posts=${posts}` }] });
    return sendJson(res, 200, { data: [{ id: 'fallback-model' }] });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  for (const timer of timers) clearTimeout(timer);
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('probeConnection 只读模型目录协议', () => {
  it('Claude 用 GET /v1/models 与专用 headers，不发 body，model 可空', async () => {
    const result = await probe({
      backend: 'claude',
      config: { baseUrl: 'https://anthropic.example/v1', apiKey: 'sk-ant', model: '' },
      fetchImpl: fakeFetch(async (url, init) => {
        expect(url).toBe('https://anthropic.example/v1/models');
        expect(init.method).toBe('GET');
        expect(init.headers).toEqual({ 'x-api-key': 'sk-ant', 'anthropic-version': '2023-06-01' });
        expect(init.body).toBeUndefined();
        expect(init.redirect).toBe('manual');
        return jsonResponse(200, { data: [{ id: 'claude-sonnet' }] });
      }),
    });
    expect(result.ok).toBe(true);
    expect(result.kind).toBe('models');
    expect(result.models).toEqual(['claude-sonnet']);
    expect(result.modelFound).toBe(true);
  });

  it('Claude 默认地址也只读取 /v1/models', async () => {
    const result = await probe({
      backend: 'claude',
      config: { apiKey: 'sk-ant' },
      fetchImpl: fakeFetch(async (url, init) => {
        expect(url).toBe('https://api.anthropic.com/v1/models');
        expect(init.method).toBe('GET');
        return jsonResponse(200, { models: ['claude-opus'] });
      }),
    });
    expect(result.ok).toBe(true);
  });

  it('OpenAI 兼容用 GET /models 和非空 Bearer；保留 legacy 平铺输入', async () => {
    const result = await probe({
      baseUrl: 'https://api.deepseek.com/v1/',
      apiKey: 'sk-d',
      model: 'provider/deepseek-chat',
      fetchImpl: fakeFetch(async (url, init) => {
        expect(url).toBe('https://api.deepseek.com/v1/models');
        expect(init.method).toBe('GET');
        expect(init.headers).toEqual({ Authorization: 'Bearer sk-d' });
        expect(init.body).toBeUndefined();
        expect(init.redirect).toBe('manual');
        return jsonResponse(200, { data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] });
      }),
    });
    expect(result.ok).toBe(true);
    expect(result.modelFound).toBe(true);
  });

  it('空 key 省略 Authorization，并允许 HTTP localhost / 127.0.0.1', async () => {
    const local = await probe({
      backend: 'opencode',
      config: { baseUrl: `${baseUrl}/public`, apiKey: '   ', model: 'public-model' },
    });
    expect(local.ok).toBe(true);
    expect(local.models).toEqual(['public-model']);
    const request = requests.at(-1)!;
    expect(request.method).toBe('GET');
    expect(request.url).toBe('/public/models');
    expect(request.headers.authorization).toBeUndefined();

    const ollama = await probe({
      backend: 'opencode',
      config: { baseUrl: 'http://localhost:11434/v1', apiKey: '', model: '' },
      fetchImpl: fakeFetch(async (url, init) => {
        expect(url).toBe('http://localhost:11434/v1/models');
        expect(init.headers).toEqual({});
        return jsonResponse(200, { data: [{ id: 'qwen' }] });
      }),
    });
    expect(ollama.ok).toBe(true);
  });

  it('真实 HTTP 服务校验 Claude GET/header 与 OpenAI GET/Bearer', async () => {
    const claude = await probe({ backend: 'claude', config: { baseUrl: `${baseUrl}/claude`, apiKey: secret } });
    const openai = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/openai/v1`, apiKey: secret, model: 'local-model' } });
    expect(claude.ok).toBe(true);
    expect(openai.ok).toBe(true);
    expect(requests.some((r) => r.url === '/claude/v1/models' && r.method === 'GET'
      && r.headers['x-api-key'] === secret && r.headers['anthropic-version'] === '2023-06-01')).toBe(true);
    expect(requests.some((r) => r.url === '/openai/v1/models' && r.method === 'GET'
      && r.headers.authorization === `Bearer ${secret}`)).toBe(true);
    expect(posts).toBe(0);
  });

  it('401/403 诚实失败且不回显远端错误', async () => {
    const unauthorized = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/openai/v1`, apiKey: 'wrong', model: '' } });
    const forbidden = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/forbidden`, apiKey: secret, model: '' } });
    expect(unauthorized).toMatchObject({ ok: false, status: 401 });
    expect(unauthorized.message).toContain('认证失败');
    expect(forbidden).toMatchObject({ ok: false, status: 403 });
    expect(forbidden.message).toContain('认证失败');
    expect(JSON.stringify([unauthorized, forbidden])).not.toContain(secret);
    expect(JSON.stringify([unauthorized, forbidden])).not.toContain(baseUrl);
  });

  it('404/405/501 与无法解析目录绝不退化成 POST', async () => {
    const before = requests.length;
    for (const status of [404, 405, 501]) {
      const result = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/status/${status}`, apiKey: secret, model: 'x' } });
      expect(result).toMatchObject({ ok: false, status });
      expect(result.message).toContain('不会发送推理请求');
    }
    for (const path of ['/malformed', '/unexpected']) {
      const result = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}${path}`, apiKey: secret, model: 'x' } });
      expect(result).toMatchObject({ ok: false, status: 200, kind: 'protocol' });
    }
    expect(requests.slice(before).every((r) => r.method === 'GET')).toBe(true);
    const audit = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/audit`, model: '' } });
    expect(audit.models).toEqual(['posts=0']);
  });

  it('200 名册缺所选模型仍 ok；空目录也不谎报模型存在', async () => {
    const missing = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/missing`, apiKey: secret, model: 'not-listed' } });
    expect(missing.ok).toBe(true);
    expect(missing.modelFound).toBe(false);
    expect(missing.message).toContain('未找到所选模型');
    expect(missing.message).not.toContain('not-listed');

    const empty = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/empty`, apiKey: secret, model: 'not-listed' } });
    expect(empty.ok).toBe(true);
    expect(empty.models).toEqual([]);
    expect(empty.modelFound).toBe(false);
  });

  it('redirect 手动停止，不跟随也不泄漏凭据', async () => {
    const before = requests.length;
    const result = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/redirect`, apiKey: secret, model: '' } });
    expect(result).toMatchObject({ ok: false, status: 302, kind: 'redirect' });
    expect(result.message).toContain('不会跟随');
    expect(requests.slice(before).map((r) => `${r.method} ${r.url}`)).toEqual(['GET /redirect/models']);
    expect(JSON.stringify(result)).not.toContain(secret);
  });

  it('请求超时与真实慢服务都返回固定超时文案', async () => {
    const simulated = await probe({
      backend: 'opencode', config: { baseUrl: 'https://slow.example/v1', apiKey: secret },
      fetchImpl: fakeFetch(async () => { throw Object.assign(new Error(`aborted ${baseUrl} ${secret}`), { name: 'TimeoutError' }); }),
    });
    expect(simulated.kind).toBe('timeout');
    expect(simulated.message).toContain('超时');
    expect(JSON.stringify(simulated)).not.toContain(secret);
    expect(JSON.stringify(simulated)).not.toContain('slow.example');

    const actual = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/slow`, apiKey: secret }, timeoutMs: 25 });
    expect(actual).toMatchObject({ ok: false, kind: 'timeout' });
  });

  it('响应体超过 1MB 立即失败，不解析或回退', async () => {
    const before = requests.length;
    const result = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/large`, apiKey: secret, model: 'x' } });
    expect(result).toMatchObject({ ok: false, status: 200, kind: 'body_too_large' });
    expect(requests.slice(before).map((r) => r.method)).toEqual(['GET']);
  });

  it('模型回包清洗 key、URL、控制字符；网络错误不回显原文', async () => {
    const result = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/leak`, apiKey: secret, model: `prefix-${secret}` } });
    expect(result.ok).toBe(true);
    expect(result.models).toEqual(['safe-model']);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain(baseUrl);
    expect(serialized).not.toContain('remote.example');
    expect(result.models?.every((id) => !/[\u0000-\u001f\u007f-\u009f]/.test(id))).toBe(true);

    const network = await probe({ backend: 'opencode', config: { baseUrl: `${baseUrl}/drop`, apiKey: secret } });
    expect(network).toMatchObject({ ok: false, kind: 'network' });
    expect(JSON.stringify(network)).not.toContain(secret);
    expect(JSON.stringify(network)).not.toContain(baseUrl);
  });

  it('URL 凭据、query、fragment、控制字符和危险编码在请求前拒绝', async () => {
    const invalid = [
      'http://user:pass@localhost:1234/v1',
      'http://localhost:1234/v1?x=1',
      'http://localhost:1234/v1#fragment',
      'http://localhost:1234/v1\n',
      'http://localhost:1234/v1/%0a',
      'http://localhost:1234/v1/%5c',
      'http://localhost:1234/v1/%250a',
      'http://localhost:1234/v1/%255c',
      'http://localhost:1234/v1/%40x',
      'ftp://localhost/v1',
      'http://localhost:1234/v1\\x',
    ];
    let called = false;
    for (const baseUrl of invalid) {
      const result = await probe({
        backend: 'opencode', config: { baseUrl, apiKey: '', model: '' },
        fetchImpl: fakeFetch(async () => { called = true; return jsonResponse(200, { data: [] }); }),
      });
      expect(result.kind, baseUrl).toBe('invalid_url');
    }
    expect(called).toBe(false);
  });

  it('显式 null backend/config、command 与非法 permissionMode 均失败且不发请求', async () => {
    let called = false;
    const fetchImpl = fakeFetch(async () => { called = true; return jsonResponse(200, { data: [] }); });
    const invalid: ProbeArgs[] = [
      { backend: null, config: { baseUrl: 'https://x.test' }, fetchImpl },
      { backend: 'opencode', config: null, fetchImpl },
      { backend: 'opencode', config: { baseUrl: 'https://x.test', command: 'sh' }, fetchImpl },
      { backend: 'opencode', config: { baseUrl: 'https://x.test', permissionMode: 1 }, fetchImpl },
    ];
    for (const args of invalid) {
      const result = await probe(args);
      expect(result.ok).toBe(false);
    }
    expect(called).toBe(false);
  });

  it('名册去重、排序并限制 100 个，兼容字符串/id/name', async () => {
    const result = await probe({
      backend: 'opencode', config: { baseUrl: 'https://catalog.example/v1', model: '' },
      fetchImpl: fakeFetch(async () => jsonResponse(200, {
        data: [
          ...Array.from({ length: 98 }, (_, i) => ({ id: `model-${String(i).padStart(3, '0')}` })),
          { id: 'model-000' },
          { name: 'named-model' },
          'string-model',
          { id: 42 },
        ],
      })),
    });
    expect(result.ok).toBe(true);
    expect(result.models).toHaveLength(100);
    expect(result.models).toEqual([...new Set(result.models)].sort());
    expect(result.models).toContain('named-model');
    expect(result.models).toContain('string-model');
  });

  it('trimBase/redact 小件保持可用', () => {
    expect(trimBase('  https://a.test/v1/// ')).toBe('https://a.test/v1');
    expect(redact('sk-abc in https://x', ['sk-abc', 'https://x'])).toBe('[redacted] in [redacted]');
  });
});
