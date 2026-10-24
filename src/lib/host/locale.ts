/**
 * 桌面壳的**渲染前**语言进路（R200／束22／#158 下半）。
 *
 * 为什么要有这颗文件：`verilogViz.language` 那颗键到束20 为止**两壳都⛔ 读者**（束20 先给扩展壳接上了
 * ——那条线由 `extension/src/webviewAssets.ts` 注 `<meta name="vv-locale">`）。桌面⛔ 这条通道：
 * Tauri 那扇窗是**声明式**建起来的（⛔ 地方注 HTML），而 `webview.eval` 跑得⛔ 晚——
 * 四颗入口都在**模块顶层** `initLocale()`，等到宿主回话时字已经画上去了（`t()` 读的是模块级那颗 `current`）。
 * ⇒ 这一颗把"问宿主"提到 **render 之前**，并且**有界**：⛔ 让用户对着一颗不会回的桥干等（那条纪律同 #142 的选目录框）。
 *
 * ⚠ 三条例外照旧走**同一颗** `initLocale()`（那份唯一读者⛔ 动）：
 *   · 扩展壳／浏览器预览＝⛔ `__TAURI__` ⇒ 跳过问宿主，直接 `initLocale()` 读宿主早先注入的 meta；
 *   · 闸门／无头环境＝那颗桥问不到 ⇒ 到点回落 zh-CN（I18N_DESIGN §一修订：语言⛔ 依赖"跑测试那台机器"，
 *     所以这里⛔ 读 `navigator.language`——桌面壳的**唯一**自动源就是用户显式写的那颗设置）；
 *   · 工程写了而⛔ 认的值 ⇒ 交回"没说"那一档（`resolveLanguage` 的 `ignored` 那句仍⛔ 上屏＝#158 剩下的那颗）。
 */
import { initLocale } from '../../i18n';
import { resolveLanguage, safeLocaleToken } from '../../../shared/languageOwner';
import { bridgeConfigProvenance, isDesktopShell } from './desktop';

/** 问宿主那颗语言设置的预算（桌面＝本地进程，一次 `getConfig` 早于首帧就回；这里⛔ 让它成为白等）。 */
const HOST_BUDGET_MS = 400;

/**
 * 那颗原始值 → 上屏那一档（**纯**一颗，⛔ DOM／⛔ 桥：判据就在这一格，node 环境也量得到）。
 * 桌面⛔ "IDE 显示语言"可问 ⇒ 第二参恒 `null`（`resolveLanguage` 因此在桌面只会有 `projectSetting`／`none` 两档）。
 */
export function localeSeed(rawLanguage: unknown): { token: string | null; ignored: string | null } {
  const decision = resolveLanguage(rawLanguage ?? null, null);
  return { token: decision.value ? safeLocaleToken(decision.value) : null, ignored: decision.ignored };
}

/** 渲染前那一拍：桌面壳先有界地问一次宿主，把结论落成 `<meta name="vv-locale">`，再交回唯一读者。 */
export async function bootLocale(budgetMs: number = HOST_BUDGET_MS): Promise<void> {
  if (isDesktopShell()) {
    const got = await Promise.race([
      bridgeConfigProvenance().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), budgetMs)),
    ]);
    const { token } = localeSeed(got?.languageRaw ?? null);
    if (token && typeof document !== 'undefined') {
      // 复用扩展壳那条**同一个通道**（meta）＝前端那颗唯一读者⛔ 需要第二条分支；
      // `safeLocaleToken` 在写入点再闸一次：这颗串来自工程文件。
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'vv-locale');
      meta.setAttribute('content', token);
      document.head.prepend(meta);
      document.documentElement.setAttribute('lang', token);
    }
  }
  initLocale();
}
