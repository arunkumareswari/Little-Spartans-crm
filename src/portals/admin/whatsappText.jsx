// WhatsApp's own marks, shown as a parent sees them: *bold*, _italic_, ~strikethrough~.
import React from 'react';

const MARKS = /((?<![\w*])\*(?=\S)[^*\n]*?[^\s*]\*(?![\w*])|(?<![\w_])_(?=\S)[^_\n]*?[^\s_]_(?![\w_])|(?<![\w~])~(?=\S)[^~\n]*?[^\s~]~(?![\w~]))/g;
const TAG = { '*': 'strong', _: 'em', '~': 's' };

/** `leaf` renders each plain stretch of text (the template cards use it to mark the {{n}} values). */
export function formatWhatsApp(text, leaf = (t) => t) {
  return String(text ?? '').split(MARKS).map((part, i) => {
    if (i % 2 === 0) return <React.Fragment key={i}>{leaf(part)}</React.Fragment>;
    const Tag = TAG[part[0]];
    return <Tag key={i}>{formatWhatsApp(part.slice(1, -1), leaf)}</Tag>;
  });
}
