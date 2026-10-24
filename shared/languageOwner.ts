/**
 * `verilogViz.language` 那颗的**唯一**取舍主人（R200／束20／#158）。
 *
 * 为什么要有这颗文件：现读到本批之前，那颗键在**两壳都⛔ 读者**——
 * `shared/hostConfig.ts` 的 15 颗表⛔ 含它（有意，免得谎报"画布读得到语言"），
 * 而 `extension/src/webviewAssets.ts` 注进 `<meta name="vv-locale">` 的是 `vscode.env.language`＝**IDE 显示语言**。
 * 结果＝用户照 `contributes.configuration` 写了 `verilogViz.language`：编辑器认（它 declare 了 enum），
 * 运行期⛔ 一处读它＝**死键**（与 #121／#148 同族："写了而⛔ 有人管"）。
 *
 * 这颗主人只管两件事：① **工程设置优先**（用户显式挑的那一档盖过自动探测），
 * ② **⛔ 拿原文进 HTML**（②那半由 `extension/src/html.ts` 在**写入点**自己再闸一次＝纵深防御：
 * 调用方⛔ 保证交的是干净串——那颗值现在来自**工程文件**，而工程文件是可以由别人写的）。
 *
 * ⚠ 词表与 `extension/package.json` 的 `contributes.configuration.properties["verilogViz.language"].enum`
 * 同一颗（现读 `["auto","zh-CN","en"]`，default `auto`）：**`auto` 与空串都算"没说"**——
 * 它是**默认值**，把它点成"不认识"等于一开机就报错（名册 849 那颗"告警⛔ 常驻噪音"）。
 * 认得的语系只有 `zh*`／`en*`，因为 `src/i18n/index.ts::normalizeLocale` 真认的就这两档。
 */

export type LanguageSource = 'projectSetting' | 'hostDisplay' | 'none';

export interface LanguageDecision {
  /** 交上屏的那一颗；`none` 时＝null（⛔ 注 meta＝前端按"未宿主化环境"走 zh-CN 缺省）。 */
  value: string | null;
  /** 这颗值是**谁**定的——上屏时要说得出口（⛔ 让用户从界面语言倒推自己那行设置有没有生效）。 */
  source: LanguageSource;
  /** 工程里写了而⛔ 认的原文（没写／写的是 `auto`＝null）。⛔ 静默丢掉用户显式写的东西。 */
  ignored: string | null;
}

/** `auto`／空／非字符串＝"没说"。 */
function isUnset(s: string): boolean { return s === '' || s.toLowerCase() === 'auto'; }

/** 只认 `zh*`／`en*`；交回前端认得的那一档（大小写／`_`／地区后缀都吃下，如 `ZH_cn`、`en-US`）。 */
export function languageToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (isUnset(s)) return null;
  if (/^zh([-_][a-z0-9-]+)?$/.test(s)) return 'zh-CN';
  if (/^en([-_][a-z0-9-]+)?$/.test(s)) return 'en';
  return null;
}

/**
 * 取舍：**工程设置写了且认得 → 用它**；写了但⛔ 认得 → 回落宿主显示语言**并把原文带出来**（点名交调用方上屏）；
 * 没写（或 `auto`）→ 宿主显示语言（**原样**交出去，`normalizeLocale` 那头"其余→en"的分档语义⛔ 在这里改，
 * 改了就等于动 I18N_DESIGN §一）；两者都没 → `none`。
 */
export function resolveLanguage(setting: unknown, hostDisplay?: unknown): LanguageDecision {
  const disp = typeof hostDisplay === 'string' && !isUnset(hostDisplay.trim()) ? hostDisplay.trim() : null;
  const rawSetting = typeof setting === 'string' ? setting.trim() : '';
  if (rawSetting && !isUnset(rawSetting)) {
    const hit = languageToken(rawSetting);
    if (hit) return { value: hit, source: 'projectSetting', ignored: null };
    return { value: disp, source: disp ? 'hostDisplay' : 'none', ignored: rawSetting };
  }
  return { value: disp, source: disp ? 'hostDisplay' : 'none', ignored: null };
}

/**
 * 写入点闸（`html.ts` 用）：任何值过不了 `[A-Za-z0-9_-]{1,20}` 就**当没说**（交回 null＝那颗 meta⛔ 注）。
 * ⛔ 靠调用方先洗过——这颗守的是"字符串要被插进 HTML 属性"那一维；
 * 引号／尖括号一旦进去，就是**替一份工程**在用户的 webview 里加料（CSP 带 nonce 也⛔ 该赌settings.json 里没有敌意串）。
 */
export function safeLocaleToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  return /^[A-Za-z0-9_-]{1,20}$/.test(s) ? s.toLowerCase() : null;
}
