/**
 * R583 闸：第三方 dockview 的内置文案必须被我们的 messages 表整体接管。
 * 起因＝真窗实测（`tests/p101-ai-closure-real-gate.cjs eval`）在**中文壳**里量到
 * `.dv-default-tab-action` 的 `aria-label="Close 欢迎"`／`"Close AI 面板"`，且上游
 * `DEFAULT_MESSAGES` 那一族 aria-live 播报（`bitmix.v opened` 等）每次开档关页都念给用户——
 * i18n 完备性闸只扫我们源码里的 `t(字面量)`，⛔ 看得见第三方默认串，所以这类洞不会自己红。
 * 本族判据：① 键面与上游同集（升版加键当场红＝提醒补覆盖）② 双语各跑一遍读数
 * ③ **zh 档⛔ 混进上游英文、en 档⛔ 混进中文**（两个方向都要死，W19 只治了一个方向）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setLocaleForTest, getLocale } from '../../src/i18n';
import { dockviewMessages, VvDockviewMessages } from '../../src/app/dockviewMessages';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');
const CJK = /[\u4e00-\u9fa5\u3400-\u4dbf]/;

/** 上游 `DEFAULT_MESSAGES` 的键面正本（dockview-react dist 里那张表，15 颗）。 */
const UPSTREAM_KEYS = [
  'panelOpened', 'panelClosed', 'groupMaximized', 'groupRestored', 'groupFloated', 'groupDocked',
  'groupPoppedOut', 'closeTab', 'closeTabPlain', 'movePickTarget', 'movePickEdge', 'moveCommitted',
  'moveCancelled', 'moveNotAllowed', 'moveFloated',
] as const;

/** 每颗键按上游签名喂一份参数（读数用；新增键不进这张表＝①先红）。
 *  ⚠ 标题实参随档走：插值进去的 tab 名是**用户数据**——拿中文标题去查「en 档⛔ 混中文」＝探针自伤
 *  （R582「点引用没反应」同类错，⛔ 再犯一遍）。 */
const CALLS: Record<(typeof UPSTREAM_KEYS)[number], (m: VvDockviewMessages, title: string) => string> = {
  panelOpened: (m) => m.panelOpened('bitmix.v'),
  panelClosed: (m) => m.panelClosed('bitmix.v'),
  groupMaximized: (m, title) => m.groupMaximized(title),
  groupRestored: (m, title) => m.groupRestored(title),
  groupFloated: (m, title) => m.groupFloated(title),
  groupDocked: (m, title) => m.groupDocked(title),
  groupPoppedOut: (m, title) => m.groupPoppedOut(title),
  closeTab: (m, title) => m.closeTab(title),
  closeTabPlain: (m) => m.closeTabPlain(),
  movePickTarget: (m, title) => m.movePickTarget('bitmix.v', title, 2, 4),
  movePickEdge: (m, title) => m.movePickEdge('left', title),
  moveCommitted: (m, title) => m.moveCommitted('bitmix.v', title, 'left'),
  moveCancelled: (m) => m.moveCancelled(),
  moveNotAllowed: (m) => m.moveNotAllowed(),
  moveFloated: (m, title) => m.moveFloated(title),
};

describe('R583 ①：键面与上游同集（⛔ 留半张表）', () => {
  it('15 键一颗不缺、一颗不多（dockview 升版加键＝这颗先红）', () => {
    setLocaleForTest('zh-CN');
    const keys = Object.keys(dockviewMessages()).sort();
    expect(keys, `键面漂移（上游＝${UPSTREAM_KEYS.length} 颗）`).toEqual([...UPSTREAM_KEYS].sort());
  });
});

describe('R583 ②：双语读数', () => {
  it('zh 档＝关闭钮念「关闭 欢迎」（真窗量到的那颗 `Close 欢迎` 从此上不了屏）', () => {
    setLocaleForTest('zh-CN');
    const m = dockviewMessages();
    expect(m.closeTab('欢迎')).toBe('关闭 欢迎');
    expect(m.closeTabPlain()).toBe('关闭');
    expect(m.panelOpened('bitmix.v')).toBe('bitmix.v 已打开');
    expect(m.groupPoppedOut('欢迎')).toBe('欢迎 已在新窗口打开');
    expect(m.movePickEdge('left', '欢迎'), '落点方位⛔ 交英文裸词 left').toContain('左侧');
    expect(m.movePickEdge('center', '欢迎')).toBe('移入 欢迎。方向键改位置，回车确认，Esc 返回。');
  });
  it('en 档＝与上游同话（覆盖⛔ 把英文壳改成中文）', () => {
    setLocaleForTest('en');
    const m = dockviewMessages();
    expect(m.closeTab('Welcome')).toBe('Close Welcome');
    expect(m.closeTabPlain()).toBe('Close');
    expect(m.panelOpened('bitmix.v')).toBe('bitmix.v opened');
    expect(m.groupPoppedOut('Welcome')).toBe('Welcome opened in a new window');
    expect(m.movePickEdge('left', 'Welcome')).toBe('Split left of Welcome. Arrows to change, Enter to confirm, Escape to go back.');
  });
});

describe('R583 ③：两个方向的混语言都要死（W19 只治了「裸中文」这一半）', () => {
  /** 上游默认串的特征词——zh 档任何一颗输出里出现＝接管漏了。 */
  const UPSTREAM_EN = /\b(Close|opened|closed|maximized|restored|floated|docked|Move cancelled|not allowed|Tab into|Split|left|right|top|bottom|center|of)\b/;
  it('zh 档 15 颗全过：⛔ 残留上游英文', () => {
    setLocaleForTest('zh-CN');
    const m = dockviewMessages();
    const bad = UPSTREAM_KEYS.filter((k) => UPSTREAM_EN.test(CALLS[k](m, '欢迎')));
    expect(bad, `zh 档仍念英文：${bad.join('/')}`).toEqual([]);
  });
  it('en 档 15 颗全过：⛔ 混进中文', () => {
    setLocaleForTest('en');
    const m = dockviewMessages();
    const bad = UPSTREAM_KEYS.filter((k) => CJK.test(CALLS[k](m, 'Welcome')));
    expect(bad, `en 档混中文：${bad.join('/')}`).toEqual([]);
  });
});

describe('R583 ④：接线与文案主人', () => {
  it('IdeShell 把表交给官方 prop（⛔ 自造 tab 组件改文案；R1041：表引用必须稳定）', () => {
    const shell = read('src/app/IdeShell.tsx');
    expect(shell, '<DockviewReact> 接稳定 messages 表').toContain('messages={dvMessages}');
    expect(shell, 'messages 用 useMemo 稳定（语言变才换表）').toContain('const dvMessages = useMemo(() => dockviewMessages(), [locale]);');
  });
  it('表内每颗都走 t()（⛔ 硬编码句子＝en 壳直读中文，W19 反向病）', () => {
    const src = read('src/app/dockviewMessages.ts').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    const bare = (src.match(/=>\s*['"`]/g) ?? []).length;
    expect(bare, `裸返回字面量 ${bare} 处（每颗都必须过 t()）`).toBe(0);
    expect((src.match(/\bt\(/g) ?? []).length, '每颗键各一次 t()（15 键＋方位 5 颗）').toBeGreaterThanOrEqual(15);
  });
  it('方位表四向＋中央键齐（zh 句子由这些键拼）', () => {
    setLocaleForTest('zh-CN');
    const zh = [dockviewMessages().movePickEdge('left', 'X'), dockviewMessages().movePickEdge('right', 'X'),
      dockviewMessages().movePickEdge('top', 'X'), dockviewMessages().movePickEdge('bottom', 'X')];
    for (const s of zh) expect(s, `方位拼形：${s}`).toMatch(/左侧|右侧|上侧|下侧/);
    setLocaleForTest(getLocale());
  });
});
