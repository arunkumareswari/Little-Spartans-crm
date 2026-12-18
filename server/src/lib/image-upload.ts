import { BusinessRuleError } from '../core/errors.js';

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export interface ParsedImage {
  data: Buffer;
  ext: 'jpg' | 'png';
  contentType: 'image/jpeg' | 'image/png';
}

/**
 * Reads a browser data URL ("data:image/jpeg;base64,...") into bytes. The bytes themselves must start like a JPEG or PNG,
 * whatever the label says, and stay within 2 MB.
 */
export function parseImageDataUrl(dataUrl: string): ParsedImage {
  const match = /^data:image\/(?:jpeg|jpg|png);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match?.[1]) throw new BusinessRuleError('BAD_PHOTO', 'The photo must be a JPEG or PNG image.');
  const data = Buffer.from(match[1], 'base64');
  if (data.length === 0 || data.length > MAX_PHOTO_BYTES) throw new BusinessRuleError('BAD_PHOTO', 'The photo must be under 2 MB.');
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return { data, ext: 'jpg', contentType: 'image/jpeg' };
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { data, ext: 'png', contentType: 'image/png' };
  throw new BusinessRuleError('BAD_PHOTO', 'The photo must be a JPEG or PNG image.');
}

export const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export interface ParsedProof {
  data: Buffer;
  ext: 'jpg' | 'png' | 'pdf';
  contentType: 'image/jpeg' | 'image/png' | 'application/pdf';
}

/**
 * A payment proof (a screenshot or a scanned receipt) from a browser data URL: JPEG, PNG or PDF, up to 5 MB. As with photos,
 * the bytes must start like the kind of file they claim to be.
 */
export function parseProofDataUrl(dataUrl: string): ParsedProof {
  const match = /^data:(?:image\/(?:jpeg|jpg|png)|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  const wrong = () => new BusinessRuleError('BAD_PROOF', 'The payment proof must be a JPG, PNG or PDF file.');
  if (!match?.[1]) throw wrong();
  const data = Buffer.from(match[1], 'base64');
  if (data.length === 0 || data.length > MAX_PROOF_BYTES) throw new BusinessRuleError('BAD_PROOF', 'The payment proof must be under 5 MB.');
  if (data.subarray(0, 5).toString('latin1') === '%PDF-') return { data, ext: 'pdf', contentType: 'application/pdf' };
  try {
    const image = parseImageDataUrl(`data:image/png;base64,${match[1]}`);
    return image.ext === 'jpg' ? { data, ext: 'jpg', contentType: 'image/jpeg' } : { data, ext: 'png', contentType: 'image/png' };
  } catch {
    throw wrong();
  }
}
