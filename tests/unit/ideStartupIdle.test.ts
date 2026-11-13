/**
 * R457 性能：启动关键路径上**不再同步全量走树**。
 *
 * 旧形 `useEffect(() => { ...; runQuickWalk(); }, [status?.projectRoot])` 在挂载那一帧
 * 就起整棵工程树的扫描，与首屏渲染/编辑器装载抢同一帧（大工程＝「启动窗口极慢」）。
 * 现改为浏览器空闲帧 + 2s 保底 + 换根/卸载取消未开跑的腿。
 *
 * 源码钉而非真机计时：本格要防的是「有人为了让 Ctrl+P 更快把同步调用加回来」——
 * 真机帧率归 perfBaseline 那族，这里只钉结构不回潮。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(__dirname, '..', '..', 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R457 启动预热走树：空闲帧化，⛔ 回同步', () => {
  it('预热 effect 里用 requestIdleCallback，且有 timeout 保底与取消清理', () => {
    const i = src.indexOf('// 预热走树：工程根就位即开走');
    expect(i, '预热 effect 找不到').toBeGreaterThan(0);
    const body = src.slice(i, i + 1400);
    expect(body, '没走空闲帧＝启动那一帧又被全量走树占了').toContain('requestIdleCallback');
    expect(body, '空闲永不来时清单要备好（2s 保底）').toContain('timeout: 2000');
    expect(body, '换根/卸载要取消未开跑的腿').toContain('cancelIdleCallback');
    expect(body, '老宿主要有 setTimeout 回落').toContain('setTimeout');
    expect(body, '回落定时器也要清').toContain('clearTimeout');
    // 反件：effect 体里不许再出现「直接同步调用」那一句
    expect(body, '同步预热回来了＝本格红').not.toMatch(/^\s*runQuickWalk\(\);\s*$/m);
  });

  it('换根哨兵仍在（runId 自灭那条腿没被这刀碰掉）', () => {
    expect(src, '旧腿按 runId 自灭的守卫不在了').toContain('my !== quickRunId.current');
  });
});
