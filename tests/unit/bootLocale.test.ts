import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// ⚠ 两颗 mock 都⛔ 动实现，只把"问宿主"那一拍换成可数的桩：`localeSeed` 才是这颗判断的主人。
vi.mock('../../src/lib/host/desktop', () => ({
  isDesktopShell: vi.fn(() => false),
  bridgeConfigProvenance: vi.fn(() => Promise.resolve({})),
}));

import { localeSeed, bootLocale } from '../../src/lib/host/locale';
import { isDesktopShell, bridgeConfigProvenance } from '../../src/lib/host/desktop';

const mockedIsDesktop = vi.mocked(isDesktopShell);
const mockedProvenance = vi.mocked(bridgeConfigProvenance);

describe('R200／束22／#158：桌面壳那颗语言设置的渲染前进路', () => {
  it('①localeSeed 只认工程显式写的那两族（桌面⛔ IDE 显示语言可问⇒认不得＝"没说"）', () => {
    expect(localeSeed('en')).toEqual({ token: 'en', ignored: null });
    expect(localeSeed('zh-CN')).toEqual({ token: 'zh-cn', ignored: null });
    expect(localeSeed('ZH-Hant-TW')).toEqual({ token: 'zh-cn', ignored: null });   // 主人先归一到 `zh-CN`，写入点再小写
    expect(localeSeed('auto')).toEqual({ token: null, ignored: null });   // contributes 里的 default
    expect(localeSeed(null)).toEqual({ token: null, ignored: null });
    expect(localeSeed('')).toEqual({ token: null, ignored: null });
  });

  it('②认不得的原文要带得出来（⛔ 静默丢掉），但⛔ 拿它当上屏值', () => {
    expect(localeSeed('fr')).toEqual({ token: null, ignored: 'fr' });
    expect(localeSeed('"><script/x>')).toEqual({ token: null, ignored: '"><script/x>' });
  });

  it('③写入点那把闸⛔ 是装饰：主人都放行的形状，还得过 `[A-Za-z0-9_-]{1,20}`', () => {
    // 一颗"看起来像 zh*"而实为敌意串的输入：主人只按前缀判，所以这一格只能由写入点挡住。
    expect(localeSeed('zh" onload=x')).toEqual({ token: null, ignored: 'zh" onload=x' });
    expect(localeSeed('en<script>').ignored).toBe('en<script>');
    expect(localeSeed('a'.repeat(40)).token).toBeNull();
  });

  it('④⛔ 宿主化环境（浏览器预览／闸门）：⛔ 问宿主，直接交回唯一读者（那颗桥⛔ 在场的时侯⛔ 白等）', async () => {
    mockedIsDesktop.mockReturnValue(false);
    mockedProvenance.mockClear();
    await expect(bootLocale()).resolves.toBeUndefined();
    expect(mockedProvenance).not.toHaveBeenCalled();
  });

  it('⑤桥抛错／桥不回：bootLocale 一定落地（⛔ 把整张界面锁在一次问话上＝名册 745 那一族）', async () => {
    mockedIsDesktop.mockReturnValue(true);
    mockedProvenance.mockImplementationOnce(() => Promise.reject(new Error('HANDLER_ERROR')));
    await expect(bootLocale(5)).resolves.toBeUndefined();

    mockedProvenance.mockImplementationOnce(() => new Promise<never>(() => { /* 永不回话 */ }));
    const t0 = Date.now();
    await expect(bootLocale(5)).resolves.toBeUndefined();
    expect(Date.now() - t0).toBeLessThan(600);   // 有界：预算到了就走，⛔ 等那颗桥
  });

  it('⑥三颗出厂入口都挂在 `bootLocale` 上（漏一颗＝那颗窗永远读不到设置），闸门那张 harness 照旧直接 initLocale', () => {
    for (const p of ['src/app/main.tsx', 'src/canvas/main.tsx', 'src/doc/main.tsx']) {
      const t = readFileSync(p, 'utf8');
      expect(t, `${p} 没挂 bootLocale`).toContain('bootLocale()');
      expect(t, `${p} 退回"渲染后再问"那一形`).not.toMatch(/^initLocale\(\);/m);
    }
    // 闸门那张 harness⛔ 宿主可问（无头环境），照旧走唯一读者——这句是**例外**，写在测试里免得被"顺手统一"。
    expect(readFileSync('src/gates/main.tsx', 'utf8')).toContain('initLocale()');
  });
});
