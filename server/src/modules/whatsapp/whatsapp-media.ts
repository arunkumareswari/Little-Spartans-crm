import { BusinessRuleError } from '../../core/errors.js';

export type MediaKind = 'image' | 'video' | 'document';
export interface MediaFile {
  data: Buffer;
  contentType: 'image/jpeg' | 'image/png' | 'video/mp4' | 'application/pdf';
  ext: 'jpg' | 'png' | 'mp4' | 'pdf';
}

const MB = 1024 * 1024;
/** WhatsApp takes photos up to 5 MB and videos up to 16 MB; we hold PDFs to 16 MB too. */
export const MAX_MEDIA_BYTES = 16 * MB;
/** 16 MB is about 21.4 MB as a data URL. */
export const MEDIA_BODY_LIMIT = 23 * MB;

export const mediaKind = (contentType: string): MediaKind => (contentType.startsWith('image/') ? 'image' : contentType.startsWith('video/') ? 'video' : 'document');

/** What the bytes themselves are; the name and type the browser gives are not trusted. */
function sniff(d: Buffer): Omit<MediaFile, 'data'> | null {
  if (d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return { contentType: 'image/jpeg', ext: 'jpg' };
  if (d.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { contentType: 'image/png', ext: 'png' };
  if (d.subarray(0, 5).toString('latin1') === '%PDF-') return { contentType: 'application/pdf', ext: 'pdf' };
  // "qt  " is an iPhone .mov, which WhatsApp does not take.
  if (d.subarray(4, 8).toString('latin1') === 'ftyp' && d.subarray(8, 12).toString('latin1') !== 'qt  ') return { contentType: 'video/mp4', ext: 'mp4' };
  return null;
}

/** Reads a browser data URL into a file WhatsApp takes, or refuses it with the reason. */
export function parseMedia(dataUrl: string): MediaFile {
  const comma = dataUrl.indexOf(',');
  const data = dataUrl.startsWith('data:') && dataUrl.slice(0, comma).endsWith(';base64') ? Buffer.from(dataUrl.slice(comma + 1), 'base64') : Buffer.alloc(0);
  const type = sniff(data);
  if (!type) throw new BusinessRuleError('MEDIA_TYPE', 'Choose a JPG or PNG photo, an MP4 video or a PDF.');
  if (type.contentType.startsWith('image/') && data.length > 5 * MB) throw new BusinessRuleError('MEDIA_TOO_LARGE', 'The photo is larger than 5 MB. Choose a smaller one.');
  if (data.length > MAX_MEDIA_BYTES) throw new BusinessRuleError('MEDIA_TOO_LARGE', 'The file is larger than 16 MB. Choose a smaller one.');
  return { data, ...type };
}

/** A file name safe to show and send: no path, no control characters, always with the real extension. */
export function mediaName(name: string, ext: string): string {
  const base = (name.split(/[/\\]/).pop() ?? '').replace(/[\p{Cc}\p{Cf}"]/gu, '').replace(/\.[^.]*$/, '').trim().slice(0, 100);
  return `${base || 'file'}.${ext}`;
}
