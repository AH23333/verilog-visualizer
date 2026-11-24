// @vitest-environment node
// ============================================================================
// DDL 批（2026-11-23）：连接测试探测的判据——sidecar/test-connection.mjs 纯函数层
// （fetchImpl 注入，⛔ 真网络）。形状＝前端照实念的那颗 {ok,status,modelFound,message}。
// ============================================================================
import { describe, it, expect } from 'vitest';
import { probeConnection, redact, trimBase } from '../../sidecar/test-connection.mjs';

const fakeFetch = (impl: any) => impl;

describe('probeConnection（OpenAI 兼容 /models 探测）', () => {
  it('① 200＋data[] 名册含模型＝ok＋modelFound', async () => {
    const r = await probeConnection({
      baseUrl: 'https://api.deepseek.com/v1/', apiKey: 'sk-d', model: 'deepseek-chat',
      fetchImpl: fakeFetch(async (url: string, init: any) => {
        expect(String(url)).toBe('https://api.deepseek.com/v1/models');
        expect(init.headers.Authorization).toBe('Bearer sk-d');
        return { ok: true, status: 200, json: async () => ({ data: [{ id: 'deepseek-chat' }, { id: 'deepseek-reasoner' }] }), text: async () => '' };
      }),
    });
    expect(r.ok).toBe(true);
    expect(r.modelFound).toBe(true);
  });
  it('② 200 但名册没那颗＝ok＋modelFound false 说人话（很多兼容端点不全列，⛔ 判死）', async () => {
    const r = await probeConnection({
      baseUrl: 'https://x.test/v1', apiKey: 'k', model: 'glm-9',
      fetchImpl: fakeFetch(async () => ({ ok: true, status: 200, json: async () => ({ data: [{ id: 'other' }] }), text: async () => '' })),
    });
    expect(r.ok).toBe(true);
    expect(r.modelFound).toBe(false);
    expect(r.message).toContain('名册');
  });
  it('③ 401＝密钥被拒（不谎报网络错）', async () => {
    const r = await probeConnection({ baseUrl: 'https://x.test/v1', apiKey: 'bad', model: '', fetchImpl: fakeFetch(async () => ({ ok: false, status: 401, json: async () => null, text: async () => 'nope' })) });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('密钥被拒');
  });
  it('④ 网络炸＝连不上＋URL 与 key 遮净（provider 错误原句常带端点）', async () => {
    const r = await probeConnection({
      baseUrl: 'https://gw.example/v1', apiKey: 'sk-secret-123', model: '',
      fetchImpl: fakeFetch(async () => { throw Object.assign(new Error('connect ECONNREFUSED https://gw.example/v1 sk-secret-123'), {}); }),
    });
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain('sk-secret-123');
    expect(r.message).not.toContain('gw.example');
  });
  it('⑤ 不成形地址⛔ 发网络请求（起手即拒）', async () => {
    let called = false;
    const r = await probeConnection({ baseUrl: 'api.openai.com', apiKey: '', model: '', fetchImpl: fakeFetch(async () => { called = true; return {}; }) });
    expect(called).toBe(false);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('不成形');
  });
  it('⑥ 超时＝8 秒文案（AbortSignal TimeoutError 名）', async () => {
    const r = await probeConnection({ baseUrl: 'https://slow.test/v1', apiKey: '', model: '', fetchImpl: fakeFetch(async () => { throw Object.assign(new Error('The operation was aborted'), { name: 'TimeoutError' }); }) });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('超时');
  });
  it('⑦ trimBase/redact 小件', () => {
    expect(trimBase('  https://a.test/v1/// ')).toBe('https://a.test/v1');
    expect(redact('sk-abc in https://x', ['sk-abc', 'https://x'])).toBe('[redacted] in [redacted]');
  });
});
