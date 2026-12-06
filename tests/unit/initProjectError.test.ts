import { describe, expect, it } from 'vitest';
import { initProjectFailure } from '../../src/app/initProjectError';

describe('R1039：初始化接口被裁＝人话', () => {
  it('API_SURFACE_DENIED＋initProject 翻成人话，原始串只进 detail', () => {
    const raw = '[API_SURFACE_DENIED] initProject（host.initProject）在这份工程里被裁掉了 rpc 端点：生效账＝<工程根>/.vv/api.json，要放开就改那份档';
    const out = initProjectFailure(raw);
    expect(out.message).toContain('这个工程没有启用「初始化 .vv 骨架」的接口');
    expect(out.message).not.toContain('API_SURFACE_DENIED');
    expect(out.detail).toBe(raw);
  });

  it('其它错误原样返回，不硬套初始化话术', () => {
    expect(initProjectFailure('磁盘只读')).toEqual({ message: '磁盘只读', detail: null });
  });
});
