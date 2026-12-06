import { t } from '../i18n';

/**
 * R1012：状态栏工程清单的英文单复数。
 * `{n} sources · {m} documents` 在 1 份时读成「1 sources · 1 documents」；
 * 中文量词不分单复数，英文四条分支各给一条完整译文，⛔ 在组件里拼 `source(s)`。
 */
export function statusCountsLabel(sources: number, docs: number): string {
  if (sources === 1 && docs === 1) return t('1 份源码 · 1 份文档');
  if (sources === 1) return t('1 份源码 · {m} 份文档', { m: docs });
  if (docs === 1) return t('{n} 份源码 · 1 份文档', { n: sources });
  return t('{n} 份源码 · {m} 份文档', { n: sources, m: docs });
}
