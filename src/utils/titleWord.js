/** "ANNA" -> "Anna"; a two-letter part of a place name such as "KK" stays in capitals. */
export const titleWord = (w) => (w.length <= 2 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
