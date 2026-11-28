/**
 * R590（#19）：`reviewIo`——逐块审阅面三条动手腿的能力分岔。
 *
 * 立案真值（⛔ 凭印象）：`PROVIDER_CAPS.vscode = ['domainRead','write']`（capabilities.ts 的
 * provider 合同），而 `readAnyText`/`deletePath` 都在 deskLocal 族（`tests/unit/vscodeShell.test.ts`
 * 的 `DESK_LOCAL_RPC`＝扩展壳直摸＝运行期宿主拒单）。旧代码把这三颗桥**无条件**调用，等于假定
 * 「每张脸都长在桌面壳」——本档把这层假定交回能力表。
 *
 * 这颗尺子要咬住的错误（逐条对应该档的三条口径）：
 *  ① 扩展壳那一路改回 `readAnyText`＝看着像坏掉（按一次钮报一条运行期拒单）；
 *  ② 桌面那一路退成 `readText`＝门面写落在编译域外（.json/Cargo.toml）时读不到盘上现文＝
 *     对质腿失效，回退会盖掉用户后来的改动（R497 G-1 最忌的那一发）；
 *  ③ 给没有 `crud` 的壳交回一颗 `del`＝卡片摆出「丢弃这份新文件」而那点必然打空；
 *  ④ 读腿失败被吞成空串＝`assertLiveMatches` 拿空串对质＝「盘上就是空」的假象。
 */
import { describe, expect, it, vi, type Mock } from 'vitest';
import { PROVIDER_CAPS } from '../../src/lib/fileService/capabilities';
import { reviewIo } from '../../src/app/reviewIo';
import type { IFileService } from '../../src/lib/fileService/types';

/** 只装 reviewIo 会碰的四颗方法＋id，其余以 `as unknown as` 补齐（本档⛔ 调它们＝调了要现形）。 */
function fakeShell(id: 'tauri' | 'vscode'): IFileService & Record<string, ReturnType<typeof vi.fn>> {
  const svc = {
    id,
    readText: vi.fn(async (path: string) => ({ name: path, content: `domain:${path}` })),
    readAnyText: vi.fn(async (path: string) => ({ name: path, content: `any:${path}` })),
    writeText: vi.fn(async (path: string) => ({ path, bytes: 1, created: false, version: 2 })),
    deletePath: vi.fn(async (path: string) => ({ path, trash: true })),
  };
  return svc as unknown as IFileService & Record<string, ReturnType<typeof vi.fn>>;
}

describe('R590 reviewIo：动手腿按 PROVIDER_CAPS 分岔（⛔ 在卡片里再判一次壳）', () => {
  it('① 桌面壳：对质腿＝readAnyText（门面写可落编译域外），⛔ 退成 readText', async () => {
    const svc = fakeShell('tauri');
    const io = reviewIo(svc);
    expect(await io.read('notes/Cargo.toml')).toBe('any:notes/Cargo.toml');
    expect(svc.readAnyText).toHaveBeenCalledWith('notes/Cargo.toml');
    expect(svc.readText).not.toHaveBeenCalled();
  });

  it('② 扩展壳：对质腿＝readText（在册的只有 readSource），⛔ 摸 readAnyText＝运行期宿主拒单', async () => {
    const svc = fakeShell('vscode');
    const io = reviewIo(svc);
    expect(await io.read('examples/alu_top.v')).toBe('domain:examples/alu_top.v');
    expect(svc.readText).toHaveBeenCalledWith('examples/alu_top.v');
    expect(svc.readAnyText).not.toHaveBeenCalled();
  });

  it('③ 删档腿只在有 crud 的壳交回——扩展壳交 undefined（卡片据此不出那张脸）', () => {
    expect(typeof reviewIo(fakeShell('tauri')).del).toBe('function');
    expect(reviewIo(fakeShell('vscode')).del).toBeUndefined();
    // 判据来自能力表本身（本档⛔ 另写一份壳名册；表动了这里当场红）
    expect(PROVIDER_CAPS.vscode).not.toContain('crud');
    expect(PROVIDER_CAPS.vscode).not.toContain('anyText');
    expect(PROVIDER_CAPS.tauri).toContain('crud');
  });

  it('桌面 del 腿真打 deletePath，回包原样交回（⛔ 卡片猜形状）', async () => {
    const svc = fakeShell('tauri');
    const io = reviewIo(svc);
    await io.del?.('examples/tmp_new.v');
    expect(svc.deletePath).toHaveBeenCalledWith('examples/tmp_new.v');
  });

  it('④ 写回腿两壳同一颗 writeText，且 overwrite＝true（用户亲手点的回退，⛔ 被"已存在"拒单挡住）', async () => {
    for (const id of ['tauri', 'vscode'] as const) {
      const svc = fakeShell(id);
      await reviewIo(svc).write('a.v', 'x');
      expect(svc.writeText).toHaveBeenCalledWith('a.v', 'x', true);
    }
  });

  it('读腿失败照抛（⛔ 吞成空串——空串会被当成「盘上就是空」而盖掉真内容）', async () => {
    const svc = fakeShell('tauri');
    // 假体的 mock 位被 IFileService 的接口签名盖住（交集类型），此处按 Mock 取用
    (svc.readAnyText as unknown as Mock).mockRejectedValueOnce(new Error('[API_NOT_FOUND] readAnyText 没读: 目录'));
    await expect(reviewIo(svc).read('some/dir')).rejects.toThrow(/API_NOT_FOUND/);
  });
});
