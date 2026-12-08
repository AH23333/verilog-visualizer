import { t } from '../i18n';

/**
 * R1040：全壳统一的「用户错误」翻译层。
 *
 * 宿主/桥返回的是带 `[CODE]` 的开发串（例如 `[ENTRY_UNREADABLE] ...（可能刚被改名或删掉）`）；
 * 这些串适合日志，不适合直接糊到用户脸上。本模块只做三件事：
 *   1. 把已知错误码翻成「发生了什么」；
 *   2. 明确告诉用户下一步点哪里/改什么；
 *   3. 原始串折进 detail，由 UI 收进「技术详情」。
 *
 * ⛔ 在调用点各写一套 if：错误码、动作话术和折叠规则只住这里一份。
 * 未知错误也⛔ 把 `[CODE]` 留在主句——主句只说人话，诊断码只进 detail。
 */
export type ErrorContext = 'explorer' | 'home' | 'editor' | 'problem' | 'notice' | 'generic';

export interface UserError {
  title: string;
  message: string;
  action: string;
  detail: string | null;
  code: string | null;
}

const CODE_RE = /\[([A-Z][A-Z0-9_]{1,})\]/;

/** 93-1：OS 错误判据两把语义（本体与 inline 出口共用，⛔ 两把尺）。 */
const OS_MISSING_RE = /os error 2\b|no such file|cannot find the file/i;
const OS_ACCESS_DENIED_RE = /os error 5\b|access is denied|permission denied|eacces|拒绝访问/i;
function looksLikeOsError(text: string): boolean {
  return OS_MISSING_RE.test(text) || OS_ACCESS_DENIED_RE.test(text);
}

function clean(raw: string): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim();
}

function defaultTitle(context: ErrorContext): string {
  switch (context) {
    case 'explorer': return t('操作没有完成');
    case 'home': return t('清单没能读出来');
    case 'editor': return t('文件打开失败');
    case 'problem': return t('操作没有完成');
    case 'notice': return t('操作没有完成');
    default: return t('操作没有完成');
  }
}

function defaultAction(context: ErrorContext): string {
  switch (context) {
    case 'explorer': return t('请检查文件夹是否还在、是否有读取权限，然后点「刷新」重试。');
    case 'home': return t('请确认工程目录仍然存在并且有读取权限，然后重试。');
    case 'editor': return t('请检查文件是否还在、是否有读写权限，然后重新打开。');
    case 'problem': return t('按提示修正后重新编译。');
    case 'notice': return t('请重试；如果仍然失败，展开「技术详情」查看错误码。');
    default: return t('请重试；如果仍然失败，展开「技术详情」查看错误码。');
  }
}

/** 从原始串里取一个「文件名」类参数；取不到就交回空串，让调用句仍能读通。 */
function fileOf(raw: string): string {
  const m = raw.match(/(?:入口文件读不到|文件读不到|cannot read the entry file)\s*[：:]\s*([^（(\n]+)/i);
  return (m?.[1] ?? '').trim();
}

function moduleOf(raw: string): string {
  return raw.match(/模块「([^」]+)」/)?.[1]?.trim() ?? '';
}

function targetOf(raw: string): string {
  return raw.match(/取(?:部件)?「([^」]+)」/)?.[1]?.trim() ?? '';
}

export function userError(raw: string, context: ErrorContext = 'generic'): UserError {
  const text = clean(raw);
  const code = text.match(CODE_RE)?.[1] ?? null;
  const base = { detail: code ? text : null, code };

  if (code === 'ENTRY_UNREADABLE') {
    const file = fileOf(text);
    return {
      ...base,
      title: t('入口源码读不到'),
      message: file
        ? t('找不到「{file}」。它可能被改名、移动或删除了。', { file })
        : t('选中的入口源码读不到。它可能被改名、移动或删除了。'),
      action: t('在左侧资源管理器里重新选择入口源码；如果文件还在，先点「刷新」。'),
    };
  }

  if (code === 'BINDING_MISSING') {
    const inst = moduleOf(text);
    const file = text.match(/（在 ([^）]+)）/)?.[1]?.trim() ?? '';
    return {
      ...base,
      title: t('部件还没有绑定'),
      message: inst
        ? t('模块「{inst}」{where}还没有选择实现文件。', { inst, where: file ? t('（在 {file}）', { file }) : '' })
        : t('有子部件还没有选择实现文件。'),
      action: t('打开工具条的「部件绑定」，为它指定实现文件。'),
    };
  }

  if (code === 'BINDING_UNRESOLVED_RECORD') {
    const inst = moduleOf(text);
    const target = targetOf(text);
    return {
      ...base,
      title: t('绑定记录和文件对不上'),
      message: inst
        ? t('模块「{inst}」的绑定记录指向「{target}」，但目标文件里找不到它。', { inst, target: target || t('这个实现') })
        : t('绑定记录指向的模块在目标文件里找不到。'),
      action: t('打开「部件绑定」，重新选择实现文件。'),
    };
  }

  if (code === 'UNRESOLVED_REF') {
    const inst = moduleOf(text);
    const target = targetOf(text);
    return {
      ...base,
      title: t('部件文件不可用'),
      message: inst
        ? t('模块「{inst}」指向的部件「{target}」不存在，或不是合法的电路文件。', { inst, target: target || t('这个部件') })
        : t('绑定记录指向的部件文件不存在，或不是合法的电路文件。'),
      action: t('重新选择部件文件，或改绑到可用的实现。'),
    };
  }

  if (code === 'SCHEMA_INVALID') {
    const inst = moduleOf(text);
    const target = targetOf(text);
    return {
      ...base,
      title: t('这个绑定目标不受支持'),
      message: inst
        ? t('模块「{inst}」绑定到了「{target}」，这种目标不能作为实现。', { inst, target: target || t('这个目标') })
        : t('只能绑定到 .v/.sv/.vh 里的模块，或 .djs/.gate 部件。'),
      action: t('改绑到受支持的模块或部件文件。'),
    };
  }

  if (code === 'API_SURFACE_DENIED') {
    return {
      ...base,
      title: t('当前工程没有开放这个操作'),
      message: t('这个操作需要的接口被工程配置关掉了，所以没有写入任何文件。'),
      action: t('在工程的 .vv/api.json 里允许对应接口，或重建工程配置后再试。'),
    };
  }

  if (code === 'API_NOT_FOUND' && /createFile 没建[：:]父目录不在/.test(text)) {
    return {
      ...base,
      title: t('文件没能新建'),
      message: t('目标文件夹不存在，所以文件没有创建。'),
      action: t('先在资源管理器里选中一个已有文件夹，或新建文件夹后再新建文件。'),
    };
  }

  if (code === 'API_NOT_FOUND') {
    return {
      ...base,
      title: t('这个文件或接口不存在'),
      message: t('当前工程里找不到要打开的文件，或这个版本不支持该接口。'),
      action: t('在资源管理器里刷新文件列表，再重新打开；仍然失败就更新应用。'),
    };
  }

  if (code === 'API_TOO_LARGE') {
    return {
      ...base,
      title: t('文件太大，无法在这里打开'),
      message: t('这个文件超过了当前界面的读取上限。'),
      action: t('换一个小一点的文件，或用外部编辑器打开。'),
    };
  }

  if (OS_MISSING_RE.test(text)) {
    return {
      ...base,
      title: t('文件或文件夹不在了'),
      message: t('它可能被移动、改名或删除了。'),
      action: t('在资源管理器里点「刷新」；如果它确实被删了，从「最近工程」重新打开。'),
    };
  }

  if (OS_ACCESS_DENIED_RE.test(text)) {
    return {
      ...base,
      title: t('没有权限访问'),
      message: t('当前账号没有读取或写入这个位置的权限。'),
      action: t('换一个有权限的位置，或修改文件权限后重试。'),
    };
  }

  if (code) {
    return {
      ...base,
      title: defaultTitle(context),
      message: t('系统返回了一个错误，详细信息已收起。'),
      action: defaultAction(context),
    };
  }

  return {
    ...base,
    title: defaultTitle(context),
    message: text || t('系统返回了一个错误，请重试。'),
    action: defaultAction(context),
  };
}

/** 通知/Problems 这类只有一行文本的出口：主句＋动作压成一句，⛔ 留 `[CODE]`。 */
export function userErrorLine(raw: string, context: ErrorContext = 'notice'): string {
  const e = userError(raw, context);
  return `${e.title}：${e.message} ${e.action}`.trim();
}

/**
 * Problems/诊断这类「可能已经人话」的出口：只在原文带错误码或 OS 错误时翻译；
 * 普通校验句原样保留，⛔ 给每一条都套一遍通用动作（那会把面板刷成复读机）。
 */
export function userErrorInline(raw: string, context: ErrorContext = 'problem'): string {
  const text = clean(raw);
  if (!CODE_RE.test(text) && !looksLikeOsError(text)) return text;
  return userErrorLine(text, context);
}
