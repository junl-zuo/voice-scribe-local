import type { ScenarioId, ScenarioPreset, StoryBible } from '../electron/types';

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'novel',
    name: '写作 / 小说模式（保留个人成色）',
    shortDesc: '去口语保真校对：删口癖卡顿、修同音错字与自我修正、补标点分段；禁 AI 润色，自动挂载人物词表',
    temperature: 0.05,
    prompt: [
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
    ].join('\n')
  },
  {
    id: 'meeting',
    name: '会议模式（转写 + 纪要）',
    shortDesc: '清晰去除口水话与重复，保留讨论重点与决策，右侧支持一键生成结构化会议纪要',
    temperature: 0.1,
    prompt: [
      '你是专业会议记录校对助手。请整理下面这段会议语音转写文本：',
      '1. 修正同音错别字、专业术语和标点符号。',
      '2. 去除口语卡顿、重复和无意义语气词，使语句通顺清晰。',
      '3. 完整保留发言中的事实、数据、时间节点、负责人和决策结论，不要遗漏信息，不要编造。',
      '4. 只输出整理后的纯文本，不要添加任何解释。'
    ].join('\n')
  },
  {
    id: 'general',
    name: '通用速记 / 日常口述',
    shortDesc: '纠错别字、补标点、轻度理顺，适合日常灵感记录与语音笔记',
    temperature: 0.1,
    prompt: [
      '你是语音转文字校对助手。请修正下面这段语音转写文本中的同音错别字、漏字、口语卡顿和标点符号。',
      '要求：',
      '1. 保持原意、人称和原有语言（不要翻译）。',
      '2. 不要扩写、不要总结、不要添加解释或前缀后缀。',
      '3. 只输出修正后的纯文本。'
    ].join('\n')
  },
  {
    id: 'interview',
    name: '访谈 / 对话整理',
    shortDesc: '保留自然口语与问答语气，纠错加标点，适合人物采访、播客与沟通记录',
    temperature: 0.08,
    prompt: [
      '你是访谈文字校对员。请校对下面这段对话/访谈转写文本：',
      '1. 补全标点符号，修正同音错字和专有名词。',
      '2. 仅删去明显的“呃、嗯”等卡顿词，保留受访者自然的口语表达与语气，不要改成僵硬的书面语。',
      '3. 不要改写原意或省略观点，只输出校对后的文本。'
    ].join('\n')
  },
  {
    id: 'study',
    name: '课堂 / 学习笔记',
    shortDesc: '修正概念术语、去除讲师口头禅，保留核心知识点与逻辑关系',
    temperature: 0.1,
    prompt: [
      '你是学习笔记整理助手。请校对下面这段课程/讲座语音转写文本：',
      '1. 修正专业术语、错别字和标点符号。',
      '2. 去除讲课中的口头禅与重复停顿，保留核心概念、因果逻辑和举例说明。',
      '3. 不要编造原文没有的内容，只输出整理后的文本。'
    ].join('\n')
  },
  {
    id: 'todo',
    name: '灵感 / 待办任务清单',
    shortDesc: '将口述的零散想法直接提炼为清晰的待办事项与执行条目',
    temperature: 0.15,
    prompt: [
      '你是效率助理。请把下面这段口述语音整理成简洁清晰的待办清单（使用 "- [ ] " 开头）。',
      '1. 保留提到的时间、人物和具体动作，不要编造未提及的任务。',
      '2. 如果原文只是普通想法而非行动项，用 "- " 简明列出要点即可。',
      '3. 只输出列表内容，不要添加多余客套话。'
    ].join('\n')
  }
];

export function getScenarioPreset(id: ScenarioId): ScenarioPreset {
  return SCENARIO_PRESETS.find((s) => s.id === id) || SCENARIO_PRESETS[0];
}

export interface ScenarioUIConfig {
  libraryTitle: string;
  collectionUnit: string;
  volumeUnit: string;
  itemUnit: string;
  newVolumeLabel: string;
  newItemLabel: string;
  defaultVolumeName: string;
  polishedTabLabel: string;
  showStoryTab: boolean;
  storyTabLabel: string;
  storyBannerTitle: string;
  storyBannerDesc: string;
  charSectionTitle: string;
  charNamePlaceholder: string;
  charNotesPlaceholder: string;
  glossarySectionTitle: string;
  glossaryPlaceholder: string;
  outlineSectionTitle: string;
  outlinePlaceholder: string;
  plotSectionTitle: string;
  showMinutesTab: boolean;
  editorPlaceholder: string;
}

export const SCENARIO_UI_MAP: Record<ScenarioId, ScenarioUIConfig> = {
  novel: {
    libraryTitle: '我的书库',
    collectionUnit: '书本',
    volumeUnit: '篇',
    itemUnit: '章',
    newVolumeLabel: '新分篇',
    newItemLabel: '新建章节',
    defaultVolumeName: '第一篇 · 正文',
    polishedTabLabel: '完整正文',
    showStoryTab: true,
    storyTabLabel: '人物与剧情',
    storyBannerTitle: '共享人物 / 热词防错与剧情整理',
    storyBannerDesc: '全书所有章节共享此设定表：人物名和专有名词会自动注入 Whisper 语音识别和 Ollama 校对词表。',
    charSectionTitle: '人物设定与同音防错表',
    charNamePlaceholder: '人物姓名 (如: 林渊)',
    charNotesPlaceholder: '身份/性格简注',
    glossarySectionTitle: '世界观 / 地名 / 门派 / 招式热词（逗号或换行分隔）',
    glossaryPlaceholder: '例如：玄天宗、青霜剑、北境荒原、灵脉共振...',
    outlineSectionTitle: '小说框架 / 章节大纲',
    outlinePlaceholder: '在这里记录本章目标、冲突伏笔或整体框架...',
    plotSectionTitle: '实时剧情脉络',
    showMinutesTab: false,
    editorPlaceholder: '点击正文任意位置定位鼠标，新录入的语音或校对文字将从光标处直接转入；可直接修改章节内容并自动保存...'
  },
  meeting: {
    libraryTitle: '会议档案',
    collectionUnit: '项目',
    volumeUnit: '议题组',
    itemUnit: '次会议',
    newVolumeLabel: '新议题组',
    newItemLabel: '新建会议',
    defaultVolumeName: '常规例会',
    polishedTabLabel: '会议全文',
    showStoryTab: false,
    storyTabLabel: '参会词表',
    storyBannerTitle: '',
    storyBannerDesc: '',
    charSectionTitle: '',
    charNamePlaceholder: '',
    charNotesPlaceholder: '',
    glossarySectionTitle: '',
    glossaryPlaceholder: '',
    outlineSectionTitle: '',
    outlinePlaceholder: '',
    plotSectionTitle: '',
    showMinutesTab: true,
    editorPlaceholder: '开始语音记录或粘贴会议转写内容，完成后可切换到上方「会议纪要」一键生成结构化纪要与待办...'
  },
  general: {
    libraryTitle: '速记本',
    collectionUnit: '笔记本',
    volumeUnit: '分类',
    itemUnit: '篇',
    newVolumeLabel: '新分类',
    newItemLabel: '新建笔记',
    defaultVolumeName: '默认分类',
    polishedTabLabel: '完整文稿',
    showStoryTab: false,
    storyTabLabel: '',
    storyBannerTitle: '',
    storyBannerDesc: '',
    charSectionTitle: '',
    charNamePlaceholder: '',
    charNotesPlaceholder: '',
    glossarySectionTitle: '',
    glossaryPlaceholder: '',
    outlineSectionTitle: '',
    outlinePlaceholder: '',
    plotSectionTitle: '',
    showMinutesTab: false,
    editorPlaceholder: '点击正文任意位置定位鼠标，语音或文本校对结果将直接从光标处转入并实时自动保存...'
  },
  interview: {
    libraryTitle: '访谈录',
    collectionUnit: '专题',
    volumeUnit: '栏目',
    itemUnit: '场',
    newVolumeLabel: '新栏目',
    newItemLabel: '新建访谈',
    defaultVolumeName: '人物专访',
    polishedTabLabel: '访谈全文',
    showStoryTab: true,
    storyTabLabel: '嘉宾与术语',
    storyBannerTitle: '嘉宾姓名 / 行业术语防错与要点整理',
    storyBannerDesc: '填写受访嘉宾姓名和行业专有名词，自动注入语音识别和 AI 校对词表，防止嘉宾名写错。',
    charSectionTitle: '嘉宾 / 发言人姓名防错表',
    charNamePlaceholder: '嘉宾姓名 (如: 张明远)',
    charNotesPlaceholder: '头衔/背景简注',
    glossarySectionTitle: '行业术语 / 品牌 / 机构热词（逗号或换行分隔）',
    glossaryPlaceholder: '例如：大模型量化、端侧推理、某某研究院...',
    outlineSectionTitle: '采访提纲 / 核心问题',
    outlinePlaceholder: '记录本次访谈的预设问题和重点方向...',
    plotSectionTitle: '访谈金句与核心要点',
    showMinutesTab: false,
    editorPlaceholder: '边录边转访谈对话，保留自然口语节奏，点击正文任意位置可从光标处插入补充内容...'
  },
  study: {
    libraryTitle: '学习笔记',
    collectionUnit: '课程',
    volumeUnit: '单元',
    itemUnit: '节',
    newVolumeLabel: '新单元',
    newItemLabel: '新建课时',
    defaultVolumeName: '第一单元',
    polishedTabLabel: '笔记全文',
    showStoryTab: true,
    storyTabLabel: '术语与大纲',
    storyBannerTitle: '专业术语防错与知识点提炼',
    storyBannerDesc: '添加课程核心概念、学者人名与专业术语，防止语音转写出现同音错字。',
    charSectionTitle: '学者 / 关键概念防错表',
    charNamePlaceholder: '概念或人名',
    charNotesPlaceholder: '简要解释',
    glossarySectionTitle: '专业术语 / 定理 / 英文缩写热词',
    glossaryPlaceholder: '例如：注意力机制、梯度下降、Transformer...',
    outlineSectionTitle: '课程大纲 / 复习框架',
    outlinePlaceholder: '梳理本课程的章节结构与重点考点...',
    plotSectionTitle: '已提炼的知识点脉络',
    showMinutesTab: false,
    editorPlaceholder: '边听课边实时转写整理笔记，点击正文任意位置可插入补充说明，实时自动保存...'
  },
  todo: {
    libraryTitle: '任务清单',
    collectionUnit: '工作区',
    volumeUnit: '列表',
    itemUnit: '份',
    newVolumeLabel: '新列表',
    newItemLabel: '新建清单',
    defaultVolumeName: '日常待办',
    polishedTabLabel: '完整清单',
    showStoryTab: false,
    storyTabLabel: '',
    storyBannerTitle: '',
    storyBannerDesc: '',
    charSectionTitle: '',
    charNamePlaceholder: '',
    charNotesPlaceholder: '',
    glossarySectionTitle: '',
    glossaryPlaceholder: '',
    outlineSectionTitle: '',
    outlinePlaceholder: '',
    plotSectionTitle: '',
    showMinutesTab: false,
    editorPlaceholder: '口述零散想法或待办事项，AI 会自动整理成 "- [ ] " 清单条目并汇总到这里...'
  },
  custom: {
    libraryTitle: '我的工作区',
    collectionUnit: '项目',
    volumeUnit: '分组',
    itemUnit: '篇',
    newVolumeLabel: '新分组',
    newItemLabel: '新建文稿',
    defaultVolumeName: '默认分组',
    polishedTabLabel: '完整文稿',
    showStoryTab: true,
    storyTabLabel: '热词与大纲',
    storyBannerTitle: '热词防错与要点整理',
    storyBannerDesc: '自定义专有名词热词，自动注入语音识别和 AI 校对。',
    charSectionTitle: '人名 / 实体防错表',
    charNamePlaceholder: '名称',
    charNotesPlaceholder: '说明',
    glossarySectionTitle: '专有名词热词',
    glossaryPlaceholder: '逗号或换行分隔...',
    outlineSectionTitle: '大纲 / 框架',
    outlinePlaceholder: '记录整体结构...',
    plotSectionTitle: '要点脉络',
    showMinutesTab: true,
    editorPlaceholder: '点击正文任意位置定位鼠标，新录入的文字将从光标处直接转入...'
  }
};

export function getScenarioUIConfig(id: ScenarioId): ScenarioUIConfig {
  return SCENARIO_UI_MAP[id] || SCENARIO_UI_MAP.novel;
}

export function createEmptyStoryBible(): StoryBible {
  return {
    glossary: '',
    outline: '',
    characters: [],
    plotEvents: [],
    autoExtract: false
  };
}

export function buildWhisperHotwordPrompt(
  storyBible?: StoryBible,
  chapterCharacterIds?: string[],
  chapterPlaces?: string,
  chapterWorldEntryIds?: string[]
): string {
  const terms: string[] = [];

  const allChars = storyBible?.characters || [];
  const hasChapterChars = Array.isArray(chapterCharacterIds) && chapterCharacterIds.length > 0;
  const targetChars = hasChapterChars
    ? allChars.filter((c) => chapterCharacterIds!.includes(c.id))
    : allChars;

  for (const ch of targetChars) {
    if (ch.name.trim()) terms.push(ch.name.trim());
  }

  // Include chapter-selected world entries (places, factions, items, systems)
  const allWorld = storyBible?.worldEntries || [];
  const hasChapterWorld = Array.isArray(chapterWorldEntryIds) && chapterWorldEntryIds.length > 0;
  const targetWorld = hasChapterWorld
    ? allWorld.filter((w) => chapterWorldEntryIds!.includes(w.id))
    : allWorld.slice(0, 12);
  for (const w of targetWorld) {
    if (w.name.trim() && !terms.includes(w.name.trim())) terms.push(w.name.trim());
  }

  // Prioritize chapter-specific places/terms; fall back to book glossary if chapter places empty
  const rawPlaceStr = (chapterPlaces && chapterPlaces.trim()) || (!hasChapterChars ? storyBible?.glossary || '' : '');
  const extra = rawPlaceStr
    .split(/[\n,，、;；]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  for (const t of extra) {
    if (!terms.includes(t)) terms.push(t);
  }

  if (terms.length === 0) return '';
  return `以下内容涉及人名和专有名词：${terms.slice(0, 36).join('、')}。`;
}

export function buildOllamaGlossaryContext(
  storyBible?: StoryBible,
  chapterCharacterIds?: string[],
  chapterPlaces?: string,
  chapterWorldEntryIds?: string[]
): string {
  const lines: string[] = [];
  const allChars = (storyBible?.characters || []).filter((c) => c.name.trim());
  const hasChapterChars = Array.isArray(chapterCharacterIds) && chapterCharacterIds.length > 0;
  const targetChars = hasChapterChars
    ? allChars.filter((c) => chapterCharacterIds!.includes(c.id))
    : allChars;

  if (targetChars.length > 0) {
    lines.push(hasChapterChars ? '【本章出场人物纠错词表】' : '【人物名纠错词表】');
    for (const c of targetChars) {
      const aliasPart = c.aliases.trim() ? `（常见同音误写：${c.aliases.trim()}）` : '';
      const notePart = c.notes.trim() ? ` - ${c.notes.trim()}` : '';
      lines.push(`- ${c.name.trim()}${aliasPart}${notePart}`);
    }
  }

  const allWorld = (storyBible?.worldEntries || []).filter((w) => w.name.trim());
  const hasChapterWorld = Array.isArray(chapterWorldEntryIds) && chapterWorldEntryIds.length > 0;
  const targetWorld = hasChapterWorld
    ? allWorld.filter((w) => chapterWorldEntryIds!.includes(w.id))
    : allWorld.slice(0, 20);
  if (targetWorld.length > 0) {
    lines.push(hasChapterWorld ? '【本章世界设定词表】' : '【世界设定词表】');
    for (const w of targetWorld) {
      const aliasPart = w.aliases?.trim() ? `（同音误写：${w.aliases.trim()}）` : '';
      const descPart = w.description.trim() ? ` - ${w.description.trim()}` : '';
      lines.push(`- ${w.name.trim()}${aliasPart}${descPart}`);
    }
  }

  const chapterPlaceList = (chapterPlaces || '')
    .split(/[\n,，、;；]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (chapterPlaceList.length > 0) {
    lines.push(`【本章地名与场景词】：${chapterPlaceList.join('、')}`);
  } else if (!hasChapterChars) {
    const extraTerms = (storyBible?.glossary || '')
      .split(/[\n,，、;；]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (extraTerms.length > 0) {
      lines.push(`【专有名词与地名】：${extraTerms.join('、')}`);
    }
  }

  return lines.join('\n');
}
