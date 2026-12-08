import { cloneElement, Fragment, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  bridgeConfigProvenance, bridgeStatus, bridgeUpdateConfig, bridgeReadAnyText, isDesktopShell,
  type ConfigProvenance, type ShellStatus,
} from '../lib/host/desktop';
import { VV_WRITEABLE, writableLanding, type VVWritableSpec } from '../../shared/hostConfig';
// 批次⑭／§6-B：开窗模式那一族（`window.*` 命名空间，⛔ 归 verilogViz 折叠表）——桌面壳读写走
// `readAnyText`/`writeTextFile` 直改 `.vscode/settings.json` 顶层（与询问框勾「记住」同一颗写主人）。
import { VV_WINDOW_OPEN_MODE } from '../../shared/hostConfig';
import { enumFace } from './settingFace';
import type { OpenKind, OpenWindowMode } from '../../shared/windowOpenMode';
import { loadWindowOpenModes } from '../app/windowOpenModeReader';
import { writeWindowMode } from '../app/openWindowDecision';
// B77：编辑器/文件族（`editor.*`／`files.*` 顶层键——同名命名空间纪律同上；名册/读写/运行档住
//  src/app/editorSettings.ts，本面板只摆行与写回〔行由名册派生，⛔ 手列〕）。
import { EDITOR_SETTING_SPECS, readEditorSettings, setEditorSettingsCurrent, subscribeEditorSettings, type EditorSettingSpec, type EditorSettingsShape } from '../app/editorSettings';
import { localeSeed } from '../lib/host/locale';
import { applyLanguageSetting, t } from '../i18n';
import { imeComposing } from '../app/keyboardGuards';
import { errorText } from '../app/errorText';
// B15：改动判定＋B64：模糊搜/高亮/「只看已修改」（纯逻辑住 settingsSearch.ts——⛔ 面板里再写第二份判据）。
import { searchSpecRows, isModified, highlightParts } from './settingsSearch';
// R456／报障⑨：分类分组（VS Code Settings 的信息架构）——纯算子，见 settingsGroups.ts。
// R466（用户验收⑥）：左栏分类聚焦吃同一颗 settingsGroupOf 判官（⛔ 面板里再写第二份前缀判据）。
import { groupSettingRows, settingsGroupOf, SETTINGS_GROUPS, type SettingsGroupId } from './settingsGroups';
import type { ThemeId } from '../app/themeTokens';

/** R1041：设置壳能注入给快捷键主人的受控搜索面（开格形仍自持，不传即原行为）。 */
type KeybindingsFaceProps = {
  query?: string;
  onQueryChange?: (query: string) => void;
  hideSearch?: boolean;
};

/**
 * R200／#120 前半＋R203／#155 后半：那张"看得见设置"的脸，从只读长出**就地改一颗**。
 *
 * 只读那一半（§8AQ）的规矩原样继承：⛔ 由界面自己拼默认值冒充"用户的配置"（#116 那颗假权威）
 * ——每颗值旁边跟的还是**宿主交回的折法**；⛔ 静默——`ignored` 里每颗键都说得出为什么没认。
 *
 * 可编辑那一半（R203）：改一颗存一颗（per-key commit）——控件一动就走那颗 RPC `updateConfig`，
 * 写前验证在宿主的**写面名册**主人（类型/名单/上下限不合＝拒单带 why，⛔ 写进去再靠 ignored 念——
 * 那是"写成了却没生效"的陷阱形状）。回包＝新鲜 getConfig 同形：一次往返把"改完的那颗"与
 * "整张刷新"都带上。被拒时**那一行**报宿主那句（⛔ 静默回落＝回落的脸是"没改成"，
 * 与 #154「改了没生效」同一族）；行与行互不牵连（⛔ 一颗全局错误条——两行先后被拒会互相盖）。
 *
 * R236／#171 两笔：①**行本身由名册派生**——旧形状在这里逐颗手列了 15 行键名，名册加一颗而列不动
 *  ＝那颗永远没脸（`verilogViz.language` 就是这么在面板隐身一整批的，而它早已有了真读者）；
 *  ②那颗语言键改完**当屏即时换措辞**（R245／#172 翻案——R236 原写的"⛔ 换、下一屏才换"作废）：
 *  `t()` 在调用期读档 ⇒ 写成后 `applyLanguageSetting` 置档广播，入口根的 LocaleLive 整树重渲染——
 *  ⛔ 重载（会丢没保存的画布）、⛔ remount（面板开合保留）；写了⛔ 认的语系时把原文点出来（#158 那句出口，就在这格）。
 *
 * 名字⛔ 同义的两颗读数分得开写：`audit.pending` 在桌面恒 0（一枪一行直写、⛔ 内存缓冲），
 * `audit.ready` 桌面答"账目录在不在盘上"而扩展壳答"开户没开户"（束8 登记的同名⛔ 同义）。
 */

// F3：两表导出＝让 i18n 反向闸（i18n.test.ts「动态键源 ⊆ SHARED_VOCAB」）直接 import 真身，
// ⛔ 测试侧另抄一份（抄件漂移＝闸白搭）。渲染点 t(WHY[k]/SOURCE[k]) 的动态键全从这里出。
export const WHY: Record<string, string> = {
  type: '类型不对',
  range: '超出可用范围',
  enum: '不在名单里',
  unknown: '当前版本没有这个设置项',
};

export const SOURCE: Record<string, string> = {
  'project-file': '工程那份文件',
  'host-settings': 'VS Code 设置（含用户级）',
  defaults: '还没有工程配置文件，当前都是默认值',
  unreadable: '配置文件读取失败',
};

// B64：每颗键的一句话描述——搜索语料＋行下副标题（名册只带类型/默认值不带话，话由界面层出；
// F3 同款动态键登记制：值全进 SHARED_VOCAB＋en.ts，覆盖完备性由 settingsSearch.test.ts 名册钉把守）。
// 语义出处照实：bindings 那颗＝host.ts「auto＝同名兜底／strict＝未录入⛔ 兜底」原话口径。
export const SETTINGS_DESC: Record<string, string> = {
  'compile.topModule': '编译的顶层模块名（空＝自动推断）',
  'compile.yosysOptions': '传给 Yosys 的附加命令行参数',
  'compile.noFlatten': '编译时不平铺设计（保留模块层级）',
  'compile.noOpt': '编译时关闭优化',
  'compile.autoRecompile': '源文件改动后自动重新编译',
  'compile.timeoutMs': '编译最长等待时间（毫秒），超时自动停止',
  'sandbox.gridSize': '画布网格大小',
  'sandbox.showGrid': '在画布上显示网格',
  'sandbox.snapToGrid': '放置器件与连线时吸附到网格',
  'sandbox.wireStyle': '连线走线风格（metro／直角／直线）',
  'sandbox.defaultBits': '新建信号的默认位宽',
  'sandbox.autoStartSim': '编译完成后自动开始仿真',
  'sandbox.simSpeedMs': '仿真步进的时间间隔（毫秒）',
  'sandbox.foldConstants': '编译期折叠常量表达式',
  'bindings.policy': '绑定策略（auto＝同名兜底；strict＝未录入不兜底）',
  'agent.backend': '回答你的 AI 服务',
  'agent.allowShell': '允许 AI 执行终端命令（默认关闭）',
  language: '界面语言（auto＝跟随宿主）',
};

/** 一颗值怎么念：字符串空＝"没说"；布尔/数字照实。⛔ 在这里补默认值（默认由宿主交）。 */
function val(v: unknown): string {
  if (v === undefined || v === null) return '—';
  if (v === '') return t('（空＝没说）');
  if (typeof v === 'boolean') return v ? t('开') : t('关');
  return String(v);
}

/** 名册里的一颗在宿主回包里的落点：折叠那批住「域→叶」，只写那颗（`language`）住 `languageRaw`。
 *  没写时交的是**名册自己**那颗 `def`（⛔ 在这里再打一份默认值，也⛔ 谎称那是用户挑的——出处那行说的是档）。 */
function rowValue(cfg: ConfigProvenance, spec: VVWritableSpec): unknown {
  const { sect, field } = writableLanding(spec.key);
  if (sect && field) {
    return (cfg as unknown as Record<string, Record<string, unknown> | undefined>)[sect]?.[field];
  }
  return spec.key === 'language' ? (cfg.languageRaw ?? spec.def) : undefined;
}

/** 一行＝**写面名册**里的一颗（R236／#171 起由名册派生）。旧形状在这里逐颗手列了 15 行键名——
 *  名册加一颗而这里不动，那颗就永远没脸：`verilogViz.language` 正是这样在面板隐身一整批的。 */
const SPEC_ROWS: readonly VVWritableSpec[] = VV_WRITEABLE;

/** 数字/文本那两种要一颗**本地草稿**的控件：输入途中⛔ 逐键发 RPC（一串半截数字＝一串拒单噪声），
 *  失焦或回车才交一颗。回包换值后草稿跟着宿主的折法走（⛔ 拿本地猜的当真值）。 */
function DraftField({ spec, v, busy, commit, label, invalid, describedBy }: {
  spec: VVWritableSpec; v: unknown; busy: boolean; commit: (value: string | number | boolean) => void; label: string;
  invalid?: boolean; describedBy?: string;
}) {
  const shown = v === undefined || v === null ? '' : String(v);
  const [draft, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(shown); }, [shown, focused]);
  const fire = () => {
    setFocused(false);
    if (spec.type === 'number') {
      const n = Number(draft);
      // 超界同判（EsetDraftField L273 同族——同一面板两半别各判一套：旧形只查数字，超界值
      //  照发 RPC 撞宿主 'range' 拒单＝每颗超界值一颗拒单噪声＋行红闪；名册 min/max 是本地
      //  就有的尺，⛔ 出门）。半截/空数字＝本地噪声，⛔ 出门
      if (draft.trim() === '' || !Number.isFinite(n)
        || (spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) { setDraft(shown); return; }
      if (n !== v) commit(n);
      return;
    }
    if (draft !== shown) commit(draft);   // blankMeansUnset：草稿空串＝"没说"照交（宿主摘键）
  };
  const w = { width: 110, height: 24, boxSizing: 'border-box' as const, background: 'var(--vscode-input-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '1px 4px' };
  return (
    <input
      type={spec.type === 'number' ? 'number' : 'text'}
      data-testid={`set-${spec.key}`}
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      style={w}
      value={draft}
      readOnly={busy}
      aria-disabled={busy || undefined}
      min={spec.type === 'number' ? spec.min : undefined}
      max={spec.type === 'number' ? spec.max : undefined}
      onFocus={() => setFocused(true)}
      onChange={(e) => { if (!busy) setDraft(e.target.value); }}
      onBlur={fire}
      onKeyDown={(e) => {
        if (imeComposing(e.nativeEvent)) return;
        // R667vr：Esc＝撤销这格草稿，别让 blur 把旧草稿提交，也别冒到设置页把整页关掉。
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(shown); return; }
        if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

/** 一颗键的控件：布尔＝开关、enum（数字或字符串）＝下拉、数字＝带上下限的输入框、blankMeansUnset＝文本框。
 *  R589（H）：下拉那三项的**脸**由 `settingFace.enumFace` 现算（⛔ 把名册原码直接当文案），
 *  `value` 照旧＝原码（写回链与 `validateVVWrite` 只认它）。 */
function Control({ spec, v, busy, commit, label, invalid, describedBy }: {
  spec: VVWritableSpec; v: unknown; busy: boolean; commit: (value: string | number | boolean) => void; label: string;
  invalid?: boolean; describedBy?: string;
}) {
  const tid = `set-${spec.key}`;
  if (spec.type === 'boolean') {
    return (
      <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, cursor: busy ? 'default' : 'pointer' }}>
        <input type="checkbox" data-testid={tid} aria-label={label} aria-invalid={invalid || undefined} aria-describedby={describedBy} checked={v === true} aria-disabled={busy || undefined}
          onChange={(e) => { if (!busy) commit(e.target.checked); }} style={{ margin: 0, accentColor: 'var(--vscode-button-background, #0e639c)', opacity: busy ? 0.6 : 1 }} />
      </label>
    );
  }
  if (spec.enumOf) {
    const cur = v === undefined || v === null ? String(spec.def) : String(v);
    return (
      <select data-testid={tid} aria-label={label} aria-invalid={invalid || undefined} aria-describedby={describedBy} value={cur} aria-disabled={busy || undefined}
        style={{ height: 24, background: 'var(--vscode-dropdown-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '1px 2px', opacity: busy ? 0.6 : 1 }}
        onChange={(e) => { if (!busy) commit(spec.type === 'number' ? Number(e.target.value) : e.target.value); }}>
        {spec.enumOf.map((o) => <option key={String(o)} value={String(o)}>{enumFace(spec.key, String(o))}</option>)}
      </select>
    );
  }
  return <DraftField spec={spec} v={v} busy={busy} commit={commit} label={label} invalid={invalid} describedBy={describedBy} />;
}

/**
 * 批次⑭／§6-B：开窗模式那一族（`window.openFoldersInNewWindow` / `openFilesInNewWindow`）。
 * ⚠ 只画桌面壳：这两颗住 VS Code 自家 `window.` 命名空间（⛔ 归 verilogViz 折叠表）。R666f（D-g）起
 * 写侧落**用户层**（localStorage・与询问框勾「记住」同一颗写主人・跨工程恒效）；工程
 * `.vscode/settings.json` 里的顶层平名＝**读侧兼容档**（手写值按 工程>用户 压过，本面板⛔ 再自动写它）。
 * 扩展壳里那颗由 VS Code 宿主自家兑现＝⛔ 在这张面板摆第二张脸（同名两义那族）。
 * p91：吃同一颗搜索判官（eset 区同批抓的「不吃搜索串」同族病——本区仅两行也照滤，⛔ 半残）。
 */
function WindowOpenRows({ query, onlyModified }: { query: string; onlyModified: boolean }) {
  const [modes, setModes] = useState<{ folder: OpenWindowMode; file: OpenWindowMode } | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState<OpenKind | null>(null);
  useEffect(() => { if (isDesktopShell()) void loadWindowOpenModes().then(setModes); }, []);
  if (!isDesktopShell() || !modes) return null;
  const pick = async (kind: OpenKind, value: OpenWindowMode): Promise<void> => {
    setBusy(kind); setWhy(null);
    const e = await writeWindowMode(kind, value);
    if (e) setWhy(e); else setModes((m) => (m ? { ...m, [kind]: value } : m));
    setBusy(null);
  };
  // p91：与宿主配置区同一颗判官（key＋说明两语料；保名册原序 ⛔ 按分重排）。
  const hits = searchSpecRows(
    VV_WINDOW_OPEN_MODE.map((spec) => ({ spec, v: modes[spec.kind] })),
    query,
    { onlyModified, describe: () => t('窗口打开方式：新窗、本窗、每次问') },
  );
  if (query.trim() !== '' && hits.length === 0) return null;   // 滤空＝整节让位（eset 区同款）
  return (
    <div style={{ borderBottom: '1px solid var(--vscode-panel-border, rgba(128,128,128,.35))', padding: '8px 10px' }} data-testid="set-window-open">
      <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('窗口')}</div>
      {hits.map(({ row, keyRanges }) => {
        const s = row.spec;
        return (
        <div key={s.key} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 4 }}>
          <code style={{ minWidth: 0, overflowWrap: 'anywhere' }}><Marked text={s.key} ranges={keyRanges} /></code>
          <select value={modes[s.kind]} aria-disabled={busy === s.kind || undefined}
            aria-label={t('{key} 打开方式', { key: s.key })}
            style={{ height: 24, fontSize: 'var(--vscode-font-size, 13px)', padding: '2px 4px', maxWidth: 160, opacity: busy === s.kind ? 0.6 : 1 }}
            onChange={(e) => { if (busy !== s.kind) void pick(s.kind, e.target.value as OpenWindowMode); }}>
            {s.enumOf.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        );
      })}
      <div style={{ opacity: 0.8, marginTop: 4 }}>{t('本机设置对所有工程生效；工程设置里写了同一项时，以工程设置为准。')}</div>
      {why ? <div data-testid="set-window-why" role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('被拒：{msg}', { msg: why })}</div> : null}
    </div>
  );
}

/** B77：编辑器/文件族设置行（名册派生——读运行档〔boot 已灌/外部改动跟拍〕，写回保形编辑后
 *  setEditorSettingsCurrent 当场广播＝「改完立刻能看到行为变化」。⛔ 只存值不生效。
 *  p91 真机抓的真 bug 修：本区旧形**不吃搜索串**（B64 模糊搜只接管宿主配置区——搜 'grid' 时
 *  本区 13 行全留＝过滤半残）。query/onlyModified 由面板传入，同一颗 searchSpecRows 判官。 */
function EditorSettingsRows({ query, onlyModified }: { query: string; onlyModified: boolean }) {
  const [shape, setShape] = useState<EditorSettingsShape>({});
  const [why, setWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => subscribeEditorSettings(setShape), []);
  if (!isDesktopShell()) return null;
  const commit = async (spec: EditorSettingSpec, value: string | number | boolean) => {
    setBusy(spec.key); setWhy(null);
    try {
      // R456／KNOWN_ISSUES「编辑器/窗口两区改不动」剩余前端接线收口：旧形走通用 writeTextFile
      // 写 `.vscode/settings.json`＝被写面闸的点前缀排除一律拒单（全被拒的正根）。宿主通道 9b42b71
      // 已落（13 颗 editor.*/files.*/window.* 进 updateConfig 名册走 Leaf 校验）——这里改调那颗。
      await bridgeUpdateConfig(spec.key, value);
      // 现值广播：updateConfig 回包是折叠形（⛔ 含 Workbench 族），补一发现读把行面刷到盘上真值。
      try {
        const t2 = (await bridgeReadAnyText('.vscode/settings.json')).content;
        setEditorSettingsCurrent(readEditorSettings(t2));
      } catch { /* 现读不成＝行面保持旧值（写是真成了的，拒单会走 catch 亮 why） */ }
    } catch (e) { setWhy(String((e as Error)?.message || e).slice(0, 160)); }
    setBusy(null);
  };
  const cur = (spec: EditorSettingSpec): unknown =>
    (shape as unknown as Record<string, unknown>)[spec.key.split('.').pop()!] ?? spec.def;
  // 行面文案（组件内 t()——⛔ 模块级快照：语言切换后要随渲染重译）。
  const ESET_LABELS: Record<string, string> = {
    'editor.fontSize': t('字号'),
    'editor.lineHeight': t('行高'),
    'editor.fontFamily': t('字体'),
    'editor.tabSize': t('Tab 宽度'),
    'editor.insertSpaces': t('用空格缩进'),
    'editor.detectIndentation': t('自动检测缩进'),
    'files.autoSave': t('自动保存'),
    'files.trimTrailingWhitespace': t('保存时修剪行尾空白'),
    'editor.renderWhitespace': t('显示空白字符'),
    'editor.wordWrap': t('自动换行'),
    'editor.minimap': t('小地图'),
  };
  // p91：与宿主配置区同一颗判官（key＋行面文案两语料；保名册原序 ⛔ 按分重排）。
  const hits = searchSpecRows(
    EDITOR_SETTING_SPECS.map((spec) => ({ spec, v: cur(spec) })),
    query,
    { onlyModified, describe: (k) => `${ESET_LABELS[k] ?? ''} ${k}` },
  );
  if (query.trim() !== '' && hits.length === 0) return null;   // 滤空＝整节让位（VS Code 空组同款）
  return (
    <div style={{ borderBottom: '1px solid var(--vscode-panel-border, rgba(128,128,128,.35))', padding: '8px 10px' }} data-testid="eset-section">
      <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('编辑器')}</div>
      {hits.map(({ row, keyRanges, descRanges }) => {
        const s = row.spec;
        return (
        <div key={s.key} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginTop: 4 }}>
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><Marked text={ESET_LABELS[s.key] ?? s.key} ranges={descRanges} /><code style={{ color: 'var(--text-secondary)', marginLeft: 6 }}><Marked text={s.key} ranges={keyRanges} /></code></span>
          {s.type === 'boolean' ? (
            <label style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, cursor: busy === s.key ? 'default' : 'pointer' }}>
              <input type="checkbox" data-testid={`eset-${s.key}`} aria-label={ESET_LABELS[s.key] ?? s.key} checked={cur(s) === true} aria-disabled={busy === s.key || undefined}
                onChange={(e) => { if (busy !== s.key) void commit(s, e.target.checked); }} style={{ margin: 0, accentColor: 'var(--vscode-button-background, #0e639c)', opacity: busy === s.key ? 0.6 : 1 }} />
            </label>
          ) : s.type === 'enum' ? (
            <select data-testid={`eset-${s.key}`} aria-label={ESET_LABELS[s.key] ?? s.key} value={String(cur(s))} aria-disabled={busy === s.key || undefined}
              style={{ height: 24, fontSize: 'var(--vscode-font-size, 13px)', padding: '2px 4px', maxWidth: 160, opacity: busy === s.key ? 0.6 : 1 }}
              onChange={(e) => { if (busy !== s.key) void commit(s, e.target.value); }}>
              {s.enumOf!.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <EsetDraftField spec={s} value={cur(s)} busy={busy === s.key} commit={commit} label={ESET_LABELS[s.key] ?? s.key} />
          )}
        </div>
        );
      })}
      {why ? <div data-testid="eset-why" role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('被拒：{msg}', { msg: why })}</div> : null}
    </div>
  );
}

/** 数字/文本草稿框（DraftField 同款纪律——失焦/回车才交，⛔ 逐键发枪；超界/空值＝回草稿）。 */
function EsetDraftField({ spec, value, busy, commit, label }: {
  spec: EditorSettingSpec; value: unknown; busy: boolean; commit: (s: EditorSettingSpec, v: string | number) => void; label: string;
}) {
  const shown = value === undefined || value === null ? '' : String(value);
  const [draft, setDraft] = useState(shown);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(shown); }, [shown, focused]);
  const fire = () => {
    setFocused(false);
    if (spec.type === 'number') {
      const n = Number(draft);
      if (draft.trim() === '' || !Number.isFinite(n)
        || (spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) { setDraft(shown); return; }
      if (n !== value) void commit(spec, n);
      return;
    }
    if (draft !== shown) void commit(spec, draft);
  };
  return (
    <input
      type={spec.type === 'number' ? 'number' : 'text'}
      data-testid={`eset-${spec.key}`}
      aria-label={label}
      style={{ width: spec.type === 'number' ? 64 : 220, height: 24, boxSizing: 'border-box', background: 'var(--vscode-input-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '1px 4px' }}
      value={draft}
      readOnly={busy}
      aria-disabled={busy || undefined}
      min={spec.type === 'number' ? spec.min : undefined}
      max={spec.type === 'number' ? spec.max : undefined}
      onFocus={() => setFocused(true)}
      onChange={(e) => { if (!busy) setDraft(e.target.value); }}
      onBlur={fire}
      onKeyDown={(e) => {
        if (imeComposing(e.nativeEvent)) return;
        // R667vr：编辑器设置草稿同款——Esc 撤销，不提交、不关设置页。
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(shown); return; }
        if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

/** B64：命中段渲染——<mark> 高亮（连续段已由 highlightParts 并好；全不中＝裸文本 ⛔ 空 mark）。 */
function Marked({ text, ranges }: { text: string; ranges: readonly number[] }) {
  const parts = highlightParts(text, ranges);
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? (
          <mark key={i} style={{ background: 'var(--vscode-editor-findMatchHighlightBackground, rgba(234,146,0,.4))', color: 'inherit', padding: 0 }}>{p.text}</mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

export default function SettingsPanel({ onClose, initialFocus = 'all', keybindingsFace, theme, onThemeChange }: {
  onClose: () => void;
  /** F12／U11：开面预选那一族（桌面壳齿轮「键盘快捷键」＝开设置并落在第九族那格；⛔ 记档，开合即卸）。 */
  initialFocus?: SettingsGroupId | 'all';
  /** F12／U11：第九族的**主人组件**（IdeShell 递 `<KeybindingsView/>`——两脸同源，⛔ 在这再抄一张表）。
   *  缺席＝分类栏不摆那颗：两块画布页（index/doc）根本没有快捷键脸，摆了＝点了长不出东西的假类目。 */
  keybindingsFace?: ReactNode;
  /** R1039：主题真源在 IdeShell（`vvh.ide.theme`＋documentElement 档位）；本面板只摆一列读写口。
   *  两块画布页不传＝不摆「外观」，⛔ 在面板里再造第二套主题状态。 */
  theme?: ThemeId | 'system';
  onThemeChange?: (v: ThemeId | 'system') => void;
}) {
  const [cfg, setCfg] = useState<ConfigProvenance | null>(null);
  const [st, setSt] = useState<ShellStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** 每颗键自己那一行的状态：`busy`＝写在路上；字符串＝被拒时宿主那句（行级，⛔ 全局面一条）。 */
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [rowErr, setRowErr] = useState<Record<string, string>>({});
  /** 那颗语言键就地换过一次没有——换过那行就说"这一屏起按新档说话"（当屏生效的实证句）。 */
  const [langApplied, setLangApplied] = useState(false);
  /** B15：搜索串（面板本地——modal 开合即卸，串丢了无伤；⛔ 记档＝过度持久化）。 */
  const [query, setQuery] = useState('');
  /** R1041：快捷键族的搜索串。快捷键表的主人是 KeybindingsView，但搜索框要摆在设置页顶部
   *  与其它族同形——这里持串、clone 给主人组件，开合即卸（与 query 同档）。 */
  const [kbQuery, setKbQuery] = useState('');
  /** B64：「只看已修改」开关（与 @modified 过滤词同效——两路都认，叠加 AND；同样⛔ 记档）。 */
  const [onlyModified, setOnlyModified] = useState(false);
  /** R466（用户验收⑥）：分类聚焦（VS Code Settings 左栏同款——点分类只看那组；'all'＝全部）。
   *  过滤只作用「当前值」区与两族独立节；ignored／姿态区＝问题清单/读数（滤掉＝藏问题），
   *  聚焦分类时整段让位（用户点名看某组＝其余不看，VS Code 同行为）。⛔ 记档（开合即卸）。 */
  const [focus, setFocus] = useState<SettingsGroupId | 'all'>(initialFocus);

  useEffect(() => {
    // 两条出口各问一次；失败要说出来（⛔ catch 掉就顶一句"没设置"——那是把读不到说成没配）
    void bridgeConfigProvenance().then(setCfg).catch((e) => setErr(errorText(e, 200)));
    void bridgeStatus().then(setSt).catch(() => { /* 姿态那三段留空，下面按"没读到"念 */ });
  }, []);

  // R945：460px 以下分类栏折成顶部横条（overflow-x:auto），280 壳里「Keyboard Shortcuts」在屏外；
  // 滚动条被全局藏掉，普通鼠标纵向滚轮落上去 scrollLeft 恒 0。把纵向滚轮翻成横滚，滚到边不吞事件。
  const catsRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = catsRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 1) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const before = el.scrollLeft;
      el.scrollLeft += e.deltaY;
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [cfg]);

  /** 乱序守卫底座（R500，wb39§E-1）：per-key commit 各自 .then(setCfg)——两键快速连改时
   *  慢回包后到＝旧 provenance 盖掉新回包（盘上安全：宿主 CONFIG_WRITE_LOCK 写串行；这是 UI 乱序）。 */
  const cfgSeqRef = useRef(0);
  /** per-key commit：改一颗存一颗。回包＝新鲜 provenance（整张换）；被拒＝那一行报 why（⛔ 静默回落）。 */
  const commit = (key: string, value: string | number | boolean) => {
    const g = ++cfgSeqRef.current;
    setBusy((m) => ({ ...m, [key]: true }));
    setRowErr((m) => { const n = { ...m }; delete n[key]; return n; });
    bridgeUpdateConfig(key, value)
      .then((fresh) => {
        setBusy((m) => { const n = { ...m }; delete n[key]; return n; });
        // 慢回包（序号落后）＝旧 provenance ⛔ 盖新——新回包已含这颗的改动（宿主写串行）；自家 busy 照清（⛔ 悬死）。
        if (g !== cfgSeqRef.current) return;
        setCfg(fresh);
        // R245／#172：语言那颗写成＝**当屏落地**（取舍住 languageOwner；setLocale 广播 ⇒ 入口根整树重渲染，⛔ 重载/⛔ remount）。
        if (key === 'language') { applyLanguageSetting(fresh.languageRaw ?? null); setLangApplied(true); }
      })
      .catch((e) => {
        setRowErr((m) => ({ ...m, [key]: errorText(e, 200) }));
        setBusy((m) => { const n = { ...m }; delete n[key]; return n; });
      });
  };

  const rows = cfg ? SPEC_ROWS.map((spec) => ({ spec, v: rowValue(cfg, spec) })) : [];
  // B64：模糊搜只作用「当前值」区（ignored 区＝问题清单、姿态区＝状态，两处都不滤——滤掉＝藏问题）。
  // 语料＝key＋当前语系描述（英文界面搜英文——描述档随 applyLanguageSetting 重渲染自动换语料）。
  const hitsAll = searchSpecRows(rows, query, { onlyModified, describe: (k) => t(SETTINGS_DESC[k] ?? '') });
  // R466（用户验收⑥）：分类聚焦过滤（settingsGroupOf 同一颗判官——⛔ 面板里再写第二份前缀判据）。
  const hits = focus === 'all' ? hitsAll : hitsAll.filter((h) => settingsGroupOf(h.row.spec.key) === focus);
  // R1041：快捷键族也走设置页顶部那颗标准搜索栏（与其它族同形，⛔ 两套搜索框同屏）。
  // 串由本面板持、clone 进主人组件；过滤仍由 KeybindingsView 自己算。
  const kbMode = focus === 'keybindings' && keybindingsFace !== undefined;
  const keybindingsNode = kbMode && isValidElement<KeybindingsFaceProps>(keybindingsFace)
    ? cloneElement(keybindingsFace, {
        query: kbQuery,
        onQueryChange: setKbQuery,
        hideSearch: true,
      })
    : keybindingsFace;
  // R456：同族相邻 + 组首标题（稳定排序，组内原序不动）。行 DOM 与 data-testid 全部照旧，
  // 只是外面套一层 Fragment 与组标题——既有搜索/改动指示的判据一颗不碰。
  const grouped = groupSettingRows(hits);
  const groupCounts = grouped.reduce((m, h) => { m.set(h.group, (m.get(h.group) ?? 0) + 1); return m; }, new Map<SettingsGroupId, number>());
  // 族名由名册那颗主人派生（⛔ 这里再抄一份字面串——F12 加第九族时漏抄一处＝面板念不出族名）。
  const GROUP_LABEL: Record<SettingsGroupId, string> = Object.fromEntries(
    SETTINGS_GROUPS.map((g) => [g.id, t(g.label)]),
  ) as Record<SettingsGroupId, string>;
  const ignored = cfg?.ignored ?? [];
  /** 写了⛔ 认的语系 ⇒ 把原文点出来（#158 欠的那句出口就在这格）；取舍照前端唯一读者那颗**纯**函数问。 */
  const langIgnored = cfg ? localeSeed(cfg.languageRaw ?? null).ignored : null;
  // R466（用户验收⑥）：左栏分类名册——折叠表里真有行的组（⛔ 摆空组冒充）＋桌面壳的窗口/编辑器
  // 两族（它们住独立节 WindowOpenRows/EditorSettingsRows，名册真源是 VV_WINDOW_OPEN_MODE／
  // EDITOR_SETTING_SPECS——颗数照真名册念）。'全部' 恒排首。
  const sideGroups: Array<{ id: SettingsGroupId | 'all'; label: string; count?: number }> = [
    { id: 'all', label: t('全部'), count: rows.length + (theme && onThemeChange ? 1 : 0) },
    ...SETTINGS_GROUPS
      .filter((g) => g.id === 'keybindings'
        // F12／U11：那颗只在上游真递了主人组件时摆——两块画布页⛔ 快捷键脸，摆了＝点了长不出东西的假类目。
        ? keybindingsFace !== undefined
        : g.id === 'appearance'
          // R1039：主题真源是外壳；面板没拿到 theme/onThemeChange（画布页）＝不摆这颗假类目。
          ? theme !== undefined && onThemeChange !== undefined
          : (g.id === 'window' || g.id === 'editor')
            ? isDesktopShell()
            : rows.some((r) => settingsGroupOf(r.spec.key) === g.id))
      .map((g) => ({
        id: g.id,
        label: GROUP_LABEL[g.id],
        // 快捷键那族⛔ "已改动的颗数"可念（行由命令注册表投影）＝不摆数字（⛔ 填 0 冒充没键位）。
        count: g.id === 'keybindings' ? undefined
          : g.id === 'appearance' ? 1
            : g.id === 'window'
              ? VV_WINDOW_OPEN_MODE.length
              : g.id === 'editor'
                ? EDITOR_SETTING_SPECS.length
                : hitsAll.filter((h) => settingsGroupOf(h.row.spec.key) === g.id).length,
      })),
  ];
  const box: React.CSSProperties = {
    // R456／⑨：380px 容不下分组标题＋控件行，加宽到 480；R466 左栏分类再加宽到 640
    // （仍为浮层；窄容器夹满减 16——独立画布页窄格⛔ 把左栏挤出容器外被裁）。
    position: 'absolute', right: 8, top: 56, bottom: 8, width: 'min(640px, calc(100% - 16px))', zIndex: 51,
    display: 'flex', flexDirection: 'column',
    background: 'var(--vscode-editor-background, #1e1e1e)',
    color: 'var(--vscode-editor-foreground, #ddd)',
    border: '1px solid var(--vscode-panel-border, #333)',
    borderRadius: 8, overflow: 'hidden',
  };
  const sec = { padding: '6px 10px', borderTop: '1px solid var(--vscode-panel-border, #333)' };

  return (
    <div style={box} data-testid="settings-panel">
      {/* R897：AI 坞开着、320 档工作区只剩 86px 时，「设置与姿态」＋关闭钮 24px＋左右垫 20px 超框，
          关闭钮被 flex 压到 18px；抬头允许换行、标题可收缩、关闭钮锁 24×24。 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        <span role="heading" aria-level={2} style={{ flex: '1 1 auto', minWidth: 0, fontWeight: 600, fontSize: 13, overflowWrap: 'anywhere' }}>{t('设置与姿态')}</span>
        <button type="button" aria-label={t('关闭')} onClick={onClose} data-testid="settings-close" style={{ flex: 'none', marginLeft: 'auto', width: 24, height: 24, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      {/* B15/B64：搜索框（VS Code 设置页首件）——模糊搜 key＋描述；「只看已修改」开关与 @modified
          过滤词同效两路都认；滤中时念 N/M（⛔ 静默收窄）。
          R1041：第九族也摆同一颗顶部搜索栏（快捷键表自己的过滤串由本面板受控注入），
          ⛔ 让快捷键页掉成没有搜索框的异形页；内部重复框由 hideSearch 摘掉。 */}
      {((cfg || kbMode) && (kbMode || focus !== 'keybindings')) && (
        <div style={{ padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)', display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="text"
            data-testid="settings-search"
            value={kbMode ? kbQuery : query}
            placeholder={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置（模糊匹配，@modified＝只看改动）')}
            title={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置（模糊匹配，@modified＝只看改动）')}
            aria-label={kbMode ? t('按名称或键位搜索快捷键') : t('搜索设置')}
            aria-describedby={!kbMode && (query.trim() !== '' || onlyModified || focus !== 'all') ? 'settings-search-count' : undefined}
            onChange={(e) => (kbMode ? setKbQuery : setQuery)(e.target.value)}
            // R868：280 档分类页带「已修改」＋计数时，输入框 min-content 顶着不收，计数被挤出右框 6.5px；
            // minWidth:0 让搜索框先让位，计数留在框内。
            style={{ flex: 1, minWidth: 0, height: 24, boxSizing: 'border-box', background: 'var(--vscode-input-background, #3c3c3c)', color: 'inherit', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, padding: '2px 6px', fontSize: 12 }}
          />
          {!kbMode && (
            <button
              type="button"
              data-testid="settings-modified-toggle"
              aria-pressed={onlyModified}
              title={t('只看已修改（等同 @modified）')}
              onClick={() => setOnlyModified((v) => !v)}
              style={{
                background: onlyModified ? 'var(--vscode-button-background, #0e639c)' : 'transparent',
                color: onlyModified ? 'var(--vscode-button-foreground, #fff)' : 'inherit',
                border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3,
                padding: '0 6px', minHeight: 24, fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap', opacity: onlyModified ? 1 : 0.8,
              }}
            >
              {t('已修改')}
            </button>
          )}
          {!kbMode && (query.trim() !== '' || onlyModified || focus !== 'all') && (
            <span data-testid="settings-search-count" id="settings-search-count" role="status" style={{ color: 'var(--text-secondary)', fontSize: 11, whiteSpace: 'nowrap' }}>
              {t('{n}/{m} 颗', { n: hits.length, m: rows.length })}
            </span>
          )}
        </div>
      )}
      {/* R466（用户验收⑥）：VS Code Settings 的左栏分类＋右列行面两栏形——左栏名册见 sideGroups
          （锚＝data-workbench-settings-cat，⛔ data-testid 新增——TID_PIN 只收活闸引用的颗）。 */}
      <div className="ide-settings-body" style={{ flex: 1, minHeight: 0, display: 'flex', fontSize: 12, lineHeight: 1.55 }}>
        {cfg && (
          <nav data-workbench-settings-cats aria-label={t('设置分类')} ref={catsRef}
            style={{ borderRight: '1px solid var(--vscode-panel-border, #333)', padding: '6px 0', background: 'var(--vscode-sideBar-background, rgba(128,128,128,0.06))' }}>
            {sideGroups.map((g) => (
              <button key={g.id} type="button" data-workbench-settings-cat={g.id}
                onClick={() => setFocus(g.id)}
                aria-pressed={focus === g.id}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, minHeight: 24, border: 'none', cursor: 'pointer', textAlign: 'left', padding: '0 10px', fontSize: 12, fontFamily: 'inherit', background: focus === g.id ? 'var(--vscode-list-activeSelectionBackground, rgba(14,99,156,0.4))' : 'transparent', color: focus === g.id ? 'var(--vscode-list-activeSelectionForeground, inherit)' : 'inherit' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.label}</span>
                {g.count !== undefined && (
                  <span style={{ color: focus === g.id ? 'inherit' : 'var(--text-secondary)', fontSize: 11, flex: 'none' }}>{g.count}</span>
                )}
              </button>
            ))}
          </nav>
        )}
        <div className="ide-settings-content" style={{ overflow: 'auto' }}>
        {/* F12／U11：第九族＝**同一颗主人组件**（IdeShell 递进来的 `<KeybindingsView/>`）长在活的那副
            导航的右栏里；行面（当前值／两族独立节／姿态三段）整段让位＝点谁看谁，VS Code 同行为。 */}
        {/* 高度给**定值**而⛔ minHeight：minHeight:100% 会被 89 行的内容顶到 2766px，滚动落到壳的外栏上
            ＝表体自己不滚、sticky 列头翻起来跑掉（卷八 U15・活证 r-f12 [2g][2h]）。 */}
        {focus === 'keybindings' && keybindingsFace !== undefined && (
          <div data-workbench-settings-keybindings style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* R1039：快捷键页也要有和其它设置页同形的页头（标题＋一句说明）。
                R1041：搜索框已上提到设置页顶部（同一颗 settings-search），这里只留页头＋表；
                ⛔ 再造第二套搜索框。 */}
            <div style={{ flex: '0 0 auto', padding: '8px 12px 4px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
              <div role="heading" aria-level={3} style={{ fontWeight: 600, fontSize: 13 }}>{t('键盘快捷键')}</div>
              <div style={{ marginTop: 2, opacity: 0.8 }}>{t('按命令或键位搜索；点铅笔改绑，Esc 取消。')}</div>
            </div>
            <div style={{ flex: 1, minHeight: 0 }}>{keybindingsNode}</div>
          </div>
        )}
        {theme !== undefined && onThemeChange !== undefined
          && (focus === 'appearance' || (focus === 'all' && query.trim() === '' && !onlyModified)) && (
          <div style={{ ...sec, borderTop: 'none' }} data-testid="settings-theme">
            <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('外观')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '4px 0' }}>
              <label htmlFor="settings-theme-select" style={{ minWidth: 0 }}>{t('颜色主题')}</label>
              <select
                id="settings-theme-select"
                data-testid="settings-theme-select"
                value={theme}
                onChange={(e) => onThemeChange(e.target.value as ThemeId | 'system')}
                style={{ minWidth: 150, height: 24, background: 'var(--vscode-dropdown-background, #3c3c3c)', color: 'var(--vscode-dropdown-foreground, inherit)', border: '1px solid var(--vscode-dropdown-border, #555)', borderRadius: 3, padding: '0 4px', fontFamily: 'inherit' }}
              >
                <option value="dark">{t('深色')}</option>
                <option value="light">{t('浅色')}</option>
                <option value="hcDark">{t('深色高对比')}</option>
                <option value="system">{t('跟随系统')}</option>
              </select>
            </div>
            <div style={{ opacity: 0.75 }}>{t('主题会立即应用到整个工作台。')}</div>
          </div>
        )}
        {/* R897：宿主不支持 acquireVsCodeApi 时 msg 是无空格长令牌（109px），86px 内容区把它横穿；
            错误串可任意断行，长句随框内折行而不是逼出横向滚动。 */}
        {!cfg && focus !== 'keybindings' && <div role={err ? 'alert' : 'status'} aria-live={err ? 'assertive' : 'polite'} style={{ padding: 10, minWidth: 0, overflowWrap: 'anywhere' }}>{err ? t('设置读不成：{msg}', { msg: err }) : t('在读…')}</div>}
        {cfg && focus !== 'keybindings' && (
          <>
            <div style={{ padding: '6px 10px' }}>
              <div style={{ overflowWrap: 'anywhere' }}>{t('出处：')}{t(SOURCE[cfg.sourceKind ?? 'defaults'] ?? String(cfg.sourceKind))}{cfg.sourcePath ? ` · ${cfg.sourcePath}` : ''}</div>
              {cfg.sourceError ? <div role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('配置文件读取失败：{msg}', { msg: String(cfg.sourceError) })}</div> : null}
            </div>
            {/* R466（用户验收⑥）：折叠表那组行的「当前值」区——聚焦窗口/编辑器两族时整段让位
                （那两族的行面住独立节，折叠表里没有它们的行——空壳标题⛔ 摆着冒充）。 */}
            <div style={sec} hidden={focus === 'window' || focus === 'editor' || focus === 'appearance'}>
              <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('当前值')}</div>
              {hits.length === 0 && (
                <div data-testid="settings-search-empty" role="status" style={{ color: 'var(--text-secondary)', padding: '4px 0' }}>
                  {query.trim() !== ''
                    ? t('当前值里没有匹配「{q}」的设置。', { q: query.trim() })
                    : t('没有已修改的设置。')}
                </div>
              )}
              {grouped.map(({ row, keyRanges, descRanges, group, groupStart }) => {
                const { spec, v } = row;
                const k = spec.key;
                const rs = rowErr[k];
                // B15：改动标记（当前值 ≠ 名册默认——名册 def 是默认值唯一真源）＝行左蓝杠＋恢复钮。
                const modified = isModified(v, spec.def);
                // B64：描述行（搜索语料的可见面——⛔ 搜得到看不见的词）；当前语系随描述档重渲染。
                const desc = t(SETTINGS_DESC[k] ?? '');
                return (
                  <Fragment key={k}>
                    {/* R456：VS Code Settings 的分类组标题（同族相邻后只在组首画一次）。 */}
                    {groupStart && (
                      <div data-testid={`settings-group-${group}`} role="heading" aria-level={4}
                        style={{ padding: '8px 10px 3px', borderTop: '1px solid var(--vscode-panel-border, #333)', fontSize: 11, fontWeight: 700, letterSpacing: '0.4px', color: 'var(--text-secondary)' }}>
                        {GROUP_LABEL[group]} <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>· {groupCounts.get(group) ?? 0}</span>
                      </div>
                    )}
                  <div style={modified ? { boxShadow: 'inset 2px 0 0 var(--vscode-settings-modifiedItemIndicator, #0e639c)', paddingLeft: 6 } : undefined}
                    title={modified ? t('这颗改过默认值——⤺ 可恢复') : undefined}
                    data-testid={modified ? `set-modified-${k}` : undefined}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      {/* U9（体验走查卷五）：人话描述升主标题、英文 key 降副题（中文用户正着读）；
                          set-desc testid 随 desc 行搬位（锚名不动——settingsSearch/r195 消费照旧）。 */}
                      <div style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>
                        {desc !== '' && (
                          <div data-testid={`set-desc-${k}`}><Marked text={desc} ranges={descRanges} /></div>
                        )}
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.92em', marginTop: 2 }}><code><Marked text={k} ranges={keyRanges} /></code></div>
                      </div>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginLeft: 'auto' }}>
                        {spec.type === 'boolean' && <span>{val(v)}</span>}
                        <Control spec={spec} v={v} busy={!!busy[k]} commit={(value) => commit(k, value)} label={desc || k}
                          invalid={!!rs} describedBy={rs ? `set-err-${k}` : undefined} />
                        {busy[k] ? <span role="status" style={{ opacity: 0.7 }}>{t('写入中…')}</span> : null}
                        {/* B15：恢复默认（改动行才画——走既有 per-key commit 主人，⛔ 另开写链）。 */}
                        {modified && (
                          <button
                            type="button"
                            data-testid={`set-reset-${k}`}
                            title={t('恢复默认（{def}）', { def: String(spec.def) })}
                            aria-label={t('恢复默认（{def}）', { def: String(spec.def) })}
                            aria-disabled={!!busy[k] || undefined}
                            onClick={() => { if (!busy[k]) commit(k, spec.def as string | number | boolean); }}
                            style={{ width: 24, height: 24, display: 'grid', placeItems: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: busy[k] ? 'default' : 'pointer', opacity: busy[k] ? 0.4 : 0.75, padding: 0, fontSize: 12 }}>
                            ⤺
                          </button>
                        )}
                      </span>
                    </div>
                    {rs ? <div id={`set-err-${k}`} data-testid={`set-err-${k}`} role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', paddingLeft: 8, overflowWrap: 'anywhere' }}>{t('被拒：{msg}', { msg: rs })}</div> : null}
                    {/* ：那颗语言键改成＝当屏就地换措辞（applyLanguageSetting 置档广播＋入口根重渲染，⛔ 重载/⛔ remount）；写了⛔ 认的语系仍念原文。 */}
                    {k === 'language' && langApplied ? <div data-testid="set-lang-applied" role="status" style={{ paddingLeft: 8, opacity: 0.85 }}>{t('已写入：这一屏起按新档说话')}</div> : null}
                    {k === 'language' && langIgnored ? <div data-testid="set-lang-ignored" role="alert" style={{ minWidth: 0, color: 'var(--vscode-errorForeground, #f88)', paddingLeft: 8, overflowWrap: 'anywhere' }}>{t('「{v}」这个语言暂不支持：本屏仍按原语言显示', { v: langIgnored })}</div> : null}
                  </div>
                  </Fragment>
                );
              })}
            </div>
            {/* ignored／姿态区＝问题清单/读数（⛔ 藏问题）——只在「全部」档摆；聚焦分类＝用户点名看那组。 */}
            <div style={sec} hidden={focus !== 'all'}>
              <div style={{ fontWeight: 600 }}>{ignored.length ? t('有 {n} 项设置未生效', { n: ignored.length }) : t('没有未生效的设置')}</div>
              {ignored.map((i) => (
                <div key={i.key} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                  <code style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{i.key}</code><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{t(WHY[i.why] ?? i.why)}</span>
                </div>
              ))}
            </div>
            {/* R466（用户验收⑥）：窗口/编辑器两族独立节随聚焦亮（折叠表里没有它们的行——上面已让位）。 */}
            {(focus === 'all' || focus === 'window') && <WindowOpenRows query={query} onlyModified={onlyModified} />}
            {(focus === 'all' || focus === 'editor') && <EditorSettingsRows query={query} onlyModified={onlyModified} />}
          </>
        )}
        {focus === 'all' && st?.agent && (
          <div style={sec} data-testid="set-agent-backends">
            <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('AI 服务')}</div>
            {st.agent.rows.map((r) => (
              <div key={r.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
                <span>
                  {r.id === 'opencode' ? 'opencode' : t(r.label)}
                  {r.id === st.agent?.backend ? <span style={{ opacity: 0.75, marginLeft: 4 }}>{t('（当前）')}</span> : null}
                </span>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere', opacity: 0.8 }}>{r.available ? t('现在就能用') : t('本机没找到 {bin}（或设 {env}）', { bin: r.bin, env: r.envKey })}</span>
              </div>
            ))}
            <div style={{ opacity: 0.8 }}>{st.agent.apiKeyPresent ? t('密钥：已填') : t('密钥：没填')}</div>
          </div>
        )}
        {focus === 'all' && st?.grants && (
          <div style={sec}>
            <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('授权档案（.vv/api.grants.json）')}</div>
            <div>{st.grants.readError ? t('授权档案读不出（按默认策略运行）') : st.grants.present ? t('授权档案在场') : t('还没有授权档案')} · {st.grants.active ? t('白名单在生效') : t('白名单没在生效')}</div>
            {st.grants.readError ? <div role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('授权设置读取失败：本次按默认策略运行（工程里的授权未生效）')}<span style={{ opacity: 0.8 }}>（{String(st.grants.readError)}）</span></div> : null}
            {st.grants.boundSubjects.length ? <div style={{ overflowWrap: 'anywhere' }}>{t('绑了这些调用方')}: {st.grants.boundSubjects.join('/')}</div> : null}
            {st.grants.notes.map((n) => <div key={n} style={{ opacity: 0.8, overflowWrap: 'anywhere' }}>{n}</div>)}
          </div>
        )}
        {focus === 'all' && st?.audit && (
          <div style={sec}>
            <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('审计通道')}</div>
            <div>{st.audit.ready ? t('审计日志目录就绪') : t('审计日志目录不存在')} · {t('审计日志丢失 {n} 行', { n: st.audit.lost })} · {t('待写入 {n} 条', { n: st.audit.pending })}</div>
            {st.audit.lastError ? <div role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{String(st.audit.lastError)}</div> : null}
          </div>
        )}
        {focus === 'all' && st?.override && (
          <div style={sec}>
            <div role="heading" aria-level={3} style={{ fontWeight: 600 }}>{t('工程工具范围')}</div>
            <div>{st.override.readError ? t('工程配置文件读不出（按默认运行）') : st.override.present ? t('工程配置文件在场') : t('还没有工程配置文件')} · {st.override.narrowed ? t('调整过工具范围') : t('没有调整过工具范围')}</div>
            {st.override.readError ? <div role="alert" style={{ color: 'var(--vscode-errorForeground, #f88)', overflowWrap: 'anywhere' }}>{t('工具范围读取失败：本次按默认范围运行（工程里的设置未生效）')}<span style={{ opacity: 0.8 }}>（{String(st.override.readError)}）</span></div> : null}
            {st.override.closedSurfaces.length ? <div style={{ overflowWrap: 'anywhere' }}>{t('已按工程配置关闭：{list}', { list: st.override.closedSurfaces.join('/') })}</div> : null}
            {st.override.rejects.length ? <div>{t('有 {n} 项设置无法识别', { n: st.override.rejects.length })}</div> : null}
          </div>
        )}
        {!st && cfg && focus === 'all' && <div style={sec}>{t('运行状态还没读到')}</div>}
        {focus !== 'keybindings' && (
          <div style={{ ...sec, minWidth: 0, overflowWrap: 'anywhere', opacity: 0.8 }}>
            {t('改动即时保存到 .vscode/settings.json。')}
          </div>
        )}
        </div>{/* 右列（行面滚动列）收 */}
      </div>{/* 两栏体收 */}
    </div>
  );
}
