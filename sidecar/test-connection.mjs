#!/usr/bin/env node
/**
 * 连接测试一次性脚本（2026-11-23 DDL 批・供应商/自定义模型配置）：
 * stdin 收一行 JSON {baseUrl, apiKey, model} → GET {base}/models（OpenAI 兼容）→ stdout 一行 JSON 结果。
 *
 * 安全纪律（与 sidecar 本体同规）：
 *  · key ⛔ 走命令行 argv（进程表可见）——只从 stdin 收；
 *  · 回显一律过 redact（provider 报错原句常带 URL，个别带 key 前缀）；
 *  · 8s 硬超时（AbortSignal）——测试钮不许挂死 UI 等待。
 * 结果形状（前端照实念）：{ok, status, modelFound, message}
 *  · GET /models 200＝端点＋key 通；model 名在 data[] 里＝modelFound true（不在也⛔ 判死——
 *    很多兼容端点不全列模型，只说「名册里没见到，可仍尝试」）。
 *  · 401/403＝key 被拒；网络/超时/HTML＝URL 不对（message 带原句 redacted）。
 */
import { pathToFileURL } from 'node:url';

export function redact(text, secrets) {
  let out = String(text ?? '');
  for (const s of [...new Set(secrets.map((x) => String(x ?? '').trim()).filter(Boolean))].sort((a, b) => b.length - a.length)) {
    out = out.split(s).join('[redacted]');
  }
  return out;
}

export function trimBase(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

export async function probeConnection({ baseUrl, apiKey, model, fetchImpl = fetch, timeoutMs = 8000 }) {
  const base = trimBase(baseUrl);
  if (!base || !/^https?:\/\//i.test(base)) return { ok: false, status: 0, modelFound: false, message: `接口地址不成形：${redact(base, [apiKey])}（要 https:// 开头）` };
  const secrets = [apiKey, base];
  try {
    const res = await fetchImpl(`${base}/models`, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = res.ok ? await res.json().catch(() => null) : null;
    const names = Array.isArray(body?.data) ? body.data.map((m) => String(m?.id ?? '')).filter(Boolean)
      : Array.isArray(body?.models) ? body.models.map((m) => String(m?.id ?? m?.name ?? '')).filter(Boolean) : [];
    if (res.status === 401 || res.status === 403) {
      return { ok: false, status: res.status, modelFound: false, message: `密钥被拒（HTTP ${res.status}）——检查 API Key 是否属于这个端点。` };
    }
    if (!res.ok) {
      const text = res.ok ? '' : redact(String(await res.text().catch(() => '')).slice(0, 200), secrets);
      return { ok: false, status: res.status, modelFound: false, message: `端点答了 HTTP ${res.status}${text ? '：' + text : ''}` };
    }
    const modelFound = !model ? true : names.some((n) => n === model || n.endsWith(`:${model}`) || model.includes(n));
    return { ok: true, status: res.status, modelFound, message: modelFound ? `连接可用${names.length ? `（名册 ${names.length} 个模型）` : ''}` : `连接可用，但模型名册里没见到「${redact(model, secrets)}」——很多兼容端点不全列模型，仍可尝试。` };
  } catch (e) {
    const msg = String(e?.name === 'TimeoutError' ? '测试超时（8 秒没答——地址通吗？）' : (e?.cause?.message || e?.message || e));
    return { ok: false, status: 0, modelFound: false, message: `连不上：${redact(msg, secrets)}` };
  }
}

// 一次性进程：stdin 一行 JSON → stdout 一行 JSON（vitest import 纯函数层时 ⛔ 带起探测）。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { buf += d; });
  process.stdin.on('end', async () => {
    let args = {};
    try { args = JSON.parse(buf || '{}'); } catch { /* 坏输入＝下面照实报错 */ }
    const r = await probeConnection({ baseUrl: args.baseUrl, apiKey: args.apiKey, model: args.model });
    process.stdout.write(JSON.stringify(r) + '\n');
    process.exit(0);
  });
}
