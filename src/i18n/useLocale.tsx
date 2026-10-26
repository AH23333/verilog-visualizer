// R245／#172：把「换档」接到 React 的那颗桥（设计正本＝docs/I18N_DESIGN.md §一修订）。
// `t()` 在调用期读 i18n 内核那颗 `current` ⇒ 即时换语言＝置档（setLocale 广播）＋让**入口根**重渲染，
// 整棵树重新执行 build ⇒ 全部 t() 按新档说话。⛔ 重载（丢没保存的画布）、⛔ remount（paper／面板开合全保留）。
import { useSyncExternalStore, type ReactElement } from 'react';
import { getLocale, subscribeLocale, type Locale } from './index';

/** 换档订阅的 hook 面：locale 变 ⇒ 持有者重渲染。 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale);
}

/** 入口根的换档壳：locale 变 ⇒ 本组件重渲染 ⇒ `render()` 交回**全新**的元素树 ⇒ 整树重渲染（⛔ remount）。
 *  ⚠ 用 render-prop 而⛔ children：children 是「同一颗元素引用」，换档重渲染时 React 对它 bail out＝整树装死。 */
export function LocaleLive({ render }: { render: () => ReactElement }): ReactElement {
  useLocale();
  return render();
}
