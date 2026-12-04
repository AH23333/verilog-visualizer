import { subscribeLocale, t } from '../i18n';

/** 独立文档入口的主地标与 H1 住在 doc.html 静态壳里（先于 React/axe 存在），
 *  但静态文字不会跟 i18n 换档。这里在挂载前与换档时把它们同步成当前语言。 */
export const DOC_MAIN_ID = 'vv-doc-main';

export function syncDocShellA11y(doc: Document = document): void {
  const main = doc.getElementById(DOC_MAIN_ID);
  if (!main) return;
  const label = t('电路文档');
  main.setAttribute('aria-label', label);
  const h1 = main.querySelector('h1');
  if (h1) h1.textContent = label;
}

/** 挂载期同步一次，并跟随 setLocale 换档。返回退订（入口常驻，测试可收）。 */
export function installDocShellA11y(): () => void {
  syncDocShellA11y();
  return subscribeLocale(() => syncDocShellA11y());
}
