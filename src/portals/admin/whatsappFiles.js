// What a template's file header takes, and WhatsApp's size limits.
export const FILE_KINDS = {
  image: { label: 'Photo (JPG or PNG, up to 5 MB)', accept: 'image/jpeg,image/png', mb: 5 },
  video: { label: 'Video (MP4, up to 16 MB)', accept: 'video/mp4', mb: 16 },
  document: { label: 'PDF (up to 16 MB)', accept: 'application/pdf', mb: 16 },
};

/** The picked file as { kind, name, data }, or a rejection saying why it cannot be sent. */
export function readTemplateFile(kind, picked) {
  const rule = FILE_KINDS[kind];
  if (!rule.accept.split(',').includes(picked.type)) return Promise.reject(new Error(`Choose a file of this kind: ${rule.label}.`));
  if (picked.size > rule.mb * 1024 * 1024) return Promise.reject(new Error(`The file is larger than ${rule.mb} MB.`));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ kind, name: picked.name, data: reader.result });
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(picked);
  });
}
