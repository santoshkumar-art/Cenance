import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  Loader2,
  Plug,
  Send,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { formatReadableDate } from '../lib/dateUtils';
import type { AssistantMessage, PluginConfig } from '../types/planner';

interface AgentPageProps {
  dateKey: string;
  messages: AssistantMessage[];
  sending: boolean;
  pluginConfig: PluginConfig;
  providerName: string;
  hasKeyConfigured: boolean;
  builtinAvailable: boolean;
  onSendMessage: (prompt: string) => Promise<void>;
  onUndoMessage: (message: AssistantMessage) => void;
  onClearChat: () => void;
  onOpenPage: (page: 'clock' | 'flowchart' | 'plugins') => void;
}

const STARTER_PROMPTS = [
  'Map a full product launch day with morning prep, standup, QA decision branch (yes → deploy, no → fix bugs), and retro',
  'Schedule 3 non-overlapping deep work sprints with 30m breaks around 14:00 and connect them in order',
  'Check my day clock for overlaps or tight transitions and fix them cleanly',
  'Find the best 90-minute open window today for architecture design',
];

export function AgentPage({
  dateKey,
  messages,
  sending,
  pluginConfig,
  providerName,
  hasKeyConfigured,
  builtinAvailable,
  onSendMessage,
  onUndoMessage,
  onClearChat,
  onOpenPage,
}: AgentPageProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const activeToolCount = Object.values(pluginConfig.tools).filter(Boolean).length;
  const ready =
    pluginConfig.provider === 'builtin-gemini'
      ? builtinAvailable
      : hasKeyConfigured && (pluginConfig.provider !== 'custom' || Boolean(pluginConfig.baseUrl.trim()));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 flex flex-col min-h-[calc(100vh-110px)] gap-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
            Task &amp; Flow Agent
          </h1>
          <p className="text-sm text-stone-600 dark:text-[#A69D8F] mt-0.5">
            Describe your tasks naturally — the Agent schedules them on the Clock and maps connected Flowchart steps for {formatReadableDate(dateKey)}.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenPage('plugins')}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-xs font-medium text-slate-700 dark:text-[#C9D1D9] hover:border-emerald-500 transition-colors"
          >
            <Plug className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {providerName} · {activeToolCount} tools
          </button>
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {!ready ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {pluginConfig.provider === 'builtin-gemini'
              ? 'Built-in Gemini is not configured on this server (missing GEMINI_API_KEY). Add one in .env or connect your own provider key.'
              : `Enter an API key for ${providerName} in Plugins before chatting.`}
          </span>
          <button
            type="button"
            onClick={() => onOpenPage('plugins')}
            className="font-semibold underline underline-offset-2 shrink-0"
          >
            Open Plugins →
          </button>
        </div>
      ) : null}

      {/* Conversation Stream */}
      <div className="flex-1 rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-4 sm:p-5 flex flex-col gap-4 overflow-y-auto min-h-[380px]">
        {messages.length === 0 ? (
          <div className="my-auto max-w-2xl mx-auto text-center space-y-5 py-8">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Tell me what you need to get done today
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-[#8B949E]">
                I will place non-overlapping time blocks on your radial Clock and wire them into an editable Flowchart in one step.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => onSendMessage(prompt)}
                  className="p-3 rounded-xl border border-slate-200 dark:border-[#38332C] bg-slate-50/70 dark:bg-[#171614]/70 hover:border-emerald-500 text-xs text-slate-700 dark:text-[#C9D1D9] transition-colors text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col gap-2 max-w-3xl ${msg.role === 'user' ? 'ml-auto items-end' : 'mr-auto items-start'}`}
            >
              <div
                className={`px-4 py-2.5 rounded-2xl text-sm whitespace-pre-wrap leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : msg.error
                      ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-200'
                      : 'bg-slate-50 dark:bg-[#171614] border border-slate-200 dark:border-[#38332C] text-slate-800 dark:text-[#F4EFE6]'
                }`}
              >
                {msg.content}
              </div>

              {msg.actions && msg.actions.length > 0 ? (
                <div className="w-full rounded-xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#171614]/80 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#8B949E]">
                      Applied Updates ({msg.actions.filter((a) => a.status === 'applied').length})
                    </span>
                    <div className="flex items-center gap-2">
                      {msg.undoSnapshot ? (
                        <button
                          type="button"
                          onClick={() => onUndoMessage(msg)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-[#C9D1D9] hover:text-emerald-600"
                        >
                          <Undo2 className="w-3 h-3" />
                          Undo
                        </button>
                      ) : null}
                      {msg.createdTaskChanges ? (
                        <button
                          type="button"
                          onClick={() => onOpenPage('clock')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline"
                        >
                          <Clock className="w-3 h-3" />
                          Clock
                        </button>
                      ) : null}
                      {msg.createdFlowChanges ? (
                        <button
                          type="button"
                          onClick={() => onOpenPage('flowchart')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          <GitBranch className="w-3 h-3" />
                          Flowchart
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {msg.actions.map((act) => (
                      <div key={act.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-[#F4EFE6] min-w-0">
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${
                              act.status === 'applied' ? 'text-emerald-500' : 'text-amber-500'
                            }`}
                          />
                          <span className="truncate">{act.label}</span>
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-[#8B949E] shrink-0">
                          {act.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ))
        )}

        {sending ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#8B949E]">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
            Scheduling tasks and mapping flowchart nodes…
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2.5 p-2.5 rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B]"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending}
          placeholder="Describe tasks, branches, or schedule edits…"
          className="flex-1 min-w-0 h-10 px-3 bg-transparent text-sm text-slate-900 dark:text-[#F4EFE6] placeholder:text-slate-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-40 transition-colors shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </div>
  );
}
