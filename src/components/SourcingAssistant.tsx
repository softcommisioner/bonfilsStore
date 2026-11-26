import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Plane, Send, Ship, Sparkles, X } from 'lucide-react';
import { api } from '../services/api';
import type {
  ChinaRequest,
  SourcingAssistantResponse,
  SourcingAssistantState,
  SourcingAssistantSummary,
} from '../types';

interface ChatMessage {
  id: number;
  role: 'assistant' | 'user';
  text: string;
}

interface SourcingAssistantProps {
  open: boolean;
  onClose: () => void;
  onRequestSubmitted: (request: ChinaRequest) => void;
  user?: { name?: string; email?: string; phone?: string } | null;
}

function localState(user?: SourcingAssistantProps['user']): SourcingAssistantState {
  return {
    step: 'product',
    ...(user?.name ? { customerName: user.name } : {}),
    ...(user?.email ? { customerEmail: user.email } : {}),
    ...(user?.phone ? { customerPhone: user.phone } : {}),
  };
}

function greeting(user?: SourcingAssistantProps['user']): string {
  const firstName = user?.name?.trim().split(' ')[0];
  const lead = firstName ? `Hi ${firstName}!` : 'Hi!';
  return `${lead} I'm the Bonfils sourcing assistant. I'll guide you in 3 quick steps: product, budget & shipping, then contact & delivery. I'll keep everything in English.`;
}

export const SourcingAssistant: React.FC<SourcingAssistantProps> = ({ open, onClose, onRequestSubmitted, user }) => {
  const [state, setState] = useState<SourcingAssistantState>(() => localState(user));
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: 1, role: 'assistant', text: greeting(user) }]);
  const [quickReplies, setQuickReplies] = useState<string[]>(['Bluetooth speaker', 'Office chair', 'Kids bicycle']);
  const [summary, setSummary] = useState<SourcingAssistantSummary | null>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageId = useRef(2);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading, open, summary]);

  if (!open) return null;

  const send = async (text: string, action?: 'reset' | 'submit') => {
    const trimmed = text.trim();
    if (loading || (!trimmed && !action)) return;
    setError('');
    setLoading(true);

    const outgoing: ChatMessage[] = action === 'reset' ? [] : [{
      id: messageId.current++,
      role: 'user',
      text: trimmed || 'Confirm & Submit Request',
    }];
    setMessages(previous => [...previous, ...outgoing]);

    try {
      let response: SourcingAssistantResponse = await api.chatWithSourcingAssistant({
        action,
        message: trimmed,
        state,
      });
      if (response.submit && !response.request) {
        response = await api.chatWithSourcingAssistant({
          action: 'submit',
          state: response.state,
        });
      }
      setState(response.state);
      setQuickReplies(response.quickReplies);
      setSummary(response.summary || null);
      setMessages(previous => [
        ...previous,
        ...response.messages.map(text => ({ id: messageId.current++, role: 'assistant' as const, text })),
      ]);
      setInput('');
      if (response.request) onRequestSubmitted(response.request);
    } catch (caught: any) {
      setError(caught?.message || 'The assistant could not reply. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const restart = () => {
    if (loading) return;
    setState(localState(user));
    setMessages([{ id: messageId.current++, role: 'assistant', text: greeting(user) }]);
    setQuickReplies(['Bluetooth speaker', 'Office chair', 'Kids bicycle']);
    setSummary(null);
    setError('');
    setInput('');
  };

  const rows = summary ? [
    { label: 'Product', value: summary.productName },
    { label: 'Quantity', value: `${summary.quantity} units` },
    ...(summary.specifications ? [{ label: 'Details', value: summary.specifications }] : []),
    { label: 'Budget', value: summary.budget },
    { label: 'Shipping', value: summary.shippingMethod === 'air' ? 'Air Freight' : 'Sea Freight' },
    { label: 'Name', value: summary.customerName },
    { label: 'Email', value: summary.customerEmail },
    { label: 'Phone / WhatsApp', value: summary.customerPhone },
    { label: 'Delivery', value: summary.deliveryLocation },
    ...(summary.referenceUrl ? [{ label: 'Reference', value: summary.referenceUrl }] : []),
  ] : [];

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="AI sourcing assistant">
      <button
        type="button"
        aria-label="Close assistant"
        onClick={onClose}
        className="absolute inset-0 w-full h-full bg-black/60 backdrop-blur-sm cursor-default"
      />
      <div className="absolute right-0 top-0 h-full w-full sm:max-w-md bg-[#111111] border-l-2 border-[#FF9900] shadow-2xl flex flex-col">
        <div className="flex items-start justify-between gap-4 px-5 py-5 border-b border-[#262626] bg-[#111111]">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FF9900] text-[#111111] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-white">Sourcing Assistant</div>
              <div className="text-[11px] text-[#888888] mt-0.5">China sourcing & international freight</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={restart}
              className="px-2 py-1.5 text-[10px] font-bold text-[#999999] hover:text-[#FF9900] cursor-pointer"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-8 h-8 rounded-lg border border-[#2E2E2E] text-[#999999] hover:text-white hover:border-[#FF9900] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-5 space-y-3">
          {messages.map(message => (
            <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                message.role === 'user'
                  ? 'bg-[#FF9900] text-[#111111] rounded-br-sm font-semibold'
                  : 'bg-[#1C1C1C] border border-[#2E2E2E] text-[#DDDDDD] rounded-bl-sm'
              }`}>
                {message.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-sm bg-[#1C1C1C] border border-[#2E2E2E] px-4 py-3 flex items-center gap-1.5">
                {[0, 150, 300].map(delay => (
                  <span
                    key={delay}
                    className="w-1.5 h-1.5 rounded-full bg-[#FF9900] animate-bounce"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-[11px] text-red-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {summary && state.step === 'review' && !loading && (
            <div className="rounded-2xl border border-[#FF9900]/40 bg-[#1A1408] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#FF9900]">
                <CheckCircle2 className="w-4 h-4" />
                Ready to submit
              </div>
              <p className="text-[11px] text-[#BBBBBB] leading-relaxed">
                Please review the details. Nothing is saved until you confirm.
              </p>
              <div className="rounded-xl border border-[#FF9900]/20 bg-[#111111] divide-y divide-[#2A2A2A]">
                {rows.map(row => (
                  <div key={row.label} className="flex justify-between gap-4 px-3 py-2 text-[10px]">
                    <span className="text-[#777777] shrink-0">{row.label}</span>
                    <span className="text-white text-right break-words">{row.value}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => void send('Confirm & Submit Request', 'submit')}
                  className="w-full px-4 py-3 rounded-xl bg-[#FF9900] hover:bg-[#FFB84D] text-[#111111] text-xs font-extrabold cursor-pointer"
                >
                  Confirm & Submit Request
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void send('Change quantity')}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#333333] text-[10px] font-bold text-[#BBBBBB] hover:border-[#FF9900] hover:text-[#FF9900] cursor-pointer"
                  >
                    Change quantity
                  </button>
                  <button
                    type="button"
                    onClick={() => void send('Change shipping method')}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#333333] text-[10px] font-bold text-[#BBBBBB] hover:border-[#FF9900] hover:text-[#FF9900] cursor-pointer"
                  >
                    Change shipping
                  </button>
                </div>
              </div>
            </div>
          )}

          {quickReplies.length > 0 && !loading && !(summary && state.step === 'review') && (
            <div className="flex flex-wrap gap-2 pt-1">
              {quickReplies.map(reply => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => void send(reply)}
                  className="px-3 py-1.5 rounded-full border border-[#FF9900]/40 bg-[#FF9900]/10 text-[10px] font-bold text-[#FF9900] hover:bg-[#FF9900]/20 cursor-pointer"
                >
                  {reply}
                </button>
              ))}
            </div>
          )}
        </div>

        <form
          onSubmit={event => {
            event.preventDefault();
            void send(input);
          }}
          className="border-t border-[#262626] bg-[#151515] p-4"
        >
          <div className="flex items-center gap-2 mb-3 text-[10px] text-[#666666]">
            {state.shippingMethod === 'sea'
              ? <Ship className="w-3.5 h-3.5" />
              : <Plane className="w-3.5 h-3.5" />}
            <span>English only · {state.step === 'review' ? 'reviewing details' : 'step-by-step sourcing'}</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="Type your answer..."
              className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-[#333333] bg-[#101010] text-xs text-white focus:border-[#FF9900] focus:outline-none focus:ring-2 focus:ring-[#FF9900]/20"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="w-11 h-11 rounded-xl bg-[#FF9900] text-[#111111] flex items-center justify-center hover:bg-[#FFB84D] disabled:opacity-50 cursor-pointer"
              aria-label="Send message"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
