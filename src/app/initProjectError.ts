import { t } from '../i18n';

/**
 * R1039：把「接口被工程配置裁掉」翻成人话。原始技术串单独返回，调用方决定是否折进
 * 「技术详情」；⛔ 把 `[API_SURFACE_DENIED] ... rpc 端点 ...` 直接糊到用户脸上。
 */
export function initProjectFailure(raw: string): { message: string; detail: string | null } {
  if (/\[API_SURFACE_DENIED\]/.test(raw) && /initProject/.test(raw)) {
    return {
      message: t('这个工程没有启用「初始化 .vv 骨架」的接口（initProject），所以没有写入任何文件。请在工程的 .vv/api.json 里允许 host.initProject，或重建工程配置后再试。'),
      detail: raw,
    };
  }
  return { message: raw, detail: null };
}
