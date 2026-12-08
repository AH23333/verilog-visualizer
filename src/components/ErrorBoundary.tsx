import { Component, type ReactNode } from 'react';
import { t } from '../i18n';   // R372：兜底脸也过 i18n（审查 P2-5——硬编码英文三句）
import { preserveDirtyBuffersForCrash } from '../app/crashRecovery';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    // UI-38：在 React 卸载整棵子树前同步冲账脏缓冲；否则 SourcePanel cleanup 会把
    // 未保存正文连同日记一起清掉，“重试”后只剩磁盘旧版。
    preserveDirtyBuffersForCrash();
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught error:', error, info);
  }

  handleReset = () => {
    // UI-38：原地 setState 会重建整壳却没有恢复入口；改为受控重载，让 boot 恢复链消费
    // 刚冲账的日记（磁盘旧版打底、未保存正文保持脏）。
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div
          style={{
            width: '100vw',
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg)',
            color: 'var(--text)',
            fontFamily: 'inherit',
            gap: 16,
            padding: 32,
          }}
        >
          <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <div style={{ fontSize: 'var(--fs-xxl)', opacity: 0.3 }}>!</div>
          <h2 style={{ fontSize: 'var(--fs-xxl)', fontWeight: 600 }}>
            {t('应用遇到了意外错误')}
          </h2>
          <p
            style={{
              fontSize: 'var(--fs-md)',
              color: 'var(--text-secondary)',
              maxWidth: 480,
              textAlign: 'center',
              lineHeight: 1.6,
            }}
          >
            {t('这可能是 Verilog 语法无效或渲染问题导致的。详情见下方错误信息。')}
          </p>
          {this.state.error && (
            <pre
              style={{
                maxWidth: 560,
                maxHeight: 160,
                overflow: 'auto',
                padding: 12,
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--fs-sm)',
                fontFamily: 'monospace',
                color: 'var(--danger)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {this.state.error.message}
            </pre>
          )}
          </div>
                    <button type="button"
            onClick={() => window.location.reload()}
            style={{ padding: '8px 20px', background: 'var(--surface)', color: 'var(--text-primary)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: 'var(--fs-md)', fontWeight: 500, cursor: 'pointer', }}
          >
            {t('重新加载窗口')}
          </button>
<button type="button"
            autoFocus
            onClick={this.handleReset}
            style={{
              padding: '8px 20px',
              background: 'var(--accent)',
              color: 'var(--vscode-button-foreground, #fff)',
              border: 'none',
              borderRadius: 'var(--radius-md)',
              fontSize: 'var(--fs-md)',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {t('重试')}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}