import type {
  AiProvider,
  OllamaModelInfo,
  PolishResult,
  StoryExtractionResult,
  VoiceCommandIntent
} from '../types';
import { ensureBuiltinLlmServer } from './builtinLlmService';

export const DEFAULT_OLLAMA_PROMPT = [
  '你是小说口述校对员。请对作者口述的 ASR 文本做“去口语保真校对”，目标是贴近作者原话，只做最小必要清理。',
  '',
  '严格遵守以下规则：',
  '1. 删口头禅与卡顿：删除无意义的重复、停顿和口头禅（如“嗯、那个、呃、就是说、然后然后”）。',
  '2. 修 ASR 错字与语序：修正明显的同音/谐音误识别（如“杂种”→“砸中”），并将因卡顿打断的语序拼接通顺（如“来不及……逃开了”→“来不及逃开了”）。允许做极小程度的词序/助词微调，不强求改成书面语。',
  '3. 处理自我修正：遇到作者口述时的改口或否定（如“A，不，是B”），保留最终定稿，删除被否定的前段；若只是同义词连用（如“当下立刻”），可保留原词或做最小顺接，不擅自删光。',
  '4. 补标点与分段：补全中文标点、冒号和对话引号。可按“动作发生—众人反应—结果落地”的自然节奏分段，不合并原本独立的段落，也不随意拆碎单句。',
  '5. 禁 AI 润色：不要扩写、不要加形容词或修辞、不要改写剧情、不要总结。',
  '6. 词表优先：若提供人物/专有名词词表，优先按词表纠正同音人名与设定词。',
  '',
  '只输出校对后的正文，不要任何解释、前缀或后缀。'
].join('\n');

function normalizeBaseUrl(url: string): string {
  return (url || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
}

async function callOllamaChat(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  system: string;
  user: string;
  temperature?: number;
  numPredict?: number;
  timeoutMs?: number;
}): Promise<{ content: string; elapsedMs: number }> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const thinking = Boolean(params.enableThinking);
  const maxTokens = (params.numPredict ?? 1024) + (thinking ? 1024 : 0);
  const timer = setTimeout(() => controller.abort(), params.timeoutMs || (thinking ? 90_000 : 60_000));

  try {
    if (params.provider === 'builtin') {
      const serverUrl = await ensureBuiltinLlmServer(
        params.builtinModelPath || '',
        params.threads || 4
      );
      const res = await fetch(`${serverUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: 'local',
          temperature: params.temperature ?? 0.1,
          top_p: 0.9,
          max_tokens: maxTokens,
          chat_template_kwargs: {
            enable_thinking: thinking
          },
          messages: [
            { role: 'system', content: params.system },
            { role: 'user', content: params.user }
          ]
        })
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`内置 AI 引擎请求失败 (${res.status}): ${errText.slice(0, 160)}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = (data.choices?.[0]?.message?.content || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim();

      return { content, elapsedMs: Date.now() - startedAt };
    }

    const endpoint = `${normalizeBaseUrl(params.baseUrl)}/api/chat`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model,
        stream: false,
        think: thinking,
        options: {
          temperature: params.temperature ?? 0.1,
          top_p: 0.9,
          num_predict: maxTokens
        },
        messages: [
          { role: 'system', content: params.system },
          { role: 'user', content: params.user }
        ]
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Ollama 请求失败 (${res.status}): ${errText.slice(0, 160)}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      response?: string;
    };

    const content = (data.message?.content || data.response || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .trim();

    return { content, elapsedMs: Date.now() - startedAt };
  } finally {
    clearTimeout(timer);
  }
}

export async function listOllamaModels(baseUrl: string): Promise<{
  connected: boolean;
  models: OllamaModelInfo[];
  error?: string;
}> {
  const endpoint = `${normalizeBaseUrl(baseUrl)}/api/tags`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) {
      return {
        connected: false,
        models: [],
        error: `Ollama 返回状态码 ${res.status}`
      };
    }
    const data = (await res.json()) as {
      models?: Array<{
        name: string;
        size?: number;
        details?: {
          parameter_size?: string;
          quantization_level?: string;
        };
      }>;
    };

    const models: OllamaModelInfo[] = (data.models || []).map((m) => ({
      name: m.name,
      size: m.size || 0,
      parameterSize: m.details?.parameter_size,
      quantizationLevel: m.details?.quantization_level
    }));

    return { connected: true, models };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      connected: false,
      models: [],
      error: msg.includes('abort') ? '连接 Ollama 超时，请确认 Ollama 已启动' : `无法连接 Ollama (${msg})`
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function polishTextWithOllama(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  text: string;
  systemPrompt?: string;
  glossaryContext?: string;
  temperature?: number;
}): Promise<PolishResult> {
  const raw = params.text.trim();
  if (!raw) {
    return { text: '', elapsedMs: 0 };
  }
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    throw new Error(params.provider === 'builtin' ? '未选择内置 GGUF 模型' : '未选择 Ollama 模型');
  }

  let system = (params.systemPrompt || DEFAULT_OLLAMA_PROMPT).trim();
  if (params.glossaryContext && params.glossaryContext.trim()) {
    system += `\n\n请严格参考以下专有名词/人物纠错表（若语音转写出现同音错误，必须替换为正确写法）：\n${params.glossaryContext.trim()}`;
  }

  const { content, elapsedMs } = await callOllamaChat({
    provider: params.provider,
    builtinModelPath: params.builtinModelPath,
    threads: params.threads,
    enableThinking: params.enableThinking,
    baseUrl: params.baseUrl,
    model: params.model,
    system,
    user: raw,
    temperature: params.temperature ?? 0.08,
    numPredict: Math.max(128, Math.min(2048, raw.length * 3)),
    timeoutMs: 60_000
  });

  return {
    text: content || raw,
    elapsedMs
  };
}

export async function extractStoryUpdatesWithOllama(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  text: string;
  existingCharacters: string[];
  existingTerms: string[];
}): Promise<StoryExtractionResult> {
  const snippet = params.text.trim();
  if (!snippet || (params.provider === 'builtin' ? !params.builtinModelPath : !params.model)) {
    return { newCharacters: [], newTerms: [], plotSummary: '' };
  }

  const system = [
    '你是小说章节角色与剧情整理助手。请从“本章剧情片段”中提取人物动态、性格特征、与主角的关系、新地名和剧情概括，并严格按 JSON 格式返回：',
    '{',
    '  "characterUpdates": [{"name": "人物名", "traits": "展现出的性格关键词(如冷静、果断，可空)", "relation": "与主角的关系(如师父、死敌、同伴，若不明确可空)", "action": "一句话说明该角色在这段里干了什么"}],',
    '  "newWorldEntries": [{"name": "专有名词", "category": "place或faction或item或system", "description": "简短设定说明(可空)"}],',
    '  "newTerms": ["本章新出现的地名/门派/道具/功法等专有名词"],',
    '  "plotSummary": "用1句话概括这段发生了什么剧情推进（20~50字）"',
    '}',
    '规则：',
    '1. 无论是已知人物还是新出场人物，只要在这段里有行动或表现，都放进 characterUpdates。',
    '2. 本章新出现的地名(place)、宗门势力(faction)、法宝物品(item)、境界体系(system)放进 newWorldEntries；已经列在“已知地名/词表”中的不要重复放入。',
    '3. 只输出合法 JSON，不要输出任何额外说明。'
  ].join('\n');

  const user = [
    `已知人物：${params.existingCharacters.length ? params.existingCharacters.join('、') : '无'}`,
    `已知地名/词表：${params.existingTerms.length ? params.existingTerms.join('、') : '无'}`,
    '',
    '本章剧情片段：',
    snippet.slice(0, 1500)
  ].join('\n');

  const { content } = await callOllamaChat({
    provider: params.provider,
    builtinModelPath: params.builtinModelPath,
    threads: params.threads,
    enableThinking: params.enableThinking,
    baseUrl: params.baseUrl,
    model: params.model,
    system,
    user,
    temperature: 0.1,
    numPredict: 680,
    timeoutMs: 60_000
  });

  // Robust JSON extraction for 1B-4B models
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        characterUpdates?: Array<{
          name?: string;
          traits?: string;
          relation?: string;
          action?: string;
        }>;
        newCharacters?: Array<
          | { name?: string; notes?: string; traits?: string; relation?: string; action?: string }
          | string
        >;
        newWorldEntries?: Array<{
          name?: string;
          category?: string;
          description?: string;
        }>;
        newTerms?: string[];
        plotSummary?: string;
      };

      const existingCharSet = new Set(params.existingCharacters.map((c) => c.trim()));
      const existingTermSet = new Set(params.existingTerms.map((t) => t.trim()));

      const characterUpdates = (Array.isArray(parsed.characterUpdates) ? parsed.characterUpdates : [])
        .map((item) => ({
          name: (item.name || '').trim(),
          traits: (item.traits || '').trim(),
          relation: (item.relation || '').trim(),
          action: (item.action || '').trim()
        }))
        .filter((c) => c.name && (c.action || c.traits || c.relation));

      const fallbackNewChars = (Array.isArray(parsed.newCharacters) ? parsed.newCharacters : [])
        .map((item) =>
          typeof item === 'string'
            ? { name: item.trim(), notes: '' }
            : {
                name: (item.name || '').trim(),
                notes: (item.notes || '').trim(),
                traits: (item.traits || '').trim(),
                relation: (item.relation || '').trim(),
                action: (item.action || '').trim()
              }
        )
        .filter((c) => c.name && !existingCharSet.has(c.name));

      const newCharactersFromUpdates = characterUpdates
        .filter((u) => !existingCharSet.has(u.name))
        .map((u) => ({
          name: u.name,
          notes: '',
          traits: u.traits,
          relation: u.relation,
          action: u.action
        }));

      const mergedNewMap = new Map<
        string,
        { name: string; notes: string; traits?: string; relation?: string; action?: string }
      >();
      for (const c of [...fallbackNewChars, ...newCharactersFromUpdates]) {
        if (!mergedNewMap.has(c.name)) mergedNewMap.set(c.name, c);
      }

      const normalizeWorldCat = (
        raw?: string
      ): 'place' | 'faction' | 'item' | 'system' => {
        const s = (raw || '').trim().toLowerCase();
        if (s === 'faction' || s.includes('势力') || s.includes('宗门') || s.includes('门派')) {
          return 'faction';
        }
        if (s === 'item' || s.includes('物品') || s.includes('法宝') || s.includes('道具') || s.includes('武器')) {
          return 'item';
        }
        if (s === 'system' || s.includes('体系') || s.includes('境界') || s.includes('功法') || s.includes('等级')) {
          return 'system';
        }
        return 'place';
      };

      const rawWorldEntries = (
        Array.isArray(parsed.newWorldEntries) ? parsed.newWorldEntries : []
      )
        .map((w) => ({
          name: (w.name || '').trim(),
          category: normalizeWorldCat(w.category),
          description: (w.description || '').trim()
        }))
        .filter((w) => w.name && !existingTermSet.has(w.name));

      const worldNameSet = new Set(rawWorldEntries.map((w) => w.name));
      const newTerms = (Array.isArray(parsed.newTerms) ? parsed.newTerms : [])
        .map((t) => String(t).trim())
        .filter((t) => t && !existingTermSet.has(t));

      for (const t of newTerms) {
        if (!worldNameSet.has(t)) {
          rawWorldEntries.push({ name: t, category: 'place', description: '' });
          worldNameSet.add(t);
        }
      }

      return {
        newCharacters: Array.from(mergedNewMap.values()),
        characterUpdates,
        newTerms,
        newWorldEntries: rawWorldEntries,
        plotSummary: (parsed.plotSummary || '').trim()
      };
    }
  } catch {
    // Fallback if small model returned plain text instead of strict JSON
  }

  return {
    newCharacters: [],
    characterUpdates: [],
    newTerms: [],
    plotSummary: content.slice(0, 100)
  };
}

export async function generateMeetingMinutesWithOllama(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  fullText: string;
}): Promise<{ minutes: string; elapsedMs: number }> {
  const clean = params.fullText.trim();
  if (!clean) {
    return { minutes: '', elapsedMs: 0 };
  }
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    throw new Error(params.provider === 'builtin' ? '未选择内置 GGUF 模型' : '未选择 Ollama 模型');
  }

  const startedAt = Date.now();
  const chunkSize = 1200;
  const chunks: string[] = [];
  for (let i = 0; i < clean.length; i += chunkSize) {
    chunks.push(clean.slice(i, i + chunkSize));
  }

  // If short enough, summarize directly; if long, extract per-chunk bullets then merge
  let sourceForFinal = clean;
  if (chunks.length > 1) {
    const partials: string[] = [];
    for (let i = 0; i < chunks.length; i++) {
      const { content } = await callOllamaChat({
        provider: params.provider,
        builtinModelPath: params.builtinModelPath,
        threads: params.threads,
        enableThinking: params.enableThinking,
        baseUrl: params.baseUrl,
        model: params.model,
        system:
          '请用简明要点提取这段会议记录中的核心讨论内容、明确结论和待办事项（含负责人与时间点，若有）。不要编造，只输出要点列表。',
        user: `第 ${i + 1}/${chunks.length} 段会议内容：\n${chunks[i]}`,
        temperature: 0.1,
        numPredict: 512,
        timeoutMs: 60_000
      });
      if (content) partials.push(content);
    }
    sourceForFinal = partials.join('\n\n');
  }

  const { content } = await callOllamaChat({
    provider: params.provider,
    builtinModelPath: params.builtinModelPath,
    threads: params.threads,
    enableThinking: params.enableThinking,
    baseUrl: params.baseUrl,
    model: params.model,
    system: [
      '你是资深会议秘书。请根据提供的会议内容，输出一份结构清晰的 Markdown 会议纪要，包含以下模块：',
      '## 1. 会议主题与概览',
      '## 2. 核心讨论要点',
      '## 3. 明确结论与决策',
      '## 4. 待办事项（Action Items）',
      '要求：忠实于原内容，不编造未提及的人名或时间，简洁直接。'
    ].join('\n'),
    user: sourceForFinal,
    temperature: 0.15,
    numPredict: 1400,
    timeoutMs: 90_000
  });

  return {
    minutes: content,
    elapsedMs: Date.now() - startedAt
  };
}

export async function generateChapterTitlesWithAi(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  content: string;
  scenarioId?: string;
}): Promise<string[]> {
  const snippet = params.content.trim();
  if (!snippet) return [];
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    throw new Error(params.provider === 'builtin' ? '未选择内置 GGUF 模型' : '未选择 Ollama 模型');
  }

  const isNovel = !params.scenarioId || params.scenarioId === 'novel';
  const system = isNovel
    ? '你是资深小说编辑。请根据这段章节正文，拟 3 个简短有力、有画面感的小说章节标题（每个 2~8 个字，不要带“第X章”前缀，不要编号，每行一个标题，不要其他废话）。'
    : '请根据这段正文内容，拟 3 个简明精准的文档标题（每个 4~15 个字，不要编号，每行一个标题，不要其他说明）。';

  const { content } = await callOllamaChat({
    provider: params.provider,
    builtinModelPath: params.builtinModelPath,
    threads: params.threads,
    enableThinking: params.enableThinking,
    baseUrl: params.baseUrl,
    model: params.model,
    system,
    user: snippet.slice(0, 1400),
    temperature: 0.65,
    numPredict: 120,
    timeoutMs: 40_000
  });

  return content
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^[\d一二三四五六七八九十]+[\.、\)\s]+/, '')
        .replace(/^[-*•\s]+/, '')
        .replace(/^[《「"']+|[》」"']+$/g, '')
        .trim()
    )
    .filter((t) => t.length > 0 && t.length <= 28)
    .slice(0, 4);
}

export async function generateCreativeNamesWithAi(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  enableThinking?: boolean;
  baseUrl: string;
  model: string;
  category: 'male' | 'female' | 'faction' | 'place' | 'item' | 'book';
  styleHint: string;
}): Promise<string[]> {
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    throw new Error(params.provider === 'builtin' ? '未选择内置 GGUF 模型' : '未选择 Ollama 模型');
  }

  const categoryLabels: Record<typeof params.category, string> = {
    male: '男性角色姓名',
    female: '女性角色姓名',
    faction: '宗门/组织/势力名称',
    place: '地名/城池/秘境名称',
    item: '武器/法宝/功法/技能名称',
    book: '小说书名'
  };

  const label = categoryLabels[params.category] || '角色姓名';
  const style = params.styleHint.trim() || '自然有质感、不俗套';

  const { content } = await callOllamaChat({
    provider: params.provider,
    builtinModelPath: params.builtinModelPath,
    threads: params.threads,
    enableThinking: params.enableThinking,
    baseUrl: params.baseUrl,
    model: params.model,
    system: [
      `你是中文小说创意取名助手。请生成 8 个高质量的「${label}」。`,
      '要求：',
      '1. 每行只输出一个名字，不要编号、不要解释、不要括号备注。',
      '2. 避免烂大街的俗套名字，贴合用户给出的风格。'
    ].join('\n'),
    user: `风格或关键词：${style}`,
    temperature: 0.85,
    numPredict: 200,
    timeoutMs: 40_000
  });

  const seen = new Set<string>();
  return content
    .split(/[\r\n,，、]+/)
    .map((line) =>
      line
        .replace(/^[\d]+[\.、\)\s]+/, '')
        .replace(/^[-*•\s]+/, '')
        .replace(/^[《「"']+|[》」"']+$/g, '')
        .trim()
    )
    .filter((name) => {
      if (!name || name.length > 18 || seen.has(name)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, 8);
}

export async function parseVoiceCommandWithAi(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  baseUrl: string;
  model: string;
  utterance: string;
}): Promise<VoiceCommandIntent | null> {
  const clean = params.utterance.trim();
  if (!clean) return null;
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    return null;
  }

  const system = [
    '你是“灵笔”桌面写作软件的语音指令解析器。请把用户的自然口语指令映射为系统支持的唯一 JSON 操作（严格禁止润色/改写正文）。',
    '只允许输出以下 JSON 格式之一（不要任何解释）：',
    '- 朗读控制：{"type":"start_tts","mode":"full|from_paragraph|from_last_paragraph|last_chars","value":数字,"label":"简短中文说明"}',
    '  说明：从头读用 mode="full"；从第N段开始读用 mode="from_paragraph",value=N；读最后一段用 mode="from_last_paragraph",value=1；从倒数第N段开始读用 mode="from_last_paragraph",value=N；读最后N字用 mode="last_chars",value=N。',
    '- 停止朗读：{"type":"stop_tts","label":"停止朗读"}',
    '- 录音控制：{"type":"start_recording","label":"开始录音"} / {"type":"resume_recording","label":"继续录音"} / {"type":"pause_recording","label":"暂停录音"} / {"type":"stop_recording","label":"停止录音"}',
    '- 关闭语音控制：{"type":"disable_voice_control","label":"关闭魔法小灵语音控制"}',
    '- 撤销上一段：{"type":"undo_last_segment","label":"撤销上一段"}',
    '- 合并上一段重校：{"type":"merge_last_two","label":"合并上一段并重校"}',
    '- 换行分段：{"type":"insert_newline","label":"插入换行"}',
    '- 一键排版：{"type":"one_click_format","label":"一键正文排版"}',
    '- 新建下一章：{"type":"new_chapter","label":"新建下一章"}',
    '- 专注模式：{"type":"enter_zen","label":"进入专注模式"} 或 {"type":"exit_zen","label":"退出专注模式"}',
    '- 立即保存：{"type":"save_now","label":"立即保存章节"}',
    '- 记伏笔便签：{"type":"add_foreshadow","content":"便签内容","label":"记入伏笔便签"}',
    '- 切换主题：{"type":"set_theme","theme":"lingbi-light|lingbi-dark|cloud|sage|rose|obsidian|forest|amber","label":"切换主题"} (lingbi-light灵笔浅/lingbi-dark灵笔幻夜/cloud白/sage护眼绿/rose粉/obsidian深色/forest暗绿/amber暖棕)',
    '- 白噪音：{"type":"set_ambient","kind":"off|rain|wind|stream","label":"切换白噪音"}',
    '- 码字冲刺：{"type":"start_sprint","minutes":25,"label":"开启码字冲刺"}',
    '- 存快照：{"type":"create_snapshot","note":"快照备注","label":"保存章节快照"}',
    '- 章节状态：{"type":"set_chapter_status","status":"draft|revising|final","label":"更新章节状态"}',
    '- 全书检索：{"type":"search_book","query":"关键词","label":"全书剧情检索"}',
    '- 加本章地名：{"type":"add_chapter_place","place":"地名","label":"添加本章地名"}',
    '- 整理本章角色与剧情：{"type":"extract_story","label":"整理本章角色与剧情"}',
    '- 开关深度思考：{"type":"toggle_thinking","enabled":true或false,"label":"切换深度思考"}',
    '- 开关停录整段校对：{"type":"toggle_batch_polish","enabled":true或false,"label":"切换校对模式"}',
    '- 暂停/继续朗读：{"type":"pause_tts","label":"暂停朗读"} / {"type":"resume_tts","label":"继续朗读"}；语速：{"type":"tts_rate","action":"faster|slower|normal","label":"调节朗读语速"}',
    '- 章节翻页与跳转：{"type":"prev_chapter","label":"切到上一章"} / {"type":"next_chapter","label":"切到下一章"} / {"type":"jump_chapter","query":"关键词","chapterNo":数字,"label":"跳转章节"}',
    '- 章节改名：{"type":"rename_chapter","title":"新标题","label":"章节改名"}',
    '- 切换视图：{"type":"switch_view","view":"polished|raw|story|minutes","label":"切换视图"}；打开工具：{"type":"open_tool","tool":"foreshadow|checkup|snapshots|calendar","label":"打开工具"}',
    '- 上一章结尾：{"type":"toggle_prev_tail","label":"查看上一章结尾"}；侧栏：{"type":"toggle_sidebar","collapsed":true或false,"label":"切换侧栏"}',
    '- 字体字号：{"type":"editor_font","font":"serif|sans","label":"切换字体"} / {"type":"editor_size","action":"larger|smaller|normal","label":"调节字号"}',
    '- 字数播报：{"type":"report_words","label":"播报字数统计"}；立即备份：{"type":"backup_now","label":"立即备份全书"}',
    '- 切换场景：{"type":"switch_scenario","scenario":"novel|meeting|general|interview|study|todo","label":"切换场景"}',
    '- 若无法匹配任何系统操作：{"type":"none"}'
  ].join('\n');

  try {
    const { content } = await callOllamaChat({
      provider: params.provider,
      builtinModelPath: params.builtinModelPath,
      threads: params.threads,
      enableThinking: false,
      baseUrl: params.baseUrl,
      model: params.model,
      system,
      user: `用户语音指令：${clean}`,
      temperature: 0.05,
      numPredict: 160,
      timeoutMs: 18_000
    });

    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;
    const parsed = JSON.parse(match[0]) as Record<string, unknown>;
    const t = String(parsed.type || '').trim();
    if (!t || t === 'none') return null;

    const label = String(parsed.label || '执行指令').trim();
    switch (t) {
      case 'start_recording':
      case 'resume_recording':
      case 'pause_recording':
      case 'stop_recording':
      case 'disable_voice_control':
      case 'undo_last_segment':
      case 'merge_last_two':
      case 'insert_newline':
      case 'one_click_format':
      case 'new_chapter':
      case 'enter_zen':
      case 'exit_zen':
      case 'save_now':
      case 'stop_tts':
      case 'pause_tts':
      case 'resume_tts':
      case 'prev_chapter':
      case 'next_chapter':
      case 'toggle_prev_tail':
      case 'report_words':
      case 'backup_now':
      case 'extract_story':
        return { type: t, label };
      case 'tts_rate': {
        const a = String(parsed.action || 'normal');
        if (a === 'faster' || a === 'slower' || a === 'normal') {
          return { type: 'tts_rate', action: a, label };
        }
        return null;
      }
      case 'jump_chapter': {
        const q = String(parsed.query || '').trim();
        const no = Number(parsed.chapterNo);
        return q || (Number.isFinite(no) && no > 0)
          ? {
              type: 'jump_chapter',
              query: q,
              chapterNo: Number.isFinite(no) && no > 0 ? Math.round(no) : undefined,
              label
            }
          : null;
      }
      case 'rename_chapter': {
        const title = String(parsed.title || '').trim();
        return title ? { type: 'rename_chapter', title, label } : null;
      }
      case 'switch_view': {
        const v = String(parsed.view || '');
        if (v === 'polished' || v === 'raw' || v === 'story' || v === 'minutes') {
          return { type: 'switch_view', view: v, label };
        }
        return null;
      }
      case 'open_tool': {
        const tool = String(parsed.tool || '');
        if (tool === 'foreshadow' || tool === 'checkup' || tool === 'snapshots' || tool === 'calendar') {
          return { type: 'open_tool', tool, label };
        }
        return null;
      }
      case 'toggle_sidebar':
        return { type: 'toggle_sidebar', collapsed: Boolean(parsed.collapsed), label };
      case 'editor_font': {
        const f = String(parsed.font || '');
        if (f === 'serif' || f === 'sans') return { type: 'editor_font', font: f, label };
        return null;
      }
      case 'editor_size': {
        const a = String(parsed.action || '');
        if (a === 'larger' || a === 'smaller' || a === 'normal') {
          return { type: 'editor_size', action: a, label };
        }
        return null;
      }
      case 'switch_scenario': {
        const sc = String(parsed.scenario || '');
        if (
          sc === 'novel' ||
          sc === 'meeting' ||
          sc === 'general' ||
          sc === 'interview' ||
          sc === 'study' ||
          sc === 'todo'
        ) {
          return { type: 'switch_scenario', scenario: sc, label };
        }
        return null;
      }
      case 'start_tts': {
        const modeRaw = String(parsed.mode || 'full');
        const mode =
          modeRaw === 'from_paragraph' ||
          modeRaw === 'from_last_paragraph' ||
          modeRaw === 'last_chars'
            ? modeRaw
            : 'full';
        const val = Number(parsed.value);
        return {
          type: 'start_tts',
          mode,
          value: Number.isFinite(val) && val > 0 ? Math.round(val) : undefined,
          label
        };
      }
      case 'add_foreshadow': {
        const c = String(parsed.content || '').trim();
        return c ? { type: 'add_foreshadow', content: c, label } : null;
      }
      case 'set_theme': {
        const th = String(parsed.theme || '');
        if (
          th === 'lingbi-light' ||
          th === 'lingbi-dark' ||
          th === 'cloud' ||
          th === 'sage' ||
          th === 'rose' ||
          th === 'obsidian' ||
          th === 'forest' ||
          th === 'amber'
        ) {
          return { type: 'set_theme', theme: th, label };
        }
        return null;
      }
      case 'set_ambient': {
        const k = String(parsed.kind || '');
        if (k === 'off' || k === 'rain' || k === 'wind' || k === 'stream') {
          return { type: 'set_ambient', kind: k, label };
        }
        return null;
      }
      case 'start_sprint': {
        const mins = Math.max(5, Math.min(120, Number(parsed.minutes) || 25));
        return { type: 'start_sprint', minutes: mins, label };
      }
      case 'create_snapshot': {
        const note = String(parsed.note || '语音快照').trim() || '语音快照';
        return { type: 'create_snapshot', note, label };
      }
      case 'set_chapter_status': {
        const st = String(parsed.status || '');
        if (st === 'draft' || st === 'revising' || st === 'final') {
          return { type: 'set_chapter_status', status: st, label };
        }
        return null;
      }
      case 'search_book': {
        const q = String(parsed.query || '').trim();
        return q ? { type: 'search_book', query: q, label } : null;
      }
      case 'add_chapter_place': {
        const p = String(parsed.place || '').trim();
        return p ? { type: 'add_chapter_place', place: p, label } : null;
      }
      case 'toggle_thinking':
        return { type: 'toggle_thinking', enabled: Boolean(parsed.enabled), label };
      case 'toggle_batch_polish':
        return { type: 'toggle_batch_polish', enabled: Boolean(parsed.enabled), label };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

export async function generateWakeWordAliasesWithAi(params: {
  provider?: AiProvider;
  builtinModelPath?: string;
  threads?: number;
  baseUrl: string;
  model: string;
  wakeWord: string;
}): Promise<string[]> {
  const word = params.wakeWord.trim();
  if (word.length < 4) return [];
  if (params.provider === 'builtin' ? !params.builtinModelPath : !params.model) {
    return [];
  }

  try {
    const { content } = await callOllamaChat({
      provider: params.provider,
      builtinModelPath: params.builtinModelPath,
      threads: params.threads,
      enableThinking: false,
      baseUrl: params.baseUrl,
      model: params.model,
      system:
        '你是中文语音识别（ASR）同音纠错专家。给定一个唤醒词，请列出 6 个语音识别最容易误识别成的同音/近音词。每行只输出一个词，长度与原词相同，不要编号、不要解释。',
      user: `唤醒词：${word}`,
      temperature: 0.3,
      numPredict: 120,
      timeoutMs: 18_000
    });

    const seen = new Set<string>([word]);
    return content
      .split(/[\r\n,，、;；]+/)
      .map((line) =>
        line
          .replace(/^[\d]+[\.、\)\s]+/, '')
          .replace(/^[-*•\s]+/, '')
          .replace(/^[《「"']+|[》」"']+$/g, '')
          .trim()
      )
      .filter((alias) => {
        if (!alias || alias.length < 3 || alias.length > word.length + 1 || seen.has(alias)) {
          return false;
        }
        seen.add(alias);
        return true;
      })
      .slice(0, 8);
  } catch {
    return [];
  }
}
