// 判定这一颗的主人（R216／#108 半颗）：一条闸今天**到底判了几格**，从"只数 PASS 行"升成"两份独立读数互相核对"。
//
// 为什么不是"应跑格数基线"：那要每颗闸自报家门（`expectedCells`），而现读这批闸的格数是各档自己写的字面串
// （`ok('[4] …')` 的形状有好几种），⛔ 有一种静态推法能不出假红。⇒ 这一颗只做**当场能证**的那一维：
//   ① 闸门自己打的 banner（`"===== R68 fanin: 12 PASS / 0 FAIL / 3 UNVERIFIED ====="`）↔ 逐行数到的颗数
//      **不相等** ⇒ `SUSPECT`（同一跑里两个读数打架，⛔ 谁都不许当通过）；
//   ② banner 或逐行里的 `UNVERIFIED` 颗数 > 0 ⇒ 也记 `SUSPECT`——"跳过"⛔ 是"通过"（本文件头上那句老纪律）。
//      ⚠ 这一改会把 #74 那笔"16 格 UNVERIFIED"从静默 GREEN 里**捞出来**，下次跑批的 SUSPECT 颗数＝那笔账的大小。
//
// ⛔ 在这颗里做取舍的地方：跑批的 `spawnSync`／端口收尸／ENV_RE 签名都留在 `run-all.cjs`（动作那一维），
//    这里只吃**已经拿到手的输出行**⇒ 判据可以在无头环境里被单测钉住（同 `jump_to_source_at` 那把 `_at` 分身）。
const BANNER_RE = /(\d+)\s+PASS\s*\/\s*(\d+)\s+FAIL(?:\s*\/\s*(\d+)\s+UNVERIFIED)?/i;

/** 从输出行里数出三态要用的颗数（形状照旧 `run-all.cjs`：`^\s*PASS\b` 那三行）。
 *  有的活闸每行带 `[t+  123ms]` 秒表前缀（r-ai-composer-gate）；那一层只是日志皮，⛔ 让它把整行判据藏掉。 */
function countLines(lines) {
  const bare = (line) => line.replace(/^\s*\[t\+\s*\d+ms\]\s*/, '');
  const passLines = lines.filter((l) => /^\s*PASS\b/.test(bare(l))).length;
  const failLines = lines.filter((l) => /^\s*FAIL\b/.test(bare(l))).length;
  const fatalLines = lines.filter((l) => /^\s*FATAL\b/.test(bare(l))).length;
  const unverLines = lines.filter((l) => /^\s*UNVERIFIED\b/.test(bare(l))).length;
  return { passLines, failLines, fatalLines, unverLines };
}

/** 取**最后一颗** banner（有的闸门中途打进度、结尾才打总数；取第一颗＝读到自己骗自己）。 */
function lastBanner(lines) {
  let hit = null;
  for (const l of lines) { const m = BANNER_RE.exec(l); if (m) hit = m; }
  return hit ? { pass: Number(hit[1]), fail: Number(hit[2]), unver: hit[3] === undefined ? null : Number(hit[3]) } : null;
}

/**
 * 一条闸的终态。输入＝那跑的输出行＋外部事实（超时／退出码／环境签名命中）。
 * 状态优先级（⛔ 让新态盖过既有语义）：RED（有断言红）＞ ENVRED／RED（崩／环境）＞ NOVERDICT（一格都没判）＞ SUSPECT（读数打架）＞ GREEN。
 */
function classifyRun({ lines, timedOut = false, exitCode = 0, envHit = false }) {
  const c = countLines(lines);
  const banner = lastBanner(lines);
  const suspect = [];
  if (banner) {
    if (banner.pass !== c.passLines) suspect.push(`banner PASS=${banner.pass} ↔ 逐行=${c.passLines}`);
    if (banner.fail !== c.failLines) suspect.push(`banner FAIL=${banner.fail} ↔ 逐行=${c.failLines}`);
  }
  const unver = Math.max(banner && banner.unver !== null ? banner.unver : 0, c.unverLines);
  if (unver > 0) suspect.push(`UNVERIFIED=${unver}（跳过⛔ 通过）`);

  let status;
  if (c.failLines > 0) status = 'RED';
  else if (c.fatalLines > 0 || exitCode !== 0 || timedOut) status = envHit ? 'ENVRED' : 'RED';
  else if (c.passLines === 0) status = 'NOVERDICT';
  else if (suspect.length > 0) status = 'SUSPECT';
  else status = 'GREEN';

  return { status, pass: c.passLines, fail: c.failLines, fatal: c.fatalLines, unver, banner, suspect, envHit };
}

/**
 * 「少跑几格」那一维的判据（R223／#108 后半）。
 *
 * ⚠ 为什么⛔ 从源码推"应跑几格"：现读量过一次——78 颗有读数的闸里，"源码里出现的格号集合"
 *   与"上一次真跑打出来的格数"相等的只有 **18** 颗（60 颗不等：有的格号在注释里、有的循环里
 *   一格打三行、有的 `r12` 29 格只写了两处字面串）。⇒ 静态推法＝一台会假红的仪器，⛔ 装。
 *   正解＝**基线由真跑产生**：首跑默默记下，往后每跑比一颗数——少跑了就是 `DROP`（⛔ 读成绿）。
 * @param {{count:number, baseline:number|null}} p `baseline:null`＝那颗闸从没记录过
 * @returns {{verdict:'NEW'|'OK'|'DROP'|'RISEN', delta:number}} 只有 `DROP` 算问题；`RISEN` 是提示（多跑了＝基线该跟上）
 */
function judgeCellDelta({ count, baseline }) {
  if (baseline === null || baseline === undefined) return { verdict: 'NEW', delta: 0 };
  if (count < baseline) return { verdict: 'DROP', delta: count - baseline };
  if (count > baseline) return { verdict: 'RISEN', delta: count - baseline };
  return { verdict: 'OK', delta: 0 };
}


/** R248／#108 收口：跑批"应有几格"的名册判据。
 *  scheduled＝这一跑排入名册的格数；ran＝跑到出结论的格数。ran<scheduled ⇒ 欠跑——旧病是汇总只数
 *  完成的格（"共 N 格"把没跑的格静默吞了），崩溃路径让未跑的格数**无声通过**（⑤-补30 口径②点名的形状）。
 *  判据只搬进这份主人（⛔ 在 run-all 里再手写一套＝R216 同款分家病）。 */
function rosterVerdict({ scheduled, ran }) {
  const missing = Math.max(0, scheduled - ran);
  return {
    ok: missing === 0,
    missing,
    line: missing > 0
      ? '⛔ 名册欠跑 ' + missing + '/' + scheduled + ' 格（有格今天没判成＝不是通过，见 roster.json 的 done 旗）'
      : '名册 ' + ran + '/' + scheduled + ' 格全部判过',
  };
}

module.exports = { classifyRun, countLines, lastBanner, judgeCellDelta, rosterVerdict, BANNER_RE };
