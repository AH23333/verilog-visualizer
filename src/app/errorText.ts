import { t } from '../i18n';

/** 把宿主/桥错误压成一行可上屏文本：空错误说「未知原因」，长错误截 160 字。 */
export function errorText(error: unknown, maxLength = 160): string {
  const message = (error as { message?: unknown } | null | undefined)?.message;
  const raw = typeof message === 'string' ? message : typeof error === 'string' ? error : '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLength) || t('未知原因');
}
