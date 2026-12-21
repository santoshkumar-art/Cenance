import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProviderId = 'builtin-gemini' | 'gemini' | 'openai' | 'anthropic' | 'custom';

interface ToolFlags {
  schedule: boolean;
  flowchart: boolean;
  reschedule: boolean;
  completeDelete: boolean;
  freeSlotFinder: boolean;
}

interface ChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

interface TaskContext {
  id: string;
  title: string;
  dateKey: string;
  startMinutes: number;
  durationMinutes: number;
  priority: string;
  category: string;
  completed: boolean;
}

interface FlowNodeContext {
  id: string;
  type: string;
  label: string;
  taskId?: string;
}

interface FlowEdgeContext {
  id: string;
  source: string;
  target: string;
  label: string;
}

interface AssistantRequestBody {
  provider: ProviderId;
  model: string;
  baseUrl?: string;
  dateKey: string;
  nowMinutes?: number;
  clockMode?: '24h' | '12h';
  tools: ToolFlags;
  messages: ChatMessageInput[];
  tasks: TaskContext[];
  flowNodes: FlowNodeContext[];
  flowEdges: FlowEdgeContext[];
  testConnectionOnly?: boolean;
}

const VALID_PROVIDERS = new Set<ProviderId>([
  'builtin-gemini',
  'gemini',
  'openai',
  'anthropic',
  'custom',
]);

const DEFAULT_MODELS: Record<ProviderId, string> = {
  'builtin-gemini': 'gemini-helium',
  gemini: 'gemini-helium',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  custom: 'gpt-4o-mini',
};

const GEMINI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'create_task',
              'update_task',
              'complete_task',
              'delete_task',
              'create_flow_node',
              'connect_nodes',
              'delete_flow_node',
              'delete_flow_edge',
              'auto_layout',
              'suggest_slots',
            ],
          },
          tempKey: { type: 'string' },
          taskId: { type: 'string' },
          nodeId: { type: 'string' },
          edgeId: { type: 'string' },
          title: { type: 'string' },
          label: { type: 'string' },
          subtitle: { type: 'string' },
          nodeType: {
            type: 'string',
            enum: ['start', 'task', 'decision', 'milestone', 'break'],
          },
          flowNodeType: {
            type: 'string',
            enum: ['start', 'task', 'decision', 'milestone', 'break'],
          },
          source: { type: 'string' },
          target: { type: 'string' },
          style: {
            type: 'string',
            enum: ['solid', 'dashed'],
          },
          dateKey: { type: 'string' },
          startMinutes: { type: 'number' },
          durationMinutes: { type: 'number' },
          color: {
            type: 'string',
            enum: ['emerald', 'teal', 'sky', 'indigo', 'amber', 'rose'],
          },
          priority: {
            type: 'string',
            enum: ['low', 'medium', 'high'],
          },
          category: { type: 'string' },
          notes: { type: 'string' },
          completed: { type: 'boolean' },
          addToFlow: { type: 'boolean' },
          slots: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startMinutes: { type: 'number' },
                endMinutes: { type: 'number' },
              },
              required: ['startMinutes', 'endMinutes'],
            },
          },
        },
        required: ['type'],
      },
    },
  },
  required: ['reply', 'actions'],
};

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const octets = host.split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => Number.isNaN(o))) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  } else if (ipVersion === 6) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.') ||
      host.startsWith('::ffff:169.254.') ||
      host.startsWith('::ffff:172.')
    ) {
      return true;
    }
  }

  return false;
}

function resolveOpenAiEndpoint(provider: ProviderId, baseUrl?: string): { url?: string; error?: string } {
  if (provider === 'openai') {
    return { url: 'https://api.openai.com/v1/chat/completions' };
  }
  const raw = (baseUrl ?? '').trim();
  if (!raw) {
    return { error: 'Enter an HTTPS base URL for your custom OpenAI-compatible provider.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { error: 'Custom base URL is not a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { error: 'Custom provider base URL must use HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { error: 'Custom provider base URL must not contain embedded credentials.' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { error: 'Custom provider base URL cannot target private or local network addresses.' };
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const endpointPath = cleanPath.endsWith('/chat/completions')
    ? cleanPath
    : `${cleanPath}/chat/completions`;
  parsed.pathname = endpointPath;
  parsed.search = '';
  parsed.hash = '';
  return { url: parsed.toString() };
}

function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function buildSystemInstruction(body: AssistantRequestBody): string {
  const allowedActions: string[] = [];
  if (body.tools.schedule) allowedActions.push('create_task');
  if (body.tools.reschedule) allowedActions.push('update_task');
  if (body.tools.completeDelete) allowedActions.push('complete_task', 'delete_task');
  if (body.tools.flowchart) {
    allowedActions.push('create_flow_node', 'connect_nodes', 'delete_flow_node', 'delete_flow_edge', 'auto_layout');
  }
  if (body.tools.freeSlotFinder) allowedActions.push('suggest_slots');

  const taskSummary =
    body.tasks.length === 0
      ? 'No tasks scheduled on the clock for this date yet.'
      : body.tasks
          .map(
            (t) =>
              `- id="${t.id}" | "${t.title}" | ${formatClock(t.startMinutes)}–${formatClock(t.startMinutes + t.durationMinutes)} (startMinutes=${t.startMinutes}, durationMinutes=${t.durationMinutes}) | priority=${t.priority} | category=${t.category} | completed=${t.completed}`,
          )
          .join('\n');

  const flowNodeSummary =
    body.flowNodes.length === 0
      ? 'No flowchart nodes yet.'
      : body.flowNodes
          .map(
            (n) =>
              `- nodeId="${n.id}" | type=${n.type} | label="${n.label}"${n.taskId ? ` | taskId="${n.taskId}"` : ''}`,
          )
          .join('\n');

  const flowEdgeSummary =
    body.flowEdges.length === 0
      ? 'No flowchart edges yet.'
      : body.flowEdges
          .map((e) => `- edgeId="${e.id}" | ${e.source} -> ${e.target}${e.label ? ` ("${e.label}")` : ''}`)
          .join('\n');

  const nowInfo =
    typeof body.nowMinutes === 'number' && Number.isFinite(body.nowMinutes)
      ? `${formatClock(body.nowMinutes)} (nowMinutes=${Math.round(body.nowMinutes)})`
      : 'unknown';

  return [
    'You are the Task & Flowchart Architect inside Cadence, an interactive radial clock task planner with a Lucidflow-style connected flowchart canvas.',
    `Active date: ${body.dateKey}. Current local time: ${nowInfo}. Display format: ${body.clockMode === '12h' ? '12-hour AM/PM' : '24-hour'}.`,
    `Enabled action types: ${allowedActions.length > 0 ? allowedActions.join(', ') : 'none (answer conversationally only)'}.`,
    'Never emit any action type outside the enabled list.',
    '',
    'Current tasks on the Clock:',
    taskSummary,
    '',
    'Current Flowchart nodes:',
    flowNodeSummary,
    '',
    'Current Flowchart edges:',
    flowEdgeSummary,
    '',
    'Respond strictly with a single valid JSON object (no markdown outside JSON):',
    '{"reply":"concise summary of what you planned and mapped","actions":[...]}',
    '',
    'Action schemas:',
    '- create_task: {"type":"create_task","tempKey":"step1","title":"short title","dateKey":"YYYY-MM-DD","startMinutes":0-1439,"durationMinutes":15-720,"color":"emerald|teal|sky|indigo|amber|rose","priority":"low|medium|high","category":"Deep Work|Meetings|Planning|Review|Learning|Break|Personal","notes":"optional","addToFlow":true,"flowNodeType":"task|break|milestone"}',
    '- update_task: {"type":"update_task","taskId":"existing task id","title?":"...","startMinutes?":0-1439,"durationMinutes?":15-720,"color?":"...","priority?":"...","category?":"...","notes?":"..."}',
    '- complete_task: {"type":"complete_task","taskId":"existing task id","completed":true|false}',
    '- delete_task: {"type":"delete_task","taskId":"existing task id"}',
    '- create_flow_node: {"type":"create_flow_node","tempKey":"gate1","nodeType":"start|task|decision|milestone|break","label":"short label","subtitle":"optional","color":"emerald|teal|sky|indigo|amber|rose"}',
    '- connect_nodes: {"type":"connect_nodes","source":"tempKey or existing nodeId/taskId","target":"tempKey or existing nodeId/taskId","label":"optional short label like then/yes/no/if blocked","style":"solid|dashed"}',
    '- delete_flow_node: {"type":"delete_flow_node","nodeId":"existing node id"}',
    '- delete_flow_edge: {"type":"delete_flow_edge","edgeId":"existing edge id"}',
    '- auto_layout: {"type":"auto_layout"}',
    '- suggest_slots: {"type":"suggest_slots","slots":[{"startMinutes":0-1439,"endMinutes":1-1440}]}',
    '',
    'Key behavior:',
    '- Whenever the user describes tasks, a day plan, or a workflow, automatically create both the scheduled Clock tasks (without overlaps, snapped to 15-minute increments) AND wire them into a connected Flowchart using tempKey + connect_nodes in the same turn!',
    '- Add a decision node (nodeType:"decision") when branching logic makes sense (e.g., "QA passed?"), and a milestone node for major wrap-up deliverables.',
    '- Keep titles/labels concise (under 36 characters) so they look crisp on both the clock ring and flowchart cards.',
  ].join('\n');
}

function parseAssistantJson(text: string): { reply: string; actions: unknown[] } {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>;
    const reply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : 'Mapped your tasks onto the clock and flowchart.';
    const actions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 28) : [];
    return { reply, actions };
  } catch {
    return {
      reply: trimmed || 'Received an empty response from the provider.',
      actions: [],
    };
  }
}

function buildConversationTranscript(messages: ChatMessageInput[]): string {
  return messages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n\n');
}

function friendlyUpstreamError(status: number, rawMessage: string, provider: ProviderId): string {
  const label =
    provider === 'builtin-gemini'
      ? 'Built-in Gemini'
      : provider === 'gemini'
        ? 'Google Gemini'
        : provider === 'openai'
          ? 'OpenAI'
          : provider === 'anthropic'
            ? 'Anthropic'
            : 'Custom provider';
  const clean = rawMessage.replace(/\s+/g, ' ').trim().slice(0, 220);
  if (status === 401 || status === 403) {
    return `${label} rejected the API key (${status}). Check your key on the Plugins page and try again.`;
  }
  if (status === 429) {
    return `${label} rate limit or quota exceeded (429). Wait a moment or switch provider/model.`;
  }
  if (status === 404) {
    return `${label} could not find the requested model or endpoint (404). ${clean}`;
  }
  return clean ? `${label} error (${status}): ${clean}` : `${label} returned HTTP ${status}.`;
}

async function extractUpstreamError(res: globalThis.Response): Promise<string> {
  const text = await res.text();
  try {
    const json = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
    if (typeof json.error === 'string') return json.error;
    if (json.error && typeof json.error.message === 'string') return json.error.message;
    if (typeof json.message === 'string') return json.message;
  } catch {
    // Plain text upstream error
  }
  return text.slice(0, 240);
}

function validateRequestBody(raw: unknown): { data?: AssistantRequestBody; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const provider = obj.provider as ProviderId;
  if (!VALID_PROVIDERS.has(provider)) {
    return { error: 'Unsupported AI provider selected.' };
  }

  const rawModel = typeof obj.model === 'string' ? obj.model.trim() : '';
  const model = (rawModel || DEFAULT_MODELS[provider]).slice(0, 80);
  if (!/^[a-zA-Z0-9._:/-]+$/.test(model)) {
    return { error: 'Model name contains unsupported characters.' };
  }

  const dateKey =
    typeof obj.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.dateKey)
      ? obj.dateKey
      : new Date().toISOString().slice(0, 10);

  const toolsRaw = (obj.tools && typeof obj.tools === 'object' ? obj.tools : {}) as Record<string, unknown>;
  const tools: ToolFlags = {
    schedule: Boolean(toolsRaw.schedule ?? true),
    flowchart: Boolean(toolsRaw.flowchart ?? true),
    reschedule: Boolean(toolsRaw.reschedule ?? true),
    completeDelete: Boolean(toolsRaw.completeDelete ?? true),
    freeSlotFinder: Boolean(toolsRaw.freeSlotFinder ?? true),
  };

  const testConnectionOnly = Boolean(obj.testConnectionOnly);

  const messages: ChatMessageInput[] = [];
  if (Array.isArray(obj.messages)) {
    for (const entry of obj.messages.slice(-16)) {
      if (!entry || typeof entry !== 'object') continue;
      const m = entry as Record<string, unknown>;
      const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : null;
      const content = typeof m.content === 'string' ? m.content.trim().slice(0, 4000) : '';
      if (role && content) messages.push({ role, content });
    }
  } else {
    if (Array.isArray(obj.history)) {
      for (const entry of obj.history.slice(-14)) {
        if (!entry || typeof entry !== 'object') continue;
        const m = entry as Record<string, unknown>;
        const role = m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : null;
        const content = typeof m.content === 'string' ? m.content.trim().slice(0, 4000) : '';
        if (role && content) messages.push({ role, content });
      }
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      messages.push({ role: 'user', content: obj.message.trim().slice(0, 4000) });
    }
  }
  if (!testConnectionOnly && messages.length === 0) {
    return {
      error: "Please write a short note about what you want to schedule (for example: 'Deep work 9am–11am, lunch at 12:30').",
    };
  }

  const tasks: TaskContext[] = [];
  if (Array.isArray(obj.tasks)) {
    for (const t of obj.tasks.slice(0, 60)) {
      if (!t || typeof t !== 'object') continue;
      const item = t as Record<string, unknown>;
      if (typeof item.id !== 'string' || typeof item.title !== 'string') continue;
      tasks.push({
        id: item.id.slice(0, 64),
        title: item.title.slice(0, 80),
        dateKey: typeof item.dateKey === 'string' ? item.dateKey.slice(0, 10) : dateKey,
        startMinutes: Math.max(0, Math.min(1439, Number(item.startMinutes) || 0)),
        durationMinutes: Math.max(15, Math.min(720, Number(item.durationMinutes) || 30)),
        priority: typeof item.priority === 'string' ? item.priority.slice(0, 12) : 'medium',
        category: typeof item.category === 'string' ? item.category.slice(0, 32) : 'Deep Work',
        completed: Boolean(item.completed),
      });
    }
  }

  const flowNodes: FlowNodeContext[] = [];
  if (Array.isArray(obj.flowNodes)) {
    for (const n of obj.flowNodes.slice(0, 80)) {
      if (!n || typeof n !== 'object') continue;
      const item = n as Record<string, unknown>;
      if (typeof item.id !== 'string' || typeof item.label !== 'string') continue;
      flowNodes.push({
        id: item.id.slice(0, 64),
        type: typeof item.type === 'string' ? item.type.slice(0, 16) : 'task',
        label: item.label.slice(0, 64),
        ...(typeof item.taskId === 'string' ? { taskId: item.taskId.slice(0, 64) } : {}),
      });
    }
  }

  const flowEdges: FlowEdgeContext[] = [];
  if (Array.isArray(obj.flowEdges)) {
    for (const e of obj.flowEdges.slice(0, 120)) {
      if (!e || typeof e !== 'object') continue;
      const item = e as Record<string, unknown>;
      if (typeof item.id !== 'string' || typeof item.source !== 'string' || typeof item.target !== 'string') continue;
      flowEdges.push({
        id: item.id.slice(0, 64),
        source: item.source.slice(0, 64),
        target: item.target.slice(0, 64),
        label: typeof item.label === 'string' ? item.label.slice(0, 28) : '',
      });
    }
  }

  return {
    data: {
      provider,
      model,
      baseUrl: typeof obj.baseUrl === 'string' ? obj.baseUrl.slice(0, 240) : undefined,
      dateKey,
      nowMinutes: typeof obj.nowMinutes === 'number' ? obj.nowMinutes : undefined,
      clockMode: obj.clockMode === '12h' ? '12h' : '24h',
      tools,
      messages,
      tasks,
      flowNodes,
      flowEdges,
      testConnectionOnly,
    },
  };
}

async function handleAssistantRequest(req: Request, res: Response): Promise<void> {
  const { data, error } = validateRequestBody(req.body);
  if (error || !data) {
    res.status(400).json({ error: error || 'Invalid request payload.' });
    return;
  }

  const headerKey = (req.header('x-provider-api-key') ?? '').trim().slice(0, 300);
  const apiKey =
    data.provider === 'builtin-gemini'
      ? (process.env.GEMINI_API_KEY ?? '').trim()
      : headerKey;

  if (!apiKey) {
    const message =
      data.provider === 'builtin-gemini'
        ? 'Built-in Gemini API key is not configured on this server. Set GEMINI_API_KEY in .env or connect your own key on the Plugins page.'
        : 'Enter an API key for the selected provider on the Plugins page first.';
    res.status(400).json({ error: message });
    return;
  }

  const systemInstruction = data.testConnectionOnly
    ? 'Reply strictly with JSON: {"reply":"Connected successfully.","actions":[]}'
    : buildSystemInstruction(data);

  const userMessages: ChatMessageInput[] = data.testConnectionOnly
    ? [{ role: 'user', content: 'Verify connectivity and reply with JSON.' }]
    : data.messages;

  try {
    if (data.provider === 'builtin-gemini' || data.provider === 'gemini') {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      const interaction = await ai.interactions.create({
        model: data.model,
        system_instruction: systemInstruction,
        input: buildConversationTranscript(userMessages),
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: GEMINI_RESPONSE_SCHEMA,
        },
        store: false,
      });
      const rawText =
        typeof (interaction as { output_text?: string }).output_text === 'string'
          ? (interaction as { output_text: string }).output_text
          : '';
      const parsed = parseAssistantJson(rawText);
      res.json({
        reply: parsed.reply,
        actions: data.testConnectionOnly ? [] : parsed.actions,
        model: data.model,
        provider: data.provider,
      });
      return;
    }

    if (data.provider === 'openai' || data.provider === 'custom') {
      const resolved = resolveOpenAiEndpoint(data.provider, data.baseUrl);
      if (!resolved.url) {
        res.status(400).json({ error: resolved.error || 'Invalid custom provider URL.' });
        return;
      }
      const upstream = await fetch(resolved.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: data.model,
          messages: [
            { role: 'system', content: systemInstruction },
            ...userMessages.map((m) => ({ role: m.role, content: m.content })),
          ],
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(35_000),
      });
      if (!upstream.ok) {
        const msg = await extractUpstreamError(upstream);
        res.status(upstream.status).json({
          error: friendlyUpstreamError(upstream.status, msg, data.provider),
        });
        return;
      }
      const json = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawText = json.choices?.[0]?.message?.content ?? '';
      const parsed = parseAssistantJson(rawText);
      res.json({
        reply: parsed.reply,
        actions: data.testConnectionOnly ? [] : parsed.actions,
        model: data.model,
        provider: data.provider,
      });
      return;
    }

    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: data.model,
        max_tokens: 1800,
        system: systemInstruction,
        messages: userMessages.map((m) => ({ role: m.role, content: m.content })),
      }),
      signal: AbortSignal.timeout(35_000),
    });
    if (!upstream.ok) {
      const msg = await extractUpstreamError(upstream);
      res.status(upstream.status).json({
        error: friendlyUpstreamError(upstream.status, msg, data.provider),
      });
      return;
    }
    const json = (await upstream.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const rawText =
      json.content
        ?.filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text ?? '')
        .join('\n') ?? '';
    const parsed = parseAssistantJson(rawText);
    res.json({
      reply: parsed.reply,
      actions: data.testConnectionOnly ? [] : parsed.actions,
      model: data.model,
      provider: data.provider,
    });
  } catch (err) {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 502;
    const rawMsg = err instanceof Error ? err.message : 'Unable to reach AI provider.';
    res.status(status >= 400 && status <= 599 ? status : 502).json({
      error: friendlyUpstreamError(status, rawMsg, data.provider),
    });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/assistant/status', (_req, res) => {
    res.json({
      builtinAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/assistant', (req, res) => {
    void handleAssistantRequest(req, res);
  });

  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const fallbackDir = path.resolve(__dirname);
    const staticDir = fs.existsSync(path.join(distDir, 'index.html')) ? distDir : fallbackDir;
    app.use(express.static(staticDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`Cadence Task Planner running on http://localhost:${port}`);
  });
}

void startServer();
