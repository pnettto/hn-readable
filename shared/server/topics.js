// AI topic labels: one request per page with titles and sites only. Callers handle caching
// and where the key comes from (extension storage or a Worker secret).
import '../config.js';

const { AI_MODELS, TOPICS } = globalThis.HNX;
const TOPIC_IDS = new Set(TOPICS.map((t) => t.id));

const TOPIC_PROMPT = `You sort Hacker News stories into topics. Pick the single best topic for each story from:
${TOPICS.map((t) => `- ${t.id}: ${t.hint}`).join('\n')}
Each input line is "<id><TAB><title> (<site>)". Reply with only a JSON object mapping every id to a topic id, e.g. {"41234567":"science"}.`;

const CHAT_URLS = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
};

export const PROVIDERS = ['openai', 'deepseek', 'anthropic'];

const readJson = async (res) => {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
};

// OpenAI and DeepSeek share the chat completions format.
const askChat = async (provider, key, model, input) => {
  const body = {
    model,
    messages: [
      { role: 'system', content: TOPIC_PROMPT },
      { role: 'user', content: input },
    ],
    response_format: { type: 'json_object' },
  };
  if (/^(gpt-5|o\d)/.test(model)) body.reasoning_effort = 'minimal';
  const res = await fetch(CHAT_URLS[provider], {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  return (await readJson(res)).choices?.[0]?.message?.content || '';
};

const askClaude = async (key, model, input) => {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      output_config: { effort: 'low' },
      system: TOPIC_PROMPT,
      messages: [{ role: 'user', content: input }],
    }),
  });
  const data = await readJson(res);
  if (data.stop_reason === 'refusal') throw new Error('Request declined by the model');
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
};

// Keeps well-formed stories only, at most 100.
export const cleanStories = (stories) =>
  (Array.isArray(stories) ? stories : []).filter((s) => /^\d+$/.test(s?.id) && typeof s.title === 'string').slice(0, 100);

// Returns { [id]: topicId } for the stories the model labelled with a known topic. Throws on API errors.
export const classify = async ({ provider, key, model }, stories) => {
  model = model?.trim() || AI_MODELS[provider];
  const input = stories.map((s) => `${s.id}\t${s.title.slice(0, 200)}${s.host ? ` (${String(s.host).slice(0, 100)})` : ''}`).join('\n');
  const text = provider === 'anthropic' ? await askClaude(key, model, input) : await askChat(provider, key, model, input);
  const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] || '{}');
  const out = {};
  for (const s of stories) {
    const c = String(parsed[s.id] || '').toLowerCase();
    if (TOPIC_IDS.has(c)) out[s.id] = c;
  }
  return out;
};
