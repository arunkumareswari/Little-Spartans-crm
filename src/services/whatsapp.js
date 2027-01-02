// WhatsApp (Module 7). Contract: server whatsapp.routes.ts
import { request } from './http';

export const getConnection = () => request('GET', '/whatsapp/connection');
/** Body: { phoneNumberId, wabaId, accessToken?, appSecret? } — the token and secret only when new or changed. */
export const saveConnection = (body) => request('PUT', '/whatsapp/connection', body);
export const checkConnection = () => request('POST', '/whatsapp/connection/check');
export const disconnect = (reason) => request('POST', '/whatsapp/connection/disconnect', { confirm: true, reason });
/** Body: { to, templateName?, language?, params? } */
export const sendTestMessage = (body) => request('POST', '/whatsapp/test-message', body);
export const listMessages = (query = {}) => {
  const qs = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '')).toString();
  return request('GET', `/whatsapp/messages${qs ? `?${qs}` : ''}`);
};

/** Inbox: everyone who wrote to us, latest first. */
export const listChats = async () => (await request('GET', '/whatsapp/chats')).items;
/** → { chat, messages (oldest first) } */
export const getChat = (id) => request('GET', `/whatsapp/chats/${id}`);
/** What we know for a template sent from this chat → [{ name, enquiry, values: { demo_date: 'Tue 29 Dec', … } }], one per kid or enquiry */
export const getChatValues = async (id) => (await request('GET', `/whatsapp/chats/${id}/values`)).items;
/** Our own name for a number not in Kids or Enquiries; '' goes back to their WhatsApp name. */
export const renameChat = (id, name) => request('PUT', `/whatsapp/chats/${id}/name`, { name });
export const sendReply = (id, body) => request('POST', `/whatsapp/chats/${id}/reply`, { body });
/** Body: { name, data (data URL), caption } — a JPG/PNG photo, MP4 video or PDF */
export const markChatRead = (id) => request('POST', `/whatsapp/chats/${id}/read`);
export const sendReplyFile = (id, body) => request('POST', `/whatsapp/chats/${id}/media`, body);
/** Body: { templateName, language, params } */
export const sendReplyTemplate = (id, body) => request('POST', `/whatsapp/chats/${id}/template`, body);
export const templateFileUrl = (t) => `/api/v1/whatsapp/templates/file?name=${encodeURIComponent(t.name)}&language=${encodeURIComponent(t.language)}`;
export const messageFileUrl = (messageId) => `/api/v1/whatsapp/messages/${messageId}/media`;

/** Our copy of the account's templates. */
export const listTemplates = async () => (await request('GET', '/whatsapp/templates')).items;
export const syncTemplates = async () => (await request('POST', '/whatsapp/templates/sync')).items;

/** Body: { name, language, params: [{ source, text? }] } → the templates */
export const saveTemplateMapping = async (body) => (await request('PUT', '/whatsapp/templates/mapping', body)).items;

export const listCampaigns = async () => (await request('GET', '/whatsapp/campaigns')).items;
/** Body: { audience: { centerId?, programId?, batchId?, kidStatus, fee? }, params? } → { recipients, skippedNoConsent, sample } */
export const previewCampaign = (body) => request('POST', '/whatsapp/campaigns/preview', body);
/** Body: { name, audience, templateName, language, params: [{ source, text? }], scheduledAt? (ISO; left out = now) } */
export const createCampaign = (body) => request('POST', '/whatsapp/campaigns', body);
export const cancelCampaign = (id, reason) => request('POST', `/whatsapp/campaigns/${id}/cancel`, { confirm: true, reason });
/** → { campaign, items: [{ parentName, phoneE164, status, sentAt, deliveredAt, readAt, repliedAt, failedAt, errorText }] } */
export const getCampaignRecipients = (id) => request('GET', `/whatsapp/campaigns/${id}/recipients`);
export const resumeCampaign = (id, reason) => request('POST', `/whatsapp/campaigns/${id}/resume`, { confirm: true, reason });
/** Body: { target: 'FAILED' | 'NOT_READ' | 'NOT_REPLIED', name?, scheduledAt? } → the new campaign */
export const retargetCampaign = (id, body) => request('POST', `/whatsapp/campaigns/${id}/retarget`, body);
export const setParentCampaignsPaused = (parentId, paused, reason) => request('PUT', `/whatsapp/parents/${parentId}/campaigns-paused`, { paused, reason });

export const listAutomations = async () => (await request('GET', '/whatsapp/automations')).items;
/** Body: { enabled, templateName?, language?, params: [{ source, text? }], offsetDays? } */
export const updateAutomation = (key, body) => request('PUT', `/whatsapp/automations/${key}`, body);
