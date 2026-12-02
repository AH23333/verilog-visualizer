/**
 * 批次⑮／§6-B：同窗换根的失败文案映射（纯逻辑真跑）＋ 拒单码与 Rust 侧对账（源码钉）。
 * 用户红线：换根失败⛔「一句了事」——每颗码要说出下一步做什么；且⛔ 让用户猜旧根有没有坏（那句"旧根原样保留"必须在场）。
 * 码名册对账：改一边忘另一边（Rust 打头的小码 ↔ TS ROOT_SWAP_CODES）＝假文案，这里钉死。
 * R666a：`root-empty` 撤闸退役（IDE 语义——打开任意目录含空合法）——本钉同时是「不许回闸」的证人：
 * 名册里多出一颗 root-empty＝Rust 侧没有 `root-empty: ` 信封，⑤ 的逐颗对账当场红。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { ROOT_SWAP_CODES, isSwapRejection, swapFailureMessage, swapHintFor } from '../../src/app/rootSwap';

describe('批次⑮：换根失败文案映射（swapFailureMessage）', () => {
  it('① 每颗码都出可操作提示，且各不同（⛔ 一句通用话糊多档）', () => {
    const hints = ROOT_SWAP_CODES.map((c) => swapHintFor(c));
    expect(ROOT_SWAP_CODES, 'R666a 撤闸后名册三颗').toEqual(['root-not-readable', 'root-not-directory', 'watcher-failed']);
    expect(new Set(hints).size).toBe(ROOT_SWAP_CODES.length);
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

/**
 * UI 拉齐批 B76：错误那句必须**分行**——真窗账＝那张 notice 是 `max-width:420px` ＋ `white-space:pre-line`
 * （`src/app/notice.ts:78`），而旧形把「原因＋下一步＋安全声明」用句号串成一整段（当年某颗
 * 55 字 hint・R666a 已退役）⇒ 12px/1.5 下 7~9 行连续灰字，最要紧的「下一步」埋在中间。
 */
describe('R589（C）：换根失败那句分三段', () => {
  it('三段各占一行，且顺序＝原因 → 下一步 → 旧根安全声明', () => {
    const msg = swapFailureMessage('root-not-directory: 宿主那句真因');
    const lines = msg.split('\n');
    expect(lines.length, '⛔ 挤成一行＝下一步埋在长段里').toBe(3);
    expect(lines[0]).toContain('宿主那句真因');
    expect(lines[1], '第二行必须是那颗码的可操作提示').toBe(swapHintFor('root-not-directory'));
    expect(lines[2]).toContain('旧根原样保留');
  });

  it('整句里⛔ 出现裸换行字符进词条（分段在运行时拼，表里不留多行字面量）', () => {
    const src = readFileSync('src/app/rootSwap.ts', 'utf8').replace(/\r\n/g, '\n');
    expect(src).toContain("].join('\\n');");
    const en = readFileSync('src/i18n/en.ts', 'utf8');
    expect(en, '旧那一整句键没退役＝i18n 双向闸会当孤儿').not.toContain("'换根失败：{why}。{hint}");
    expect(en).toContain("'换根失败：{why}'");
    expect(en).toContain("'（旧根原样保留，一切照常。）'");
  });
});

/**
 * R589（C）：开窗决策那几路事实的成句——共用一颗、分段、两壳接线。
 */
describe('R589（C）：openOutcomeText（每路一行，⛔ 两处各写一遍）', () => {
  it('每路各占一行；空路不进（⛔ 攒出空行墙）；全空＝空串', async () => {
    const { openOutcomeText } = await import('../../src/app/openWindowDecision');
    const text = openOutcomeText({
      canceled: false,
      honest: '这扇窗没接换根',
      swapError: '换根失败：宿主那句真因',
      rememberWhy: '盘没写动',
    } as never);
    const lines = text.split('\n');
    expect(lines.length, '三路在场＝三行（⛔ 用「；」拼成一段墙）').toBe(3);   // swapWarning 缺席不进
    expect(lines[0]).toBe('这扇窗没接换根');
    expect(lines[1]).toBe('换根失败：宿主那句真因');
    expect(lines[2]).toContain('记住的选择没写成');
    expect(openOutcomeText({ canceled: true } as never)).toBe('');
  });

  it('两处调用点都交共用那颗（⛔ 各自再列 bits 名册；那张脸的换行尺也得在场）', () => {
    const ide = readFileSync('src/app/IdeShell.tsx', 'utf8');
    const home = readFileSync('src/app/Home.tsx', 'utf8');
    expect(ide).toContain('const text = openOutcomeText(r);');
    expect(ide, '旧形还在＝桌面 toast 仍是一坨墙').not.toMatch(/bits\.join\('；'\)/);
    expect(home).toContain('setOpenLine(openOutcomeText(r) || null)');
    expect(home).not.toMatch(/bits\.join\('；'\)/);
    expect(home, '首页那条 note 不吃换行＝分了段也白分').toContain("data-home-open-note style={{ marginTop: 6, whiteSpace: 'pre-line' }}");
  });
});
