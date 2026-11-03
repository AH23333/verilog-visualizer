import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { bridgeSearchInProject, type SearchOptions, type SearchReceipt } from '../lib/host/desktop';
import { groupRows, splitHitText, truncationKey } from './searchLogic';

/**
 * 批次 C1：侧栏「搜索」视图（VS Code 搜索面对表——输入框＋三开关＋按文件分组结果＋点行跳编辑区）。
 *
 * ⚠ 会话状态（输入/开关/回包/错误）主人住 IdeShell（SearchSession）——本视图随侧栏折叠与
 *   视图切换会**卸载重挂**，状态若存本地＝每次展开丢输入和结果（用户点名要的那条纪律）。
 * ⚠ 空查询⛔ 发枪（宿主 BAD_ARGS 拒，前端自己拦＝⛔ 拿整仓灌通道）；连开多枪按序号收口，
 *   迟到的旧回包⛔ 覆盖新结果（R415 runCheck 的 chkSeq 同款）。
 * ⚠ 开关翻动时**已有结果才重跑**（VS Code 同形）；没结果＝只记档，⛔ 替用户开一枪。
 */

/** 搜索会话（IdeShell 持态；busy/error 都进这份账——折叠重挂后连"正在搜"都不丢）。 */
export interface SearchSession {
  query: string;
  opts: SearchOptions;
  receipt: SearchReceipt | null;
  error: string | null;
  busy: boolean;
}
export const EMPTY_SEARCH_SESSION: SearchSession = {
  query: '',
  opts: { caseSensitive: false, regex: false, wholeWord: false },
  receipt: null,
  error: null,
  busy: false,
};

interface Props {
  session: SearchSession;
  /** 增量打补丁（⛔ 视图自己攒整份 state——会话主人在壳）。 */
  onPatch: (patch: Partial<SearchSession>) => void;
  /** 聚焦信号（search.focus 每按一次 +1——已在搜索面时再按也能把光标拉回输入框）。 */
  focusTick: number;
  /** 点命中 → 跳编辑器（file 根相对名；line/col 1 起）。 */
  onOpenHit: (file: string, line: number, col: number) => void;
}

/** 宿主那句带 `[API_*]` 的失败串原样上屏（IdeShell.why 同口径：裁长度⛔ 把侧栏撑破）。 */
const why = (e: unknown) => String((e as Error)?.message || e).slice(0, 160);

export default function SearchView({ session, onPatch, focusTick, onOpenHit }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  // 聚焦信号：命令/活动栏钮每次 +1 都把光标拉回输入框（挂载那一拍也走这里＝打开即聚焦）。
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusTick]);

  const run = (queryRaw: string, opts: SearchOptions) => {
    const query = queryRaw.trim();
    if (!query) { onPatch({ receipt: null, error: null, busy: false }); return; }
    const my = ++seq.current;
    onPatch({ busy: true, error: null });
    bridgeSearchInProject(query, opts)
      .then((r) => { if (seq.current === my) onPatch({ receipt: r, busy: false }); })
      .catch((e) => { if (seq.current === my) onPatch({ receipt: null, error: why(e), busy: false }); });
  };

  const toggle = (key: keyof SearchOptions) => {
    const opts = { ...session.opts, [key]: !session.opts[key] };
    onPatch({ opts });
    if (session.query.trim() && session.receipt) run(session.query, opts);
  };

  const rows = session.receipt ? groupRows(session.receipt) : [];
  const trunc = session.receipt ? truncationKey(session.receipt) : null;

  return (
    <div className="ide-search" data-workbench-search>
      <div className="ide-search-box">
        <input
          ref={inputRef}
          className="ide-search-input"
          data-workbench-search-input
          aria-label={t('在工程中搜索')}
          placeholder={t('在工程中搜索')}
          value={session.query}
          onChange={(e) => onPatch({ query: e.target.value })}
          onKeyDown={(e) => { if (e.key === 'Enter') run(session.query, session.opts); }}
        />
        <div className="ide-search-toggles">
          <button type="button" className={'ide-search-toggle' + (session.opts.caseSensitive ? ' ide-search-toggle-on' : '')}
            title={t('区分大小写')} aria-label={t('区分大小写')} aria-pressed={session.opts.caseSensitive} data-workbench-search-case onClick={() => toggle('caseSensitive')}>
            <span className="codicon codicon-case-sensitive" /></button>
          <button type="button" className={'ide-search-toggle' + (session.opts.regex ? ' ide-search-toggle-on' : '')}
            title={t('正则表达式')} aria-label={t('正则表达式')} aria-pressed={session.opts.regex} data-workbench-search-regex onClick={() => toggle('regex')}>
            <span className="codicon codicon-regex" /></button>
          <button type="button" className={'ide-search-toggle' + (session.opts.wholeWord ? ' ide-search-toggle-on' : '')}
            title={t('全词匹配')} aria-label={t('全词匹配')} aria-pressed={session.opts.wholeWord} data-workbench-search-word onClick={() => toggle('wholeWord')}>
            <span className="codicon codicon-whole-word" /></button>
        </div>
      </div>
      {session.busy && <p className="ide-search-note">{t('搜索中…')}</p>}
      {session.error && (
        <p className="ide-op-error" data-workbench-search-error>{t('搜索没能跑起来：')}{session.error}</p>
      )}
      {!session.busy && !session.error && session.receipt && (
        <>
          <p className="ide-search-note" data-workbench-search-summary>
            {session.receipt.matchCount === 0
              ? t('工程里没有命中。')
              : t('{n} 处命中 · {m} 份文件', { n: session.receipt.matchCount, m: session.receipt.results.length })}
          </p>
          {trunc === 'match' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated>{t('命中太多——这次只回前 {n} 处（命中帽）。', { n: session.receipt.matchCount })}</p>
          )}
          {trunc === 'file' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated>{t('含命中的文件太多——这次只回前 {n} 份（文件帽）。', { n: session.receipt.results.length })}</p>
          )}
          {trunc === 'scan' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated>{t('工程太大——只翻了前 {n} 份文件就停了（扫描帽）。', { n: session.receipt.scannedFiles })}</p>
          )}
          {trunc === 'bytes' && (
            <p className="ide-sec-truncated" data-workbench-search-truncated>{t('工程太大——读取量到帽，只翻了 {n} 份文件（字节帽）。', { n: session.receipt.scannedFiles })}</p>
          )}
          {rows.map((g) => (
            <div key={g.file} className="ide-search-file" data-workbench-search-file={g.file}>
              <div className="ide-search-file-head">
                <span className="codicon codicon-file-code" />
                <span className="ide-search-file-name">{g.file}</span>
                <span className="ide-search-file-count">{t('{n} 处 · {m} 行', { n: g.hits.length, m: g.lineCount })}</span>
              </div>
              {g.hits.map((h, i) => (
                <button key={`${h.line}:${h.col}:${i}`} type="button" className="ide-search-hit"
                  data-workbench-search-hit={`${g.file}:${h.line}:${h.col}`}
                  onClick={() => onOpenHit(g.file, h.line, h.col)}
                  title={t('第 {n} 行，第 {c} 列', { n: h.line, c: h.col })}>
                  <span className="ide-search-lineno">{h.line}</span>
                  <span className="ide-search-text">
                    {splitHitText(h).map((seg, j) => (seg.mark ? <mark key={j}>{seg.text}</mark> : <span key={j}>{seg.text}</span>))}
                    {h.textTruncated && <span className="ide-search-cut">⋯</span>}
                  </span>
                </button>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
