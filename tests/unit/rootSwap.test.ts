/**
 * 批次⑮／§6-B：同窗换根的失败文案映射（纯逻辑真跑）＋ 四颗拒单码与 Rust 侧对账（源码钉）。
 * 用户红线：换根失败⛔「一句了事」——每颗码要说出下一步做什么；且⛔ 让用户猜旧根有没有坏（那句"旧根原样保留"必须在场）。
 * 码名册对账：改一边忘另一边（Rust 打头的小码 ↔ TS ROOT_SWAP_CODES）＝假文案，这里钉死。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ROOT_SWAP_CODES, isSwapRejection, swapFailureMessage, swapHintFor } from '../../src/app/rootSwap';

describe('批次⑮：换根失败文案映射（swapFailureMessage）', () => {
  it('① 四颗码都出可操作提示，且各不同（⛔ 一句通用话糊四档）', () => {
    const hints = ROOT_SWAP_CODES.map((c) => swapHintFor(c));
    expect(new Set(hints).size).toBe(4);
    for (const h of hints) expect(h.length).toBeGreaterThan(4);
  });

  it('② 每颗码的整句都带：宿主原话（剥码前缀）＋提示＋"旧根原样保留"（⛔ 让用户猜有没有坏）', () => {
    for (const c of ROOT_SWAP_CODES) {
      const msg = swapFailureMessage(`${c}: 宿主那句真因`);
      expect(msg).toContain('宿主那句真因');   // 真话⛔ 被话术盖掉
      expect(msg).not.toContain(`${c}:`);      // 码前缀剥掉（那是给机器的，⛔ 上屏）
      expect(msg).toContain('旧根原样保留');
    }
  });

  it('③ 认不出的码＝诚实腿（提示"没点名原因"，原话照带，⛔ 编一个假原因）', () => {
    const msg = swapFailureMessage('some-new-code: 看不懂的宿主话');
    expect(msg).toContain('看不懂的宿主话');
    expect(msg).toContain('旧根原样保留');
    expect(swapHintFor('')).toContain('没点名原因');
  });

  it('④ isSwapRejection：已知码认、未知不认（⛔ 把"命令没注册"冒充换根失败）', () => {
    for (const c of ROOT_SWAP_CODES) expect(isSwapRejection(`${c}: x`)).toBe(true);
    expect(isSwapRejection('unknown command swap_project_root')).toBe(false);
    expect(isSwapRejection('root-not-readable')).toBe(false);   // 没冒号＝不是信封
  });

  it('⑤ 码名册与 Rust 侧对账（main.rs 的 why 打头逐颗在场——改一边忘另一边当场红）', () => {
    const rs = readFileSync('src-tauri/src/main.rs', 'utf8');
    for (const c of ROOT_SWAP_CODES) {
      expect(rs.includes(`${c}: `)).toBe(true);
    }
  });
});
