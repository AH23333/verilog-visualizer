import { utf8Bytes } from './utf8Len';

export interface WriteReview {
  traceId: string;
  tool: string;
  rel: string;
  uri: string;
  old: string;
  new: string;
}

export const WRITE_REVIEW_SIZE_CAP = 200 * 1024;

export function writeReviewOf(raw: unknown): WriteReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<WriteReview>;
  if (typeof e.traceId !== 'string' || typeof e.tool !== 'string') return null;
  if (typeof e.rel !== 'string' || typeof e.uri !== 'string') return null;
  if (typeof e.old !== 'string' || typeof e.new !== 'string') return null;
  if (e.old === '' || e.old === e.new) return null;
  if (utf8Bytes(e.old) > WRITE_REVIEW_SIZE_CAP || utf8Bytes(e.new) > WRITE_REVIEW_SIZE_CAP) return null;
  return { traceId: e.traceId, tool: e.tool, rel: e.rel, uri: e.uri, old: e.old, new: e.new };
}
