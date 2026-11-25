// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  files: {} as Record<string, string>,
  bindings: {} as Record<string, string>,
  rpc: vi.fn(),
  materialize: vi.fn(),
  readSource: vi.fn(),
}));

vi.mock('../../src/lib/host/vscodeHost', () => ({ rpc: state.rpc }));
vi.mock('../../src/lib/host/desktop', () => ({
  bridgeReadSource: state.readSource,
  bridgeReadSources: vi.fn(async (rels: string[]) => new Map(rels.map((rel) => [rel, state.files[rel] ?? null]))),
  bridgeMaterializeBindings: state.materialize,
}));
vi.mock('../../src/lib/host/host', () => ({
  getHost: async () => ({
    getAllBindings: async (doc: string) => {
      const parts = doc.split('/');
      parts.pop();
      const dirs = [''];
      for (let i = 1; i <= parts.length; i++) dirs.push(parts.slice(0, i).join('/'));
      return Object.fromEntries(Object.entries(state.bindings).filter(([key]) => {
        if (!key.includes('::')) return true;
        const hostParts = key.slice(0, key.lastIndexOf('::')).split('/');
        hostParts.pop();
        return dirs.includes(hostParts.join('/'));
      }));
    },
  }),
}));
vi.mock('../../src/i18n', () => ({
  t: (key: string, params?: Record<string, string | number>) =>
    Object.entries(params ?? {}).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), key),
}));

import { compileSourceViaBridge } from '../../src/lib/bridgeCompile';

beforeEach(() => {
  state.files = {};
  state.bindings = {};
  state.rpc.mockReset().mockResolvedValue({ done: [] });
  state.materialize.mockReset().mockResolvedValue({ done: [] });
  state.readSource.mockReset().mockImplementation(async (rel: string) => {
    const content = state.files[rel];
    if (content === undefined) throw new Error(`missing ${rel}`);
    return { name: rel, content };
  });
});

describe('桌面编译入口自动生成目录配置', () => {
  it('先只补配置，再逐层固化传递依赖；RPC 只收 doc/configOnly', async () => {
    state.files = {
      'src/top.v': 'module top(); child u0(); endmodule\n',
      'lib/child.v': 'module child(); leaf u1(); endmodule\n',
      'lib/leaf.v': 'module leaf(); endmodule\n',
    };
    state.materialize.mockImplementation(async (doc: string) => {
      expect(doc).toBe('src/top.v');
      if (!state.bindings['src/top.v::child']) {
        state.bindings['src/top.v::child'] = 'lib/child.v';
        return { done: ['child → child.v'] };
      }
      if (!state.bindings['lib/child.v::leaf']) {
        state.bindings['lib/child.v::leaf'] = 'lib/leaf.v';
        return { done: ['leaf → leaf.v'] };
      }
      return { done: [] };
    });

    const job = await compileSourceViaBridge('src/top.v');
    expect(job.bindingErrors).toBeUndefined();
    expect(job.files.map((f) => f.name).sort()).toEqual(['lib/child.v', 'lib/leaf.v', 'src/top.v']);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith('materializeBindings', { doc: 'src/top.v', configOnly: true });
    expect(Object.keys(state.rpc.mock.calls[0][1]).sort()).toEqual(['configOnly', 'doc']);
    expect(state.materialize.mock.calls).toEqual([['src/top.v'], ['src/top.v']]);
  });

  it('无缺失绑定 ⇒ 只补配置，不扫描/不重复 materialize', async () => {
    state.files = { 'top.v': 'module top(); endmodule\n' };
    const job = await compileSourceViaBridge('top.v');
    expect(job.bindingErrors).toBeUndefined();
    expect(state.rpc).toHaveBeenCalledWith('materializeBindings', { doc: 'top.v', configOnly: true });
    expect(state.materialize).not.toHaveBeenCalled();
  });

  it('自动解析无进展 ⇒ 保留严格 BINDING_MISSING，不循环写配置', async () => {
    state.files = { 'top.v': 'module top(); unknown u0(); endmodule\n' };
    const job = await compileSourceViaBridge('top.v');
    expect(job.bindingErrors?.join('\n')).toContain('[BINDING_MISSING]');
    expect(state.materialize).toHaveBeenCalledTimes(1);
  });

  it('宿主拒绝补配置 ⇒ 编译直接失败，⛔ 绕过宿主自行写 root/path/value', async () => {
    state.files = { 'top.v': 'module top(); endmodule\n' };
    state.rpc.mockRejectedValueOnce(new Error('bad table'));
    await expect(compileSourceViaBridge('top.v')).rejects.toThrow('bad table');
    expect(state.readSource).not.toHaveBeenCalled();
    expect(state.materialize).not.toHaveBeenCalled();
  });
});
