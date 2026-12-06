import type { HTMLAttributes } from 'react';
import { t } from '../i18n';
import { userError, type ErrorContext, type UserError } from './userError';

type DataProps = { [K in `data-${string}`]?: string };

export interface IdeErrorProps extends Omit<HTMLAttributes<HTMLDivElement>, 'title'>, DataProps {
  /** 原始错误串（可带 `[CODE]`），或调用方已经折好的 UserError。 */
  error: string | UserError;
  context?: ErrorContext;
  /** 覆盖标题/动作（例如「初始化工程失败」「请打开 .vv/api.json」）。 */
  title?: string;
  action?: string;
  /** 覆盖原始细节；undefined＝用 userError 的结果，null＝不显示。 */
  detail?: string | null;
  compact?: boolean;
  onDismiss?: () => void;
}

/**
 * R1040：壳里唯一错误卡。所有会「红一下」的地方都长这一张脸：
 * 图标 + 标题 + 发生了什么 + 下一步动作 + 折叠技术详情。
 * ⛔ 各面板再写 `<p className="d">` / 裸 `<p className="ide-op-error">` 的第二套。
 */
export default function IdeError({
  error, context = 'generic', title, action, detail, compact = false,
  onDismiss, className, ...rest
}: IdeErrorProps) {
  const info = typeof error === 'string' ? userError(error, context) : error;
  const shownTitle = title ?? info.title;
  const shownAction = action ?? info.action;
  const shownDetail = detail === undefined ? info.detail : detail;
  return (
    <div
      className={`ide-error${compact ? ' ide-error-compact' : ''}${className ? ` ${className}` : ''}`}
      role="alert"
      {...rest}>
      <span className="codicon codicon-error ide-error-icon" aria-hidden="true" />
      <div className="ide-error-main">
        <div className="ide-error-title">{shownTitle}</div>
        <div className="ide-error-message">{info.message}</div>
        {shownAction && (
          <div className="ide-error-action">
            <span className="codicon codicon-arrow-right" aria-hidden="true" />
            <span>{shownAction}</span>
          </div>
        )}
        {shownDetail && (
          <details className="ide-error-detail">
            <summary>{t('技术详情')}</summary>
            <code>{shownDetail}</code>
          </details>
        )}
      </div>
      {onDismiss && (
        <button type="button" className="ide-error-close" aria-label={t('关闭错误提示')} onClick={onDismiss}>
          <span className="codicon codicon-close" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
