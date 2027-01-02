// A WhatsApp phone mock-up showing a template message as a parent would see it.
import React from 'react';
import { formatWhatsApp } from './whatsappText';
import { ArrowLeft, BadgeCheck, Camera, FileText, Lock, Mic, MoreVertical, Paperclip, Phone, Smile, Video } from 'lucide-react';

const fill = (body, values) => body.replace(/\{\{(\d+)\}\}/g, (_, n) => values[Number(n) - 1] || `{{${n}}}`);

export default function WhatsAppPhonePreview({ body, values = [], businessName = 'Little Spartans', heightCls = 'h-[520px]', file }) {
  const text = body ? fill(body, values) : 'Pick a message template to see it here…';
  return (
    <div className="flex flex-col items-center">
      <p className="mb-3 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#128C7E]">
        <span className="w-1.5 h-1.5 rounded-full bg-[#25D366]" /> Live WhatsApp preview
      </p>
      <div className="w-[290px] rounded-[40px] bg-[#0b0d12] p-2 shadow-2xl ring-2 ring-[#1e293b]">
        <div className={`relative overflow-hidden rounded-[32px] bg-[#ECE5DD] ${heightCls} flex flex-col`}>
          <div className="absolute left-1/2 top-1.5 -translate-x-1/2 h-4 w-24 rounded-full bg-black z-10" />
          <div className="rounded-t-[32px] bg-[#075E54] text-white pt-7 pb-2.5 px-3">
            <div className="flex items-center justify-between text-[9px] font-bold px-2 -mt-5 mb-2.5">
              <span>9:41</span>
              <span>5G 100%</span>
            </div>
            <div className="flex items-center gap-2">
              <ArrowLeft className="w-4 h-4" />
              <div className="w-8 h-8 rounded-full bg-white text-[#075E54] text-xs font-black flex items-center justify-center">LS</div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold flex items-center gap-1 truncate">{businessName} <BadgeCheck className="w-3.5 h-3.5 text-[#25D366] fill-white" /></p>
                <p className="text-[9px] opacity-80">Official business account</p>
              </div>
              <Video className="w-4 h-4" />
              <Phone className="w-3.5 h-3.5" />
              <MoreVertical className="w-4 h-4" />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
            <p className="mx-auto w-fit rounded-md bg-white/80 px-2 py-0.5 text-[9px] font-bold text-[#54656F]">TODAY</p>
            <p className="mx-auto max-w-[92%] rounded-md bg-[#FFF3C4] px-2 py-1 text-center text-[8.5px] text-[#54656F] flex items-start gap-1">
              <Lock className="w-2.5 h-2.5 shrink-0 mt-0.5" /> Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
            </p>
            <div className="max-w-[88%] rounded-xl rounded-tl-sm bg-white px-2.5 py-2 shadow-sm">
              {file?.kind === 'image' && <img src={file.data} alt={file.name} className="mb-1.5 w-full max-h-40 rounded-lg object-cover" />}
              {file?.kind === 'video' && <video src={file.data} controls className="mb-1.5 w-full max-h-40 rounded-lg bg-black" />}
              {file?.kind === 'document' && (
                <p className="mb-1.5 flex items-center gap-2 rounded-lg bg-[#F0F2F5] px-2 py-2.5 text-[10.5px] font-semibold text-[#111B21]">
                  <FileText className="w-4 h-4 shrink-0 text-rose-600" /> <span className="truncate">{file.name}</span>
                </p>
              )}
              <p className="text-[11.5px] leading-snug text-[#111B21] whitespace-pre-wrap break-words">{formatWhatsApp(text)}</p>
              <p className="mt-1 text-right text-[9px] text-[#667781]">9:00 AM</p>
            </div>
          </div>
          <div className="relative flex items-center gap-1.5 rounded-b-[32px] bg-[#F0F2F5] px-3.5 pt-2 pb-5">
            <span aria-hidden="true" className="absolute bottom-1.5 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-black/70" />
            <div className="flex flex-1 items-center gap-1.5 rounded-full bg-white px-2.5 py-1.5 text-[#8696A0]">
              <Smile className="w-4 h-4" />
              <span className="flex-1 text-[10px]">Message</span>
              <Paperclip className="w-3.5 h-3.5" />
              <Camera className="w-3.5 h-3.5" />
            </div>
            <span className="w-8 h-8 rounded-full bg-[#25D366] text-white flex items-center justify-center"><Mic className="w-4 h-4" /></span>
          </div>
        </div>
      </div>
    </div>
  );
}
