import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { PROVIDER_PRESETS } from '../lib/clockMath';
import type { AiProviderId, EnabledToolPlugins, PluginConfig } from '../types/planner';

interface PluginsPageProps {
  config: PluginConfig;
  apiKeys: Partial<Record<AiProviderId, string>>;
  builtinAvailable: boolean;
  onChangeConfig: (next: PluginConfig) => void;
  onChangeApiKey: (provider: AiProviderId, value: string) => void;
  onClearKeys: () => void;
  onExportWorkspace: () => void;
  onImportWorkspaceFile: (file: File) => void;
  onResetSampleDay: () => void;
}

const PROVIDER_ORDER: AiProviderId[] = [
  'builtin-gemini',
  'gemini',
  'openai',
  'anthropic',
  'custom',
];

const TOOL_ITEMS: { key: keyof EnabledToolPlugins; label: string; description: string }[] = [
  { key: 'schedule', label: 'Schedule Clock Tasks', description: 'Create new time blocks directly on the radial dial.' },
  { key: 'flowchart', label: 'Flowchart Builder', description: 'Create nodes, decision branches, and connected arrows automatically.' },
  { key: 'reschedule', label: 'Reschedule & Edit', description: 'Move start times, resize durations, rename or reprioritize tasks.' },
  { key: 'completeDelete', label: 'Complete & Remove', description: 'Mark tasks done or remove obsolete blocks and nodes.' },
  { key: 'freeSlotFinder', label: 'Free-Slot Finder', description: 'Detect open gaps and recommend conflict-free windows.' },
];

export function PluginsPage({
  config,
  apiKeys,
  builtinAvailable,
  onChangeConfig,
  onChangeApiKey,
  onClearKeys,
  onExportWorkspace,
  onImportWorkspaceFile,
  onResetSampleDay,
}: PluginsPageProps) {
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const preset = PROVIDER_PRESETS[config.provider];
  const currentKey = apiKeys[config.provider] ?? '';

  const handleSelectProvider = (provider: AiProviderId) => {
    const nextPreset = PROVIDER_PRESETS[provider];
    onChangeConfig({
      ...config,
      provider,
      model: nextPreset.defaultModel,
    });
    setTestStatus(null);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestStatus(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (preset.requiresApiKey && currentKey.trim()) {
        headers['x-provider-api-key'] = currentKey.trim();
      }
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider: config.provider,
          model: config.model.trim() || preset.defaultModel,
          baseUrl: config.baseUrl.trim(),
          dateKey: new Date().toISOString().slice(0, 10),
          nowMinutes: 540,
          testConnectionOnly: true,
          messages: [],
          tools: {
            schedule: false,
            flowchart: false,
            reschedule: false,
            completeDelete: false,
            freeSlotFinder: false,
          },
          tasks: [],
          flowNodes: [],
          flowEdges: [],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
      if (!res.ok) {
        setTestStatus({ ok: false, message: data.error || `Request failed (${res.status}).` });
      } else {
        setTestStatus({ ok: true, message: data.reply || 'Connection succeeded.' });
      }
    } catch {
      setTestStatus({ ok: false, message: 'Could not reach the local server.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-stone-900 dark:text-[#F4EFE6]">
          Plugins &amp; Settings
        </h1>
        <p className="text-sm text-stone-600 dark:text-[#A69D8F] mt-0.5">
          Plug in any AI provider API key, control which planning tools the Agent can run, or back up your local Windows &amp; Linux workspace.
        </p>
      </div>

      {/* Provider Selection */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-5 space-y-5">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
            AI Provider Plugin
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B949E]">
            Custom API keys are kept in memory only unless you opt in below, and are never stored on the server or in Firestore.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PROVIDER_ORDER.map((id) => {
            const p = PROVIDER_PRESETS[id];
            const active = config.provider === id;
            const unavailableBuiltin = id === 'builtin-gemini' && !builtinAvailable;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectProvider(id)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-[#38332C] bg-slate-50/50 dark:bg-[#171614]/60 hover:border-slate-300 dark:hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                    {p.shortName}
                  </span>
                  {active ? <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : null}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#8B949E] leading-snug">
                  {unavailableBuiltin ? 'Requires GEMINI_API_KEY in .env' : p.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Model + Custom Endpoint + Key Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-[#21262D]">
          <div className="space-y-1.5">
            <label htmlFor="plugin-model" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
              Model ID
            </label>
            <input
              id="plugin-model"
              type="text"
              value={config.model}
              onChange={(e) => onChangeConfig({ ...config, model: e.target.value })}
              placeholder={preset.defaultModel}
              className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
            />
            {preset.suggestedModels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {preset.suggestedModels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, model: m })}
                    className="px-2 py-0.5 text-[10px] font-mono rounded border border-slate-200 dark:border-[#38332C] text-slate-600 dark:text-[#8B949E] hover:border-emerald-500"
                  >
                    {m}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {preset.requiresBaseUrl ? (
            <div className="space-y-1.5">
              <label htmlFor="plugin-baseurl" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9]">
                HTTPS Base URL
              </label>
              <input
                id="plugin-baseurl"
                type="url"
                value={config.baseUrl}
                onChange={(e) => onChangeConfig({ ...config, baseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
              />
              <p className="text-[11px] text-slate-500 dark:text-[#8B949E]">
                Public HTTPS endpoints only (localhost and private IPs are blocked on the server).
              </p>
            </div>
          ) : null}

          {preset.requiresApiKey ? (
            <div className="space-y-1.5 md:col-span-2">
              <label htmlFor="plugin-key" className="text-xs font-medium text-slate-700 dark:text-[#C9D1D9] inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {preset.name} API Key
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    id="plugin-key"
                    type={showKey ? 'text' : 'password'}
                    value={currentKey}
                    onChange={(e) => onChangeApiKey(config.provider, e.target.value)}
                    placeholder={preset.keyPlaceholder}
                    autoComplete="off"
                    className="w-full h-9 pl-3 pr-9 rounded-lg border border-slate-200 dark:border-[#38332C] bg-slate-50 dark:bg-[#171614] text-xs font-mono text-slate-900 dark:text-[#F4EFE6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-[#F4EFE6]"
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={onClearKeys}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] text-xs text-slate-600 dark:text-[#8B949E] hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Keys
                </button>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#8B949E] pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.persistKeyLocally}
                  onChange={(e) => onChangeConfig({ ...config, persistKeyLocally: e.target.checked })}
                  className="accent-emerald-600 rounded"
                />
                Remember API key in this browser only (localStorage)
              </label>
            </div>
          ) : (
            <div className="md:col-span-2 flex items-center gap-2 text-xs text-slate-600 dark:text-[#8B949E] bg-slate-50 dark:bg-[#171614] border border-slate-200 dark:border-[#38332C] rounded-xl px-3 py-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Uses the server-side <code className="font-mono">GEMINI_API_KEY</code> environment variable — no browser key required.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || (preset.requiresApiKey && !currentKey.trim())}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-40 transition-colors"
          >
            {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            Test Connection
          </button>
          {testStatus ? (
            <span
              className={`text-xs ${
                testStatus.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {testStatus.message}
            </span>
          ) : null}
        </div>
      </section>

      {/* Modular Tool Permissions */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
            Enabled Agent Tools
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B949E]">
            Toggle which actions the AI agent is allowed to execute on your Clock and Flowchart.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#21262D]">
          {TOOL_ITEMS.map((item) => {
            const enabled = config.tools[item.key];
            return (
              <label
                key={item.key}
                className="flex items-center justify-between gap-4 py-3 cursor-pointer"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-[#F4EFE6]">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#8B949E]">
                    {item.description}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      tools: { ...config.tools, [item.key]: e.target.checked },
                    })
                  }
                  className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* Backup & Linux Self-Hosting */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6]">
            Local Workspace Backup
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B949E]">
            Export or restore all tasks and flowchart layouts as a single JSON file.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onExportWorkspace}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] text-xs font-medium text-slate-700 dark:text-[#C9D1D9] hover:border-emerald-500"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] text-xs font-medium text-slate-700 dark:text-[#C9D1D9] hover:border-sky-500"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportWorkspaceFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={onResetSampleDay}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-[#38332C] text-xs text-slate-500 hover:text-amber-600"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Sample Day
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-[#38332C] bg-white dark:bg-[#201E1B] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F4EFE6] inline-flex items-center gap-1.5">
            <Terminal className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Desktop App (Windows &amp; Linux)
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#8B949E]">
            Install directly from your browser toolbar, or package native <span className="font-mono">.exe</span>, <span className="font-mono">.AppImage</span>, and <span className="font-mono">.deb</span> installers:
          </p>
          <pre className="p-3 rounded-xl bg-stone-950 text-emerald-300 text-[11px] font-mono overflow-x-auto leading-relaxed">
{`npm install && npm install -D electron electron-builder
npm run desktop:dev           # Run native desktop window
npm run desktop:build:win     # Windows .exe / portable
npm run desktop:build:linux   # Linux .AppImage / .deb`}
          </pre>
        </section>
      </div>
    </div>
  );
}
