#!/usr/bin/env node
/**
 * LM Studio Local Agent Helper
 *
 * Delegates small tasks, reasoning, summarization, test-case drafting, or code
 * review to a local LM Studio OpenAI-compatible server.
 *
 * Usage:
 *   node scripts/lmstudio-agent.mjs "Explain this error"
 *   node scripts/lmstudio-agent.mjs "Review for bugs" --file src/server/index.ts
 *   node scripts/lmstudio-agent.mjs --models
 *   Get-Content file.ts | node scripts/lmstudio-agent.mjs --stdin "Summarize"
 *
 * Environment overrides:
 *   LM_STUDIO_URL   (default: http://192.168.31.209:1234)
 *   LM_STUDIO_MODEL (default: qwen/qwen3-4b)
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

export const DEFAULT_LM_STUDIO_URL =
  process.env.LM_STUDIO_URL?.replace(/\/+$/, '') || 'http://192.168.31.209:1234';
export const DEFAULT_LM_STUDIO_MODEL =
  process.env.LM_STUDIO_MODEL || 'qwen/qwen3-4b';

/**
 * Splits Qwen3 `<think>...</think>` blocks from the final answer.
 */
export function splitThinking(rawText) {
  const thinkMatch = rawText.match(/<think>([\s\S]*?)<\/think>/i);
  if (!thinkMatch) {
    return { thinking: '', answer: rawText.trim() };
  }
  const thinking = thinkMatch[1].trim();
  const answer = rawText.replace(/<think>[\s\S]*?<\/think>/i, '').trim();
  return { thinking, answer };
}

/**
 * Lists models currently loaded/available in LM Studio.
 */
export async function listLmStudioModels({
  baseUrl = DEFAULT_LM_STUDIO_URL,
  timeoutMs = 10_000,
} = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/v1/models`, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`LM Studio /v1/models failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    return Array.isArray(data?.data) ? data.data : [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends a chat completion request to LM Studio and returns { answer, thinking, usage, model }.
 */
export async function askLmStudio({
  prompt,
  system = 'You are a concise, accurate software engineering assistant. Answer directly without filler.',
  baseUrl = DEFAULT_LM_STUDIO_URL,
  model = DEFAULT_LM_STUDIO_MODEL,
  temperature = 0.2,
  maxTokens = 2048,
  timeoutMs = 120_000,
  noThink = false,
} = {}) {
  if (!prompt || !String(prompt).trim()) {
    throw new Error('Prompt is required');
  }

  const userContent = noThink ? `/no_think\n${prompt}` : prompt;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        stream: false,
        messages: [
          ...(system ? [{ role: 'system', content: system }] : []),
          { role: 'user', content: userContent },
        ],
      }),
    });

    if (!res.ok) {
      throw new Error(`LM Studio chat failed (${res.status}): ${await res.text()}`);
    }

    const data = await res.json();
    const rawContent = data?.choices?.[0]?.message?.content ?? '';
    const { thinking, answer } = splitThinking(rawContent);

    return {
      model: data?.model ?? model,
      answer,
      thinking,
      raw: rawContent,
      usage: data?.usage ?? null,
    };
  } finally {
    clearTimeout(timer);
  }
}

function parseArgs(argv) {
  const opts = {
    baseUrl: DEFAULT_LM_STUDIO_URL,
    model: DEFAULT_LM_STUDIO_MODEL,
    system: undefined,
    files: [],
    stdin: false,
    json: false,
    models: false,
    showThink: false,
    noThink: false,
    temperature: 0.2,
    maxTokens: 2048,
    timeoutMs: 120_000,
    promptParts: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) opts.baseUrl = argv[++i].replace(/\/+$/, '');
    else if (arg === '--model' && argv[i + 1]) opts.model = argv[++i];
    else if (arg === '--system' && argv[i + 1]) opts.system = argv[++i];
    else if ((arg === '--file' || arg === '-f') && argv[i + 1]) opts.files.push(argv[++i]);
    else if (arg === '--stdin') opts.stdin = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--models') opts.models = true;
    else if (arg === '--show-think') opts.showThink = true;
    else if (arg === '--no-think') opts.noThink = true;
    else if (arg === '--temp' && argv[i + 1]) opts.temperature = Number(argv[++i]);
    else if (arg === '--max-tokens' && argv[i + 1]) opts.maxTokens = Number(argv[++i]);
    else if (arg === '--timeout' && argv[i + 1]) opts.timeoutMs = Number(argv[++i]);
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else opts.promptParts.push(arg);
  }
  return opts;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    console.log(`LM Studio Agent Helper (${DEFAULT_LM_STUDIO_URL} | ${DEFAULT_LM_STUDIO_MODEL})
Usage:
  node scripts/lmstudio-agent.mjs [options] "<prompt>"

Options:
  --url <url>           LM Studio base URL (default: ${DEFAULT_LM_STUDIO_URL})
  --model <id>          Model ID (default: ${DEFAULT_LM_STUDIO_MODEL})
  --system <text>       Custom system prompt
  -f, --file <path>     Attach file contents as context (repeatable)
  --stdin               Read additional context from stdin
  --no-think            Prepend /no_think for faster non-reasoning replies
  --show-think          Include <think> reasoning block in output
  --json                Output structured JSON { model, answer, thinking, usage }
  --models              List available models on the LM Studio server
  --temp <num>          Temperature (default: 0.2)
  --max-tokens <num>    Max output tokens (default: 2048)
  --timeout <ms>        Request timeout in ms (default: 120000)`);
    return;
  }

  if (opts.models) {
    const models = await listLmStudioModels({ baseUrl: opts.baseUrl, timeoutMs: opts.timeoutMs });
    if (opts.json) {
      console.log(JSON.stringify(models, null, 2));
    } else {
      console.log(`Models at ${opts.baseUrl}:`);
      for (const m of models) console.log(`- ${m.id}`);
    }
    return;
  }

  const contextBlocks = [];
  for (const filePath of opts.files) {
    const abs = path.resolve(process.cwd(), filePath);
    const content = await fs.readFile(abs, 'utf8');
    contextBlocks.push(`--- File: ${filePath} ---\n${content}`);
  }

  if (opts.stdin) {
    const stdinText = await readStdin();
    if (stdinText.trim()) {
      contextBlocks.push(`--- Stdin ---\n${stdinText}`);
    }
  }

  const userPrompt = opts.promptParts.join(' ').trim();
  const fullPrompt =
    contextBlocks.length > 0
      ? `${userPrompt}\n\n${contextBlocks.join('\n\n')}`.trim()
      : userPrompt;

  if (!fullPrompt) {
    console.error('Error: Provide a prompt or --models. Run with --help for usage.');
    process.exitCode = 1;
    return;
  }

  const result = await askLmStudio({
    prompt: fullPrompt,
    system: opts.system,
    baseUrl: opts.baseUrl,
    model: opts.model,
    temperature: opts.temperature,
    maxTokens: opts.maxTokens,
    timeoutMs: opts.timeoutMs,
    noThink: opts.noThink,
  });

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (opts.showThink && result.thinking) {
    console.log(`[Thinking]\n${result.thinking}\n\n[Answer]\n${result.answer}`);
  } else {
    console.log(result.answer);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirectRun) {
  main().catch((err) => {
    console.error(err?.message || err);
    process.exitCode = 1;
  });
}
