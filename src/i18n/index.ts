// 前端 i18n 内核（设计正本＝docs/I18N_DESIGN.md §一/§二）：中文原文即键，英文表在 ./en.ts。
// 语言来源＝宿主注入的 <meta name="vv-locale">（装载期一次，initLocale/bootLocale 定档）；
// R245／#172 起**画上去之后也能换**：setLocale 置档广播＋入口根（LocaleLive）整树重渲染，当屏翻面。
import { EN } from './en';
import { resolveLanguage } from '../../shared/languageOwner';

export type Locale = 'zh-CN' | 'en';

/** 归一（I18N_DESIGN §一）：zh 系 → zh-CN；其余（en 系、ja、空、未知）→ en（英文是国际缺省）。 */
export function normalizeLocale(raw: string | null | undefined): Locale {
  const s = String(raw ?? '').trim().toLowerCase();
  return s.startsWith('zh') ? 'zh-CN' : 'en';
}

let current: Locale = 'zh-CN';

export function getLocale(): Locale { return current; }

/** 台架/测试用：直接置位（⛔ 生产路径不调——生产走 initLocale 定档／setLocale 换档，本函数⛔ 通知订阅者）。 */
export function setLocaleForTest(raw: string | null | undefined): Locale { current = normalizeLocale(raw); return current; }

// ── R245／#172：应用内即时换档 ─────────────────────────────────────────────────
// t() 在**调用期**读模块级 `current` ⇒ 换语言只需两步：置档＋让入口根重渲染
// （`useLocale`/`LocaleLive` 订阅下面这颗 Set）。⛔ 重载（丢没保存的画布）、⛔ remount。
const localeSubs = new Set<(l: Locale) => void>();

/** 订阅换档（useSyncExternalStore 的出向那半）；交回退订闭包。 */
export function subscribeLocale(cb: (l: Locale) => void): () => void {
  localeSubs.add(cb);
  return () => { localeSubs.delete(cb); };
}

/** 置档并广播：归一 → 置 current → 同步 <meta name="vv-locale">（无则建）与 <html lang> → 通知订阅者。
 *  meta/lang 写小写 token＝html.ts／bootLocale 两条既有写入路的同一口径（读取方 normalizeLocale 都认）。 */
export function setLocale(raw: string | null | undefined): Locale {
  current = normalizeLocale(raw);
  if (typeof document !== 'undefined') {
    const token = current.toLowerCase();
    let meta = document.querySelector('meta[name="vv-locale"]');
    if (!meta) { meta = document.createElement('meta'); meta.setAttribute('name', 'vv-locale'); document.head.prepend(meta); }
    meta.setAttribute('content', token);
    document.documentElement.setAttribute('lang', token);
  }
  for (const cb of localeSubs) cb(current);
  return current;
}

/** 宿主显示语言（扩展壳 html.ts 注的第二颗 meta `vv-host-locale`＝vscode.env.language）。
 *  桌面／浏览器／闸门没这颗 meta ⇒ null＝没有可回落的宿主语言（auto 档落 zh-CN 缺省）。 */
function hostLocaleFromMeta(): string | null {
  if (typeof document === 'undefined') return null;
  const v = document.querySelector('meta[name="vv-host-locale"]')?.getAttribute('content');
  return v ? v : null;
}

/** 面板改完 `verilogViz.language` 的当屏落地（R245／#172）：取舍只许住 `shared/languageOwner.ts`
 *  ——工程写且认得 → 用它；auto／没写 → 宿主显示语言（无则 zh-CN＝作者语缺省）；写了⛔ 认的 → 缺省
 *  ＋原文由面板那行念（#158）。装载期那颗 vv-locale 已折过工程设置 ⇒ 纯 IDE 语言只能问这第二颗 meta。 */
export function applyLanguageSetting(raw: unknown): Locale {
  const decision = resolveLanguage(raw, hostLocaleFromMeta());
  return setLocale(decision.value ?? 'zh-CN');
}

/** 启动时读一次：**只认宿主注入的 meta**（I18N_DESIGN §一修订）。
 *  深度测试实却（账本第十一节）：无头 Edge 闸门环境下 navigator.language=en-US，若回落 navigator
 *  会把验收套件底下的 UI 整体翻面——语言⛔ 依赖「跑测试的那台机器」。无 meta＝未宿主化环境
 *  （pnpm dev 预览/闸门）→ zh-CN＝作者语缺省，闸门选择器（placeholder=自定义门名称 等）保持原语义。 */
export function initLocale(): Locale {
  const injected = typeof document !== 'undefined'
    ? document.querySelector('meta[name="vv-locale"]')?.getAttribute('content') : undefined;
  current = injected ? normalizeLocale(injected) : 'zh-CN';
  // 装载期定档也要同步文档语言：否则英文界面仍带着模板的 lang=zh-CN，读屏整页按中文发音。
  if (typeof document !== 'undefined') document.documentElement.setAttribute('lang', current);
  // R938：装载期定档同样要广播——纯 DOM 消费者（运行环境角标）早于 React 挂载就已存在，
  // 只置档不通知会让它带着定档前的语言一直停在那儿（React 树因渲染发生在定档后看不出）。
  for (const cb of localeSubs) cb(current);
  return current;
}

/** 翻译：zh-CN 回原文；en 查表，缺译回落原文（产品永不空串）。vars 用 {name} 插值。 */
export function t(msg: string, vars?: Record<string, string | number>): string {
  let out = current === 'en' ? (EN[msg] ?? msg) : msg;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return out;
}

/**
 * 共享词表（动态键白名单，I18N_DESIGN §二）：这些键经 `t(变量)` 动态使用（如器件中文名
 * `CN_NAME[type]`），完备性闸扫不到字面量——显式登记后免孤儿检查，但闸照查「英文表必须有、译文无 CJK」。
 * ⛔ 借口动态使用绕闸：新动态键必须进这份名单，一份声明一处真相。
 */
export const SHARED_VOCAB: ReadonlySet<string> = new Set([
  // 器件中文名（CN_NAME 值；cellMenu toast 的 sgnName、侧栏/画布/放置菜单的显示点动态插值）
  '加法器', '减法器', '乘法器', '除法器', '取模', '幂运算', '取负', '正号器',
  '相等比较', '不等比较', '小于比较', '小于等于', '大于比较', '大于等于', '左移', '右移',
  '与门', '或门', '非门', '异或门', '与非门', '或非门', '同或门',
  '按钮', '时钟', '指示灯', '输入引脚', '输出引脚', '自定义门', 'D 触发器', '常量',
  '七段数码管', '数值显示', '数值输入', '多路选择器', '独热选择器', '稀疏选择器', '缓冲器',
  '合线器', '总线切片', '分线器', '零扩展', '符号扩展',
  '与归约', '或归约', '异或归约', '与非归约', '或非归约', '同或归约', '存储器 (RAM)', '状态机',
  // 调色板分组名（PALETTE.group）与沙盒侧栏面板标题（SANDBOX_PANEL_TITLE 值）
  '逻辑门', '输入 / 输出', '时序', '运算', '比较', '选择 / 移位', '总线', '存储', '显示',
  '文件', '部件', '层次结构', '侧栏', '寄存器 EN/RST',
  // 内置示例名（SandboxCanvas 插入示例 toast 动态插值）
  '半加器', '4 位二进制计数器', '数字钟（计数器 + 译码 + 数码管）',
  // Home 示例画廊（R939：shared/examples.ts 的题/说明走 t(动态)，键面在数据主人）
  '与门（门级）', '原始门实例化 —— 最小的设计。点击 a、b 切换电平。',
  '半加器（行为级）', 'assign 与门电路：由两个输入得到和与进位。非常适合作为第一个组合逻辑示例。',
  '二选一多路选择器', '带选择条件赋值。可观察 Yosys 如何把它映射为门电路。',
  '4 位计数器（行为级，带时钟）', '带异步复位的行为级 always 块。寄存器上电为 x —— 点一次「复位」清零，再点一次释放，自由运行的 clk 即开始计数。',
  '全加器（层次化）', '两个半加器实例加一个或门 —— 展示模块实例化与网表形式的层次结构。',
  // 下拉选项标签（MemPorts/DffPorts 渲染点 t(动态)）与 CONTROLS name/desc
    '无时钟（组合读）', '时钟 ↑', '时钟 ↓', '无使能', '使能 高有效', '使能 低有效', '无', '高有效', '低有效',
    '置位 S', '清零 R', '异步装载',
    '边沿采样（不勾＝没有时钟，每次求值都把 D 直接送到 Q）', '不满足电平时保持原值', '立即生效，不等边沿',
    '只在有效边沿生效', '与数据同宽的逐位置位', '与数据同宽的逐位清零', '有效时把 AD 端口的值直接送到 Q',
  // F12／U11：设置分类族名（渲染点 t(g.label) 两处——SettingsWorkbench 左栏 TOC 与 SettingsPanel 分类栏）。
  // 名册 SETTINGS_GROUPS 那颗 label 就是使用点，⛔ 为了喂这把孤儿尺在面板里再抄一份字面串（两份族名＝漂移）。
  '外观', '编译', '沙盒', '绑定', '助手', 'MCP 与授权', '窗口', '编辑器', '键盘快捷键', '其它',
  // 设置面板 WHY/SOURCE 两张表的值（R245/#172：渲染点 t(动态)——即时换档后 EN 模式这两张脸也跟着翻）
  '类型不对', '超出可用范围', '不在名单里', '当前版本没有这个设置项',
  '工程那份文件', 'VS Code 设置（含用户级）', '还没有工程配置文件，当前都是默认值', '配置文件读取失败',
  // B64：设置面板 SETTINGS_DESC 表的值（每颗键一句话描述——渲染点 t(SETTINGS_DESC[k]) 动态键）
  '编译的顶层模块名（空＝自动推断）', '传给 Yosys 的附加命令行参数', '编译时不平铺设计（保留模块层级）',
  '编译时关闭优化', '源文件改动后自动重新编译', '画布网格大小', '在画布上显示网格',
  '放置器件与连线时吸附到网格', '连线走线风格（metro／直角／直线）', '新建信号的默认位宽',
  '编译完成后自动开始仿真', '仿真步进的时间间隔（毫秒）', '编译期折叠常量表达式',
  '绑定策略（auto＝同名兜底；strict＝未录入不兜底）', '回答你的 AI 服务',
  '允许 AI 执行终端命令（默认关闭）', '界面语言（auto＝跟随宿主）',
  '编译最长等待时间（毫秒），超时自动停止',
  // Agent 双面板停止状态机（t(AGENT_STOP_*) 动态键）
  '停止确认中…', '停止请求未确认，后台可能仍在运行', '重试停止',
  '正在确认后台状态…', '检查并解除锁', '后台已结束，可以继续输入',
  // 条件键（渲染点 t(embedded ? '电路画布工作区' : '电路画布')——字面量收集器只认 t( 紧跟引号的形，
  // 三目里那两颗静态键扫不到；登记后免孤儿红，译文照查）
  '电路画布工作区',
  // AI 服务后端描述名（R942：SettingsPanel 的 t(r.label)；Aider/Claude Code/opencode 品牌名仍留数据）
  '罐头演示（mock）',
]);
