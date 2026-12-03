import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { setLocaleForTest } from '../../src/i18n';
import {
  AgentConnectionConfig,
  collectConnectionModels,
  connectionDraftForProvider,
  connectionErrorMessage,
  isCustomConnectionProvider,
  type AgentConnectionConfigProps,
  type AgentConnectionDraft,
  type AgentConnectionProvider,
} from '../../src/app/AgentConnectionConfig';

const providers: readonly AgentConnectionProvider[] = [
  { id: 'alpha', label: 'Alpha Cloud', url: 'https://alpha.test/v1', models: ['alpha-1', 'shared'] },
  { id: 'manual', label: 'Manual endpoint', url: '', models: [] },
];

const draft: AgentConnectionDraft = {
  providerId: 'manual',
  baseUrl: 'https://manual.test/v1',
  apiKey: null,
  model: 'custom-model',
};

function render(overrides: Partial<AgentConnectionConfigProps> = {}): string {
  const props: AgentConnectionConfigProps = {
    providers,
    draft,
    models: [{ id: 'shared', label: 'Shared model' }, 'global-1'],
    apiKeyPresent: true,
    onDraftChange: vi.fn(),
    onTest: vi.fn(async () => {}),
    onSave: vi.fn(async () => {}),
    ...overrides,
  };
  return renderToStaticMarkup(createElement(AgentConnectionConfig, props));
}

function tag(markup: string, name: string): string {
  const found = markup.match(new RegExp(`<[^>]*data-workbench-ai-connection-${name}(?:=""|\\s|>)[^>]*>`));
  if (!found) throw new Error(`missing data-workbench-ai-connection-${name}`);
  return found[0];
}

beforeEach(() => setLocaleForTest('zh-CN'));

describe('AgentConnectionConfig 纯 helper', () => {
  it('模型目录合并全局 models 与所选供应商预设，按 id 去重且保留富标签', () => {
    expect(collectConnectionModels(
      [{ id: 'shared', label: 'Shared model' }, 'global-1'],
      providers[0],
    )).toEqual([
      { id: 'shared', label: 'Shared model' },
      { id: 'global-1', label: 'global-1' },
      { id: 'alpha-1', label: 'alpha-1' },
    ]);
  });

  it('空端点或显式 custom 为自定义模式，预设端点不为自定义', () => {
    expect(isCustomConnectionProvider(undefined)).toBe(true);
    expect(isCustomConnectionProvider(providers[1])).toBe(true);
    expect(isCustomConnectionProvider({ id: 'own', label: 'Own', custom: true, url: 'https://own.test' })).toBe(true);
    expect(isCustomConnectionProvider(providers[0])).toBe(false);
  });

  it('切供应商填入端点与首个候选模型并丢掉上一家的手输密钥；自定义清空模型', () => {
    const previous = { ...draft, apiKey: 'alpha-secret' };
    expect(connectionDraftForProvider(previous, 'alpha', providers)).toEqual({
      providerId: 'alpha', baseUrl: 'https://alpha.test/v1', apiKey: null, model: 'alpha-1',
    });
    expect(connectionDraftForProvider(previous, 'manual', providers)).toEqual({
      providerId: 'manual', baseUrl: '', apiKey: null, model: '',
    });
    expect(connectionDraftForProvider(previous, 'unknown', providers)).toEqual({
      providerId: 'unknown', baseUrl: '', apiKey: null, model: '',
    });
  });

  it('错误展示保留原句但遮掉回调误带的 API key', () => {
    expect(connectionErrorMessage(new Error('request rejected: super-secret'), 'super-secret'))
      .toBe('request rejected: ***');
    expect(connectionErrorMessage('offline', null)).toBe('offline');
    expect(connectionErrorMessage(new Error(''), '')).toBe('未知原因');
    expect(connectionErrorMessage(new Error('x'.repeat(200)), null).length).toBe(160);
  });
});

describe('AgentConnectionConfig SSR 结构', () => {
  it('供应商选项只来自 props，且根节点承诺 100% 宽度、border-box 与换行', () => {
    const markup = render();
    expect(markup).toContain('Alpha Cloud');
    expect(markup).toContain('Manual endpoint');
    expect(markup).not.toMatch(/<option value="openai"/);
    expect(markup).not.toMatch(/<option value="deepseek"/);
    expect(tag(markup, 'config')).toContain('width:100%');
    expect(tag(markup, 'config')).toContain('max-width:100%');
    expect(tag(markup, 'config')).toContain('min-width:0');
    expect(tag(markup, 'config')).toContain('box-sizing:border-box');
    expect(tag(markup, 'config')).toContain('flex-wrap:wrap');
  });

  it('自定义模式显示有 label 的接口地址，预设模式隐藏该输入', () => {
    const custom = render();
    expect(tag(custom, 'baseurl')).toContain('type="url"');
    expect(custom).toMatch(/<label[^>]*>接口地址<\/label>/);
    expect(custom).toContain('https://manual.test/v1');

    const preset = render({ draft: { ...draft, providerId: 'alpha', baseUrl: 'https://alpha.test/v1' } });
    expect(preset).not.toContain('data-workbench-ai-connection-baseurl');
  });

  it('已设密钥不回显：password 值为空、保留清除入口，不把存量密钥写进 DOM', () => {
    const markup = render({ apiKeyPresent: true });
    const key = tag(markup, 'apikey');
    expect(key).toContain('type="password"');
    expect(key).toContain('value=""');
    expect(key).toContain('autoComplete="new-password"');
    expect(markup).toContain('data-workbench-ai-connection-apikey-clear');
    expect(markup).not.toContain('stored-secret');
    expect(markup).not.toContain('super-secret');
  });

  it('模型输入使用 datalist，候选来自 props.models 与所选供应商预设且允许自定义值', () => {
    const markup = render({ draft: { ...draft, providerId: 'alpha' } });
    expect(tag(markup, 'model')).toContain('list=');
    expect(tag(markup, 'model')).toContain('value="custom-model"');
    expect(markup).toContain('data-workbench-ai-connection-models');
    expect(markup).toContain('value="shared"');
    expect(markup).toContain('Shared model');
    expect(markup).toContain('value="global-1"');
    expect(markup).toContain('value="alpha-1"');
  });

  it('所有控件具备稳定选择器、可读 label，测试与保存按钮俱备', () => {
    const markup = render();
    for (const name of ['provider', 'baseurl', 'model', 'apikey', 'apikey-clear', 'test', 'save']) {
      expect(tag(markup, name)).toContain(`data-workbench-ai-connection-${name}`);
    }
    for (const label of ['供应商', '接口地址', '模型', '密钥']) expect(markup).toContain(`>${label}</label>`);
    expect(markup).toContain('>测试连接</button>');
    expect(markup).toContain('>保存并启用</button>');
  });

  it('模型目录错误可读且不锁死手输模型', () => {
    const markup = render({ modelsError: 'directory offline' });
    expect(markup).toContain('data-workbench-ai-connection-models-error');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('directory offline');
    expect(markup).toContain('仍可手动填写模型');
  });
});
