/**
 * UI 拉齐批 B2b/B2c：源码编辑器「语言模式＋缩进宽度」——VS Code 状态栏那两颗的最小正形。
 *
 * 为什么独立一颗：流程（现读→快选→切→记忆）是纯壳逻辑，状态栏两颗读数钮与命令面板共用
 * 这颗主人（gotoLine.ts 同款格局）；真源在 Monaco model（workbenchFocus 台账臂现读⛔ 快照），
 * 这里只管「选哪颗」与「记哪儿」，⛔ 第二份语言/缩进真相。
 *
 * 记忆口径（照 VS Code，⛔ 自发明）：
 *   · 语言模式＝**按文件**记（localStorage 'vvh.wb.langOverrides' {path: lang}——VS Code 的
 *     per-file 语言关联同款）；建格与改名 retarget 时铺回（⛔ 只切当下，重开又回 .v 判据）。
 *   · 缩进宽度＝**全局缺省**记（'vvh.wb.tabSize'——VS Code editor.tabSize 设置语义的最小面）；
 *     切换作用于当前编辑器，新格铺这颗缺省。读档失败/脏值＝null 照实缺席（⛔ 编默认）。
 */
import { t } from '../i18n';
import { showPick, showConfirm, type QuickPickItem } from './quickInput/quickInputService';
import { showNotice } from './noticeService';
import {
  currentFocus, currentFocusPanelId, currentFocusLanguage, setFocusLanguage,
  currentFocusTabSize, setFocusTabSize,
  currentFocusEol, setFocusEol,
  currentFocusInsertSpaces, setFocusInsertSpaces,
  currentFocusEncoding, setFocusEncoding, sourceEditorById,
} from './workbenchFocus';
// B73：编码域（档型/念法/探测判据——⛔ 本文件再写一份）。
import { encodingLabel, type FileEncoding } from './fileEncoding';

// ── 语言模式 ────────────────────────────────────────────────────────────────

/** 可选语言（id＝Monaco language id；显示名走 langLabel，⛔ 两处各译一遍）。 */
export const LANGUAGE_CHOICES = ['verilog', 'systemverilog', 'plaintext', 'markdown', 'json', 'ini'] as const;
export type LanguageId = (typeof LANGUAGE_CHOICES)[number];

/** 语言 id → 状态栏/快选显示名（未知 id＝原样念出——诚实过手，⛔ 编中文名）。 */
export function langLabel(id: string): string {
  if (id === 'verilog') return 'Verilog';
  if (id === 'systemverilog') return 'SystemVerilog';
  if (id === 'markdown') return 'Markdown';
  if (id === 'json') return 'JSON';
  if (id === 'ini') return 'TOML/INI';
  if (id === 'plaintext') return t('纯文本');
  return id;
}

const LANG_OVERRIDE_KEY = 'vvh.wb.langOverrides';

/** 读某路径的语言覆盖（档坏/键坏＝null 照实缺席）。 */
export function readLangOverride(path: string): string | null {
  try {
    const raw = localStorage.getItem(LANG_OVERRIDE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, unknown> | null;
    const v = map?.[path];
    return typeof v === 'string' && (LANGUAGE_CHOICES as readonly string[]).includes(v) ? v : null;
  } catch { return null; }
}

/** 写某路径的语言覆盖（写不进＝本窗内仍生效——THEME_KEY 同档纪律）。 */
export function writeLangOverride(path: string, lang: string): void {
  try {
    const raw = localStorage.getItem(LANG_OVERRIDE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    map[path] = lang;
    localStorage.setItem(LANG_OVERRIDE_KEY, JSON.stringify(map));
  } catch { /* 写不进＝内存里还留着 */ }
}

/** 语言模式快选（状态栏点击／命令 editor.changeLanguageMode 同一颗主人）。 */
export async function pickLanguageInteractive(): Promise<void> {
  const focus = currentFocus();
  if (!focus) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
    return;
  }
  const targetId = currentFocusPanelId();   // UI-144：弹窗期间活动格可能换走，确认后只改这一颗
  const cur = currentFocusLanguage();
  const items: QuickPickItem[] = LANGUAGE_CHOICES.map((id) => ({
    id,
    label: langLabel(id),
    description: id === cur ? t('（当前）') : undefined,
  }));
  const sel = await showPick({ title: t('选择语言模式'), placeHolder: t('语言模式'), items, activeId: cur ?? undefined });
  if (!sel) return;   // Esc＝取消（⛔ 说话）
  if (sel.id === cur) return;   // 选回原档＝no-op（⛔ 白写一份覆盖）
  if (!setFocusLanguage(sel.id, targetId)) {
    showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
    return;
  }
  const targetPath = sourceEditorById(targetId)?.path() ?? focus.path;
  writeLangOverride(targetPath, sel.id);
}

// ── 缩进宽度 ────────────────────────────────────────────────────────────────

/** 快选候选（VS Code 状态栏那颗的三档；档位外的存量值照样念——见 readTabSizePref）。 */
export const TAB_SIZE_CHOICES = [2, 4, 8] as const;
const TAB_SIZE_KEY = 'vvh.wb.tabSize';

/** 读全局缩进缺省（1–8 整数才算数；脏值/读不出＝null 照实缺席⛔ 编默认）。 */
export function readTabSizePref(): number | null {
  try {
    const n = Number(localStorage.getItem(TAB_SIZE_KEY));
    return Number.isSafeInteger(n) && n >= 1 && n <= 8 ? n : null;
  } catch { return null; }
}

/** 写全局缩进缺省（写不进＝本窗内仍生效）。 */
export function writeTabSizePref(n: number): void {
  try { localStorage.setItem(TAB_SIZE_KEY, String(n)); } catch { /* 写不进＝内存里还留着 */ }
}

/** R667n：缩进快选（状态栏点击同一颗主人）——单位两档＋宽度三档同列；
 *  Tab 档宽度念「列宽（制表符）」，⛔ 把制表宽度谎成空格数。 */
export async function pickTabSizeInteractive(): Promise<void> {
  if (!currentFocus()) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
    return;
  }
  const targetId = currentFocusPanelId();
  const cur = currentFocusTabSize();
  const spaces = currentFocusInsertSpaces();
  const tabbed = spaces === false;
  const curUnit = spaces === true ? 'spaces' : spaces === false ? 'tabs' : undefined;
  const items: QuickPickItem[] = [
    { id: 'spaces', label: t('使用空格缩进'), description: spaces === true ? t('（当前）') : undefined },
    { id: 'tabs', label: t('使用制表符缩进'), description: spaces === false ? t('（当前）') : undefined },
    ...TAB_SIZE_CHOICES.map((n) => ({
      id: String(n),
      label: tabbed ? t('{n} 列宽（制表符）', { n }) : t('{n} 个空格', { n }),
      description: n === cur ? t('（当前）') : undefined,
    })),
  ];
  const activeId = cur === null ? curUnit : String(cur);
  const sel = await showPick({ title: t('选择缩进'), placeHolder: t('缩进单位与宽度'), items, activeId });
  if (!sel) return;
  if (sel.id === 'spaces' || sel.id === 'tabs') {
    const on = sel.id === 'spaces';
    if (on === spaces) return;
    if (!setFocusInsertSpaces(on, targetId)) {
      showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
      return;
    }
    writeInsertSpacesPref(on);
    return;
  }
  const n = Number(sel.id);
  if (!Number.isFinite(n) || n === cur) return;
  if (!setFocusTabSize(n, targetId)) {
    showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
    return;
  }
  writeTabSizePref(n);
}

// ── B17：行尾序列（LF/CRLF）──────────────────────────────────────────────────

/** 行尾快选（VS Code 状态栏 EOL 那颗——「Select End of Line Sequence」）。
 *  ⚠ ⛔ 记档：EOL 是**文档属性**不是用户偏好（VS Code 同款——切它＝全文档行尾统一＝一次真编辑，
 *    标脏由 model 版本号链自然接住）；候选恒两颗（选回原档＝no-op 但照走 setEOL 也无害——同档 set 是幂等写）。
 *  B73：写前提示（父会话第二件——「这会改写整个文件」说破再动；取消＝一颗不动）。 */
export async function pickEolInteractive(): Promise<void> {
  if (!currentFocus()) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
    return;
  }
  const targetId = currentFocusPanelId();
  const cur = currentFocusEol();
  const choices = ['LF', 'CRLF'] as const;
  const items: QuickPickItem[] = choices.map((id) => ({
    id,
    label: id,
    description: id === cur ? t('（当前）') : undefined,
  }));
  const sel = await showPick({ title: t('选择行尾序列'), placeHolder: t('行尾序列'), items, activeId: cur ?? undefined });
  if (!sel) return;
  if (sel.id === cur) return;
  const ok = await showConfirm({
    title: t('更改行尾序列'),
    message: t('这会改写整个文件——所有行尾统一为 {eol}，保存时落盘。', { eol: sel.id }),
    confirmLabel: t('切换'),
  });
  if (!ok) return;
  if (!setFocusEol(sel.id as 'LF' | 'CRLF', targetId)) {
    showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
  }
}

// ── B73：文件编码（BOM 探针两档——探测面说破见 fileEncoding 头注）──────────────

/** 编码快选（VS Code 状态栏编码那颗的最小正形——两档：UTF-8 / UTF-8 with BOM）。
 *  ⚠ ⛔ 记档：编码是**文档属性**（同 EOL——切换＝插/删 BOM 的一次真编辑，保存时生效）。
 *  写前提示同 EOL 那颗（「这会改写整个文件」——父会话第二件点名）。 */
export async function pickEncodingInteractive(): Promise<void> {
  if (!currentFocus()) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
    return;
  }
  const targetId = currentFocusPanelId();
  const cur = currentFocusEncoding();
  const choices: FileEncoding[] = ['utf-8', 'utf-8-bom'];
  const items: QuickPickItem[] = choices.map((id) => ({
    id,
    label: encodingLabel(id),
    description: id === cur ? t('（当前）') : undefined,
  }));
  const sel = await showPick({ title: t('选择文件编码'), placeHolder: t('文件编码（保存时生效）'), items, activeId: cur ?? undefined });
  if (!sel) return;
  if (sel.id === cur) return;
  const ok = await showConfirm({
    title: t('更改文件编码'),
    message: t('这会改写整个文件——保存时按 {enc} 落盘。', { enc: encodingLabel(sel.id as FileEncoding) }),
    confirmLabel: t('切换'),
    danger: true,
  });
  if (!ok) return;
  if (!setFocusEncoding(sel.id as FileEncoding, targetId)) {
    showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
  }
}

// ── B21：缩进单位（空格/制表符）──────────────────────────────────────────────

const INSERT_SPACES_KEY = 'vvh.wb.insertSpaces';

/** 读全局单位缺省（'0'/'1'；脏值/缺档＝null——建格铺档的 fallback 是 Monaco 缺省〔true＝空格〕）。 */
export function readInsertSpacesPref(): boolean | null {
  try {
    const v = localStorage.getItem(INSERT_SPACES_KEY);
    if (v === '0') return false;
    if (v === '1') return true;
    return null;
  } catch { return null; }
}

/** 写全局单位缺省（写不进＝本窗内仍生效）。 */
export function writeInsertSpacesPref(on: boolean): void {
  try { localStorage.setItem(INSERT_SPACES_KEY, on ? '1' : '0'); } catch { /* 写不进＝内存里还留着 */ }
}

/** 单位快选（VS Code「Select Indentation」的单位半——空格/制表符两档带「（当前）」；
 *  切换＝改**选项**（后续输入按新档）＋记全局缺省（建格铺——tabSize 同族）。
 *  ⛔ 转写存量文档：那是 VS Code「Convert Indentation」命令族的另一块，本块不做——title 说破。 */
export async function pickIndentKindInteractive(): Promise<void> {
  if (!currentFocus()) {
    showNotice(t('没有可切换的活动源码格。'), { severity: 'warn' });
    return;
  }
  const targetId = currentFocusPanelId();
  const cur = currentFocusInsertSpaces();
  const items: QuickPickItem[] = [
    { id: 'spaces', label: t('空格缩进'), description: cur === true ? t('（当前）') : undefined },
    { id: 'tabs', label: t('制表符缩进'), description: cur === false ? t('（当前）') : undefined },
  ];
  const sel = await showPick({
    title: t('选择缩进单位（影响新输入，不转写存量）'),
    placeHolder: t('缩进单位'),
    items,
    activeId: cur === true ? 'spaces' : cur === false ? 'tabs' : undefined,
  });
  if (!sel) return;
  const on = sel.id === 'spaces';
  if (on === cur) return;
  if (!setFocusInsertSpaces(on, targetId)) {
    showNotice(t('目标源码格已关闭或切换，本次修改已取消。'), { severity: 'warn' });
    return;
  }
  writeInsertSpacesPref(on);
}
