// The two WhatsApp consents, asked apart: service messages (demo, class, fee) and offers. Never ticked by default.
import React from 'react';

const STAFF_LABELS = {
  utility: 'Parent agrees to WhatsApp updates (demo, class and fee messages)',
  marketing: 'Parent agrees to WhatsApp offers (camps, discounts and events)',
};

export default function WhatsAppConsentFields({ utility, marketing, onChange, labels = STAFF_LABELS, className = 'text-xs font-semibold text-[#172B50]' }) {
  return (
    <div className="space-y-2">
      {[['utility', utility], ['marketing', marketing]].map(([key, checked]) => (
        <label key={key} className={`flex items-start gap-2 cursor-pointer ${className}`}>
          <input
            type="checkbox"
            checked={Boolean(checked)}
            onChange={(e) => onChange({ utility: Boolean(utility), marketing: Boolean(marketing), [key]: e.target.checked })}
            className="mt-0.5 w-3.5 h-3.5 accent-[#F4510B] cursor-pointer"
          />
          <span>{labels[key]}</span>
        </label>
      ))}
    </div>
  );
}
