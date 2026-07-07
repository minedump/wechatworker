import type { SendContent } from '@wechatbot/wechatbot';

/**
 * What POST /v1/send accepts over JSON. Mirrors the SDK's SendContent, except
 * image/video/file are base64 strings instead of Buffer (JSON has no binary
 * type) — decoded to Buffer here before handing off to the SDK.
 */
export type HttpSendContent =
  | string
  | { text: string }
  | { image: string; caption?: string }
  | { video: string; caption?: string }
  | { file: string; fileName: string; caption?: string }
  | { url: string; fileName?: string; caption?: string };

export function toSendContent(input: HttpSendContent): SendContent {
  if (typeof input === 'string') return input;
  if ('text' in input) return { text: input.text };
  if ('url' in input) return { url: input.url, fileName: input.fileName, caption: input.caption };
  if ('image' in input) return { image: Buffer.from(input.image, 'base64'), caption: input.caption };
  if ('video' in input) return { video: Buffer.from(input.video, 'base64'), caption: input.caption };
  if ('file' in input) {
    return { file: Buffer.from(input.file, 'base64'), fileName: input.fileName, caption: input.caption };
  }
  throw new Error('content must be a string or one of {text}/{image}/{video}/{file}/{url}');
}
