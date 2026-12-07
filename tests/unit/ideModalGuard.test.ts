/**
 * R497 P0-5/P0-7（wb34 UI 全面深度审查）：模态层占线守卫＋crashBoot StrictMode 修复的接线钉。
 *  · P0-7：CommandContext 增 modalOpen 读数（palette/设置页投影）；全局 keydown **首行**占线即返
 *    ——模态层自己管键盘，后台命令键（Ctrl+B/P/J…）⛔ 翻面板叠到对话框上。quickInput 队列
 *    notify 只催 Layer 重渲染、壳的 ctx 不跟着重算＝onKey 现读 getActiveRequest（⛔ 读旧账）。
 *  · P0-5：crashBootRef 占旗挪进定时器回调——StrictMode 双跑「首跑占旗＋cleanup 杀表」＝二跑
 *    被旗挡死，崩溃恢复确认**永不弹**。占旗＝表活着跑完这拍才算 boot。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string => {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};

describe('P0-7：模态层占线守卫', () => {
  it('CommandContext 有 modalOpen 读数（可选——注册表单测的假 ctx 不必补）', () => {
    expect(read('src/app/commands/registry.ts')).toContain('modalOpen?: boolean;');
  });
  it('ctx 投影 palette/设置页开＝modalOpen（宿主 state 两颗真源）', () => {
    expect(read('src/app/IdeShell.tsx')).toContain('modalOpen: palette.open || settingsOpen,');
  });
  it('全局 keydown 首行占线即返（quickInput 队列现读——notify 不催壳重算 ctx）', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell).toContain('if (ctxRef.current.modalOpen || getActiveRequest() !== null) return;');
    // 守卫必须在解析之前（先 resolve 后守卫＝命令照跑，白拦）
    const guardAt = shell.indexOf('if (ctxRef.current.modalOpen || getActiveRequest() !== null) return;');
    const resolveAt = shell.indexOf('resolveKeybinding(e, ctxRef.current, platform)');
    expect(guardAt, '守卫行缺席').toBeGreaterThanOrEqual(0);
    expect(resolveAt, '解析行缺席').toBeGreaterThan(guardAt);
  });
  it('getActiveRequest 从 quickInput 服务引入（⛔ 自造第二颗队列读数）', () => {
    expect(read('src/app/IdeShell.tsx')).toMatch(/import \{[^}]*getActiveRequest[^}]*\} from '\.\/quickInput\/quickInputService';/);
  });
});

describe('P0-5：crashBoot 旗挪进定时器回调（StrictMode 双跑修复）', () => {
  it('占旗全文件唯一且只在 setTimeout 回调里打（首跑被 cleanup 杀表＝不占旗，二跑重摆表）', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell.match(/crashBootRef\.current = true;/g)?.length).toBe(1);
    // UI-37 之后回调先判「别窗是否还活着／是否正常关窗」，确认真要发问才占旗；旗仍须在
    // 定时器体内、且在 showConfirm 之前（占旗＝这拍确实走到恢复问句，而不是被早退分支误占）。
    const timerAt = shell.indexOf('const timer = setTimeout(');
    const timerEnd = shell.indexOf('}, forcedRecovery ? 0 : HEARTBEAT_MS + 1000);', timerAt);
    expect(timerAt, '定时器缺席').toBeGreaterThanOrEqual(0);
    expect(timerEnd, '定时器收尾缺席').toBeGreaterThan(timerAt);
    const timerBody = shell.slice(timerAt, timerEnd);
    const flagAt = timerBody.indexOf('crashBootRef.current = true;');
    const confirmAt = timerBody.indexOf('await showConfirm(');
    expect(flagAt, '旗不在定时器体内').toBeGreaterThanOrEqual(0);
    expect(confirmAt, '恢复确认缺席').toBeGreaterThan(flagAt);
  });
});
