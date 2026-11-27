import { describe, expect, it } from 'vitest';
import { buildOpencodeConfig } from '../../sidecar/opencode-agent.mjs';
import {
  AGENT_PROVIDERS,
  CUSTOM_PROVIDER_ID,
  AgentProviderValidationError,
  buildAgentConnectionTest,
  getAgentProvider,
  isAgentProviderId,
  normalizeBaseUrl,
  normalizeModelId,
  resolveAgentProviderConfig,
  validateAgentProviderForm,
  type AgentProviderForm,
} from '../../src/app/agentProviders';

const TEST_KEY = 'sk-test-only-not-a-real-key';

function form(providerId: string, overrides: Partial<AgentProviderForm> = {}): AgentProviderForm {
  const provider = getAgentProvider(providerId);
  return {
    providerId,
    baseUrl: provider?.baseUrl ?? '',
    modelId: provider?.models[0]?.id ?? 'manual-model',
    apiKey: TEST_KEY,
    ...overrides,
  };
}

describe('agentProviders 共享目录', () => {
  it('覆盖常用预设与 custom，id 唯一且目录/模型均冻结', () => {
    expect(AGENT_PROVIDERS.map((provider) => provider.id)).toEqual([
      'anthropic', 'openai', 'deepseek', 'moonshot', 'zhipu', 'siliconflow', 'gemini', CUSTOM_PROVIDER_ID,
    ]);
    expect(new Set(AGENT_PROVIDERS.map((provider) => provider.id)).size).toBe(AGENT_PROVIDERS.length);
    expect(getAgentProvider('anthropic')?.defaultBackend).toBe('claude');
    expect(getAgentProvider(CUSTOM_PROVIDER_ID)?.baseUrl).toBe('');
    expect(getAgentProvider(CUSTOM_PROVIDER_ID)?.models).toEqual([]);
    expect(isAgentProviderId('openai')).toBe(true);
    expect(isAgentProviderId('not-a-provider')).toBe(false);
    expect(getAgentProvider('not-a-provider')).toBeUndefined();
    for (const provider of AGENT_PROVIDERS) {
      expect(Object.isFrozen(provider), provider.id).toBe(true);
      expect(Object.isFrozen(provider.models), provider.id).toBe(true);
      expect(JSON.stringify(provider)).not.toContain(TEST_KEY);
    }
  });

  it('所有预设 endpoint、模型 id、外链均合法，且规范化幂等', () => {
    for (const provider of AGENT_PROVIDERS) {
      if (provider.id === CUSTOM_PROVIDER_ID) continue;
      const endpoint = new URL(provider.baseUrl);
      expect(endpoint.protocol, provider.id).toBe('https:');
      expect(endpoint.username + endpoint.password, provider.id).toBe('');
      expect(endpoint.search + endpoint.hash, provider.id).toBe('');
      expect(normalizeBaseUrl(provider.baseUrl, provider.id), provider.id).toBe(provider.baseUrl);
      expect(provider.models.length, provider.id).toBeGreaterThan(0);
      expect(new Set(provider.models.map((model) => model.id)).size, provider.id).toBe(provider.models.length);
      for (const model of provider.models) expect(normalizeModelId(model.id), `${provider.id}/${model.id}`).toBe(model.id);
      for (const link of [provider.keyUrl, provider.docsUrl]) {
        if (link) expect(new URL(link).protocol, `${provider.id}: ${link}`).toBe('https:');
      }
      const test = buildAgentConnectionTest(form(provider.id));
      expect(new URL(test.url).protocol, provider.id).toBe('https:');
      expect(test.url).not.toMatch(/\/v1\/v1(?:\/|$)/);
    }
  });
});

describe('normalizeBaseUrl', () => {
  it.each([
    ['openai', ' https://api.openai.com/v1/v1/ ', 'https://api.openai.com/v1'],
    ['openai', 'https://api.openai.com', 'https://api.openai.com/v1'],
    ['openai', 'https://api.openai.com/v1/models', 'https://api.openai.com/v1'],
    ['anthropic', 'https://api.anthropic.com/v1/', 'https://api.anthropic.com'],
    ['anthropic', 'https://api.anthropic.com/v1/messages', 'https://api.anthropic.com'],
    ['deepseek', 'https://api.deepseek.com/', 'https://api.deepseek.com/v1'],
    ['moonshot', 'https://api.moonshot.cn/v1/v1', 'https://api.moonshot.cn/v1'],
    ['zhipu', 'https://open.bigmodel.cn/api/paas/v4/', 'https://open.bigmodel.cn/api/paas/v4'],
    ['siliconflow', 'https://api.siliconflow.cn/v1/v1/', 'https://api.siliconflow.cn/v1'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/', 'https://generativelanguage.googleapis.com/v1beta/openai'],
    [CUSTOM_PROVIDER_ID, 'http://127.0.0.1:11434', 'http://127.0.0.1:11434/v1'],
    [CUSTOM_PROVIDER_ID, 'https://gateway.example/api/v1/v1/', 'https://gateway.example/api/v1'],
    [CUSTOM_PROVIDER_ID, 'https://gateway.example/v1/chat/completions', 'https://gateway.example/v1'],
    [CUSTOM_PROVIDER_ID, 'https://gateway.example/openai', 'https://gateway.example/openai'],
  ])('%s：%s → %s', (providerId, input, expected) => {
    expect(normalizeBaseUrl(input, providerId)).toBe(expected);
    expect(normalizeBaseUrl(expected, providerId)).toBe(expected);
  });

  it.each([
    '',
    'api.openai.com/v1',
    'ftp://api.openai.com/v1',
    'javascript:alert(1)',
    'https://user:password@gateway.example/v1',
    'https://gateway.example/v1?api_key=secret',
    'https://gateway.example/v1#fragment',
    'https://gateway.example/v1\nInjected',
  ])('拒绝无效/含秘密风险的 base URL：%j', (input) => {
    expect(() => normalizeBaseUrl(input, 'openai')).toThrow(AgentProviderValidationError);
    expect(validateAgentProviderForm(form('openai', { baseUrl: input })).errors.baseUrl).toBeTruthy();
  });

  it('未知供应商与错误都不回显原始 URL/key', () => {
    const leakyUrl = `https://gateway.example/v1?token=${TEST_KEY}`;
    try {
      normalizeBaseUrl(leakyUrl, 'openai');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AgentProviderValidationError);
      expect(String(error)).not.toContain(TEST_KEY);
      expect(String(error)).not.toContain('gateway.example');
    }
    expect(() => normalizeBaseUrl('https://gateway.example/v1', 'unknown')).toThrow(AgentProviderValidationError);
  });
});

describe('表单校验与模型 id', () => {
  it('缺 provider/baseUrl/modelId/apiKey 逐字段报错', () => {
    const invalid = validateAgentProviderForm({ providerId: '', baseUrl: '', modelId: '', apiKey: '' });
    expect(invalid.ok).toBe(false);
    expect(Object.keys(invalid.errors).sort()).toEqual(['apiKey', 'baseUrl', 'modelId', 'providerId']);
    expect(validateAgentProviderForm(form('unknown', { baseUrl: 'https://gateway.example/v1' }))).toEqual({
      ok: false,
      errors: { providerId: '请选择有效的供应商' },
    });
  });

  it('模型选择允许静态名单与手动输入；兼容调用方误带 vv-custom/ 前缀', () => {
    expect(normalizeModelId(' gpt-4.1-mini ')).toBe('gpt-4.1-mini');
    expect(normalizeModelId('vendor/new-model:latest')).toBe('vendor/new-model:latest');
    expect(normalizeModelId(' vv-custom/vendor/new-model ')).toBe('vendor/new-model');
    const manual = resolveAgentProviderConfig(form(CUSTOM_PROVIDER_ID, {
      baseUrl: 'https://gateway.example/v1',
      modelId: 'not-in-any-static-list',
    }));
    expect(manual.modelId).toBe('not-in-any-static-list');
    expect(manual.config.model).toBe('vv-custom/not-in-any-static-list');
  });

  it.each(['', '   ', 'vv-custom/', '/model', 'model/', 'bad model', 'bad\nmodel'])('拒绝无效模型 id：%j', (modelId) => {
    expect(() => normalizeModelId(modelId)).toThrow(AgentProviderValidationError);
    expect(validateAgentProviderForm(form('openai', { modelId })).errors.modelId).toBeTruthy();
  });

  it('API key 去首尾空白；空 key/内部空白/控制字符拒绝', () => {
    expect(resolveAgentProviderConfig(form('openai', { apiKey: `  ${TEST_KEY}  ` })).config.apiKey).toBe(TEST_KEY);
    for (const apiKey of ['', '   ', 'bad key', 'bad\nkey']) {
      expect(validateAgentProviderForm(form('openai', { apiKey })).errors.apiKey).toBeTruthy();
    }
  });
});

describe('AgentConfig 映射', () => {
  it('Anthropic 保留 Claude Code 原生：裸模型、无 /v1、claude 后端', () => {
    const resolved = resolveAgentProviderConfig(form('anthropic', { baseUrl: 'https://api.anthropic.com/v1/' }));
    expect(resolved).toEqual({
      providerId: 'anthropic',
      backend: 'claude',
      protocol: 'anthropic',
      modelId: 'claude-sonnet-4-5',
      config: {
        model: 'claude-sonnet-4-5',
        apiKey: TEST_KEY,
        baseUrl: 'https://api.anthropic.com',
      },
    });
    expect(resolved.config).not.toHaveProperty('permissionMode');
    expect(resolved.config).not.toHaveProperty('maxInputTokens');
    expect(resolved.config).not.toHaveProperty('maxOutputTokens');
  });

  it('其余预设与 custom 统一走 opencode vv-custom，baseURL 规范化', () => {
    for (const provider of AGENT_PROVIDERS) {
      if (provider.id === 'anthropic') continue;
      const input = form(provider.id, provider.id === CUSTOM_PROVIDER_ID
        ? { baseUrl: 'https://gateway.example/v1/v1/', modelId: 'vendor/model' }
        : {});
      const resolved = resolveAgentProviderConfig(input);
      expect(resolved.backend, provider.id).toBe('opencode');
      expect(resolved.protocol, provider.id).toBe('openai-compatible');
      expect(resolved.config.model, provider.id).toBe(`vv-custom/${resolved.modelId}`);
      expect(resolved.config.baseUrl, provider.id).toBe(normalizeBaseUrl(input.baseUrl, provider.id));
      expect(resolved.config.apiKey, provider.id).toBe(TEST_KEY);
    }
  });

  it('空密钥可显式保留或清除，且默认严格校验不被放宽', () => {
    const input = form('openai', { apiKey: '' });
    expect(() => resolveAgentProviderConfig(input)).toThrow(AgentProviderValidationError);
    expect(resolveAgentProviderConfig(input, undefined, { emptyApiKey: 'preserve' }).config).not.toHaveProperty('apiKey');
    expect(resolveAgentProviderConfig(input, undefined, { emptyApiKey: 'clear' }).config.apiKey).toBeNull();
  });

  it('显式错配后端被拒，避免把 Anthropic 原生 key 塞进 opencode 自定义 provider', () => {
    expect(() => resolveAgentProviderConfig(form('anthropic'), 'opencode')).toThrow(AgentProviderValidationError);
    expect(() => resolveAgentProviderConfig(form('openai'), 'claude')).toThrow(AgentProviderValidationError);
    expect(() => resolveAgentProviderConfig(form(CUSTOM_PROVIDER_ID, { baseUrl: 'https://gateway.example/v1' }), 'claude'))
      .toThrow(AgentProviderValidationError);
  });

  it('映射结果可被现有 sidecar 的 vv-custom 规则原样消费', () => {
    const resolved = resolveAgentProviderConfig(form(CUSTOM_PROVIDER_ID, {
      baseUrl: 'https://gateway.example/v1/v1/',
      modelId: 'vendor/model',
    }));
    const config = buildOpencodeConfig({
      cwd: 'D:/proj',
      nodeBin: 'node',
      mcpBridge: '',
      model: resolved.config.model ?? '',
      apiKey: resolved.config.apiKey ?? '',
      baseUrl: resolved.config.baseUrl ?? '',
    });
    expect(config.model).toBe('vv-custom/vendor/model');
    expect(config.provider?.['vv-custom']).toEqual({
      npm: '@ai-sdk/openai-compatible',
      name: 'Custom API',
      options: { baseURL: 'https://gateway.example/v1', apiKey: TEST_KEY },
      // R575/R577 真机实锤：vv-custom 模型缺 `tool_call:true`＝网关侧不认工具调用，两颗真模型都把
      // 调用打成正文文本。这颗是契约面，⛔ 再当可省字段，故随动钉住。
      models: { 'vendor/model': { name: 'vendor/model', tool_call: true } },
    });
  });
});

describe('buildOpencodeConfig：verilog 桥按 opencode V1 形状注册（mcpServers 会被静默忽略）', () => {
  it('mcpBridge 在场＝写 mcp.<name>（type/command 数组/enabled），且不再有 Claude 那套 mcpServers', () => {
    const config = buildOpencodeConfig({
      cwd: 'D:/proj', nodeBin: 'node', mcpBridge: 'D:/app/mcp-server.cjs', mcpPipe: 'vv-pipe-123',
    });
    expect(config.mcp?.['verilog-visualizer']).toEqual({
      type: 'local',
      command: ['node', 'D:/app/mcp-server.cjs', '--facade', '--project', 'D:/proj', '--pipe', 'vv-pipe-123'],
      enabled: true,
      // R577：请求帽必须宽过桥侧审批窗，否则人手审批必丢回包（-32001）；耦合关系由
      // opencodeBridge.test.ts 现读 `mcp-server.cjs` 的窗口钉住，这里只钉形状与本值。
      timeout: 660000,
    });
    expect('mcpServers' in config).toBe(false);
  });

  it('缺省无 --mcp-pipe＝command 不拼 --pipe', () => {
    const config = buildOpencodeConfig({ cwd: 'D:/proj', nodeBin: 'node', mcpBridge: 'D:/app/mcp-server.cjs' });
    expect((config.mcp?.['verilog-visualizer'] as { command: string[] }).command).toEqual(['node', 'D:/app/mcp-server.cjs', '--facade', '--project', 'D:/proj']);
  });

  it('mcpBridge 缺席＝不注册任何 MCP（扩展壳/单窗照旧）', () => {
    const config = buildOpencodeConfig({ cwd: 'D:/proj', nodeBin: 'node', mcpBridge: '' });
    expect(config.mcp).toBeUndefined();
    expect('mcpServers' in config).toBe(false);
  });
});

describe('测试连接纯输入', () => {
  it('Anthropic 使用原生 /v1/models 与 x-api-key', () => {
    expect(buildAgentConnectionTest(form('anthropic'))).toEqual({
      providerId: 'anthropic',
      backend: 'claude',
      modelId: 'claude-sonnet-4-5',
      method: 'GET',
      url: 'https://api.anthropic.com/v1/models',
      headers: {
        accept: 'application/json',
        'x-api-key': TEST_KEY,
        'anthropic-version': '2023-06-01',
      },
    });
  });

  it('OpenAI-compatible 使用 /models 与 Bearer，不在 URL/非 header 字段泄漏 key', () => {
    const test = buildAgentConnectionTest(form('openai', { modelId: 'manual-model' }));
    expect(test.url).toBe('https://api.openai.com/v1/models');
    expect(test.method).toBe('GET');
    expect(test.modelId).toBe('manual-model');
    expect(test.headers).toEqual({ accept: 'application/json', authorization: `Bearer ${TEST_KEY}` });
    expect(test.url).not.toContain(TEST_KEY);
    const { headers: _headers, ...withoutHeaders } = test;
    expect(JSON.stringify(withoutHeaders)).not.toContain(TEST_KEY);
    expect(Object.isFrozen(test.headers)).toBe(true);
  });

  it('非法表单不会生成测试请求，也不会把 key 写进错误', () => {
    try {
      buildAgentConnectionTest(form('openai', { apiKey: '' }));
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(AgentProviderValidationError);
      expect(String(error)).not.toContain(TEST_KEY);
    }
  });
});
