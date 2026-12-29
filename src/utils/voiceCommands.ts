import type { VoiceCommandIntent } from '../../electron/types';

export const DEFAULT_WAKE_WORD = '魔法小灵';

const DEFAULT_BUILTIN_ALIASES = [
  '魔法小笔',
  '魔发小灵',
  '墨法小灵',
  '魔法晓灵',
  '魔法小玲',
  '魔法小铃',
  '魔法小林',
  '魔法小菱',
  '魔法晓笔'
];

export function getEffectiveWakeWord(raw?: string): string {
  const clean = (raw || '').trim();
  return clean.length >= 4 ? clean : DEFAULT_WAKE_WORD;
}

export function getVoiceCommandGuide(wakeWord?: string): Array<{ phrase: string; desc: string }> {
  const w = getEffectiveWakeWord(wakeWord);
  return [
    { phrase: `${w}，从头朗读 / 从第二段开始读`, desc: '按段落起点精准朗读听校' },
    { phrase: `${w}，从倒数第二段开始读 / 读最后一段`, desc: '从末尾倒数指定段落开始朗读' },
    { phrase: `${w}，朗读后500字 / 暂停 / 读快一点 / 停止朗读`, desc: '朗读起点、暂停继续与倍速控制' },
    { phrase: `${w}，上一章 / 下一章 / 跳到第12章 / 改名叫…`, desc: '章节快速翻页、直达与口述改名' },
    { phrase: `${w}，看人物和剧情 / 回到正文 / 打开便签 / 体检`, desc: '切换视图或一键呼出工具面板' },
    { phrase: `${w}，看看上一章结尾 / 收起侧栏 / 字调大一点`, desc: '展开承接条、收放侧栏与调字号字体' },
    { phrase: `${w}，写了多少字 / 立即备份全书 / 切到会议模式`, desc: '语音播报字数、立即备份与切换场景' },
    { phrase: `${w}，撤销 / 合并上一段 / 一键排版`, desc: '口述纠错、合并断句与自动排版' },
    { phrase: `${w}，记便签 + 内容`, desc: '把伏笔或灵感直接记入便签，不污染正文' },
    { phrase: `${w}，全书搜一下 + 关键词`, desc: '弹出全书剧情检索并自动定位前文' },
    { phrase: `${w}，放点雨声 / 夜风 / 溪流 / 关白噪音`, desc: '语音控制离线氛围白噪音' },
    { phrase: `${w}，换护眼绿 / 深色主题 / 专注模式`, desc: '切换 8 套护眼主题与沉浸模式' },
    { phrase: `${w}，开25分钟冲刺 / 存快照叫大战前`, desc: '启动码字番茄冲刺或保存章节快照' },
    { phrase: `${w}，整理本章角色和剧情 / 标成定稿`, desc: '触发 AI 设定整理或切换章节状态' },
    { phrase: `${w}，开始录音 / 继续录音 / 暂停 / 停止录音`, desc: '全语音控制录音启停与恢复' },
    { phrase: `${w}，关闭语音控制（或 退下 / 休眠）`, desc: '关闭待命监听并释放麦克风' }
  ];
}

function charMismatchCount(a: string, b: string): number {
  if (a.length !== b.length) return 99;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diff++;
  }
  return diff;
}

/**
 * Extracts the command body after the custom wake word (>= 4 chars).
 * 3-layer tolerance:
 * 1. Exact match on custom wake word
 * 2. Exact match on AI-generated homophone aliases
 * 3. Automatic 1-char fuzzy match (for >= 4-char wake words, e.g. 3/4 chars identical)
 */
export function extractMagicCommandBody(
  rawText: string,
  customWakeWord?: string,
  customAliases?: string[]
): string | null {
  const wake = getEffectiveWakeWord(customWakeWord);
  const stripped = rawText.replace(/^[，,。.\s“"「]+/, '').trim();
  if (!stripped) return null;

  const candidates = [wake, ...(customAliases || [])];
  if (wake === DEFAULT_WAKE_WORD) {
    candidates.push(...DEFAULT_BUILTIN_ALIASES);
  }

  for (const cand of candidates) {
    if (!cand) continue;
    if (stripped.startsWith(cand)) {
      const rest = stripped
        .slice(cand.length)
        .replace(/^[，,、。.\s:：!！]+/, '')
        .replace(/[。！？!?,，.\s]+$/g, '')
        .trim();
      return rest || null;
    }
  }

  if (wake.length >= 4 && stripped.length > wake.length) {
    const prefix = stripped.slice(0, wake.length);
    if (charMismatchCount(prefix, wake) <= 1) {
      const rest = stripped
        .slice(wake.length)
        .replace(/^[，,、。.\s:：!！]+/, '')
        .replace(/[。！？!?,，.\s]+$/g, '')
        .trim();
      return rest || null;
    }
  }

  return null;
}

/**
 * Parse Arabic digits or Chinese numerals (e.g. "两", "二", "十二", "二十五", "五百", "500")
 */
export function parseCnOrArabicInt(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = parseInt(s, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  const digitMap: Record<string, number> = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    俩: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9
  };
  const unitMap: Record<string, number> = {
    十: 10,
    百: 100,
    千: 1000
  };

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const ch of s) {
    if (ch in digitMap) {
      current = digitMap[ch];
      matchedAny = true;
    } else if (ch in unitMap) {
      const unit = unitMap[ch];
      total += (current === 0 ? 1 : current) * unit;
      current = 0;
      matchedAny = true;
    } else {
      return null;
    }
  }
  if (!matchedAny) return null;
  const res = total + current;
  return res > 0 ? res : null;
}

const NUM_TOKEN = '([0-9零〇一二两俩三四五六七八九十百千]+)';

/**
 * Layer 1: Fast zero-latency deterministic parser for common Magic XiaoLing utterances.
 * If this returns null, the caller falls back to Layer 2 (Local AI intent parser).
 */
export function parseVoiceCommandFast(body: string): VoiceCommandIntent | null {
  const clean = body.trim();
  if (!clean) return null;

  // 1. Foreshadow / inspiration note
  const noteMatch = clean.match(/^(?:记便签|记个便签|记录便签|记伏笔|记灵感|便签)[，,、:：\s]*(.+)$/);
  if (noteMatch && noteMatch[1].trim()) {
    return { type: 'add_foreshadow', label: '记入伏笔便签', content: noteMatch[1].trim() };
  }

  // 2. Full-book search
  const searchMatch = clean.match(
    /^(?:帮我)?(?:全书搜一下|全书搜索|全书查一下|搜一下全书|查一下全书|全书找一下|查前文)[，,、:：\s]*(.+)$/
  );
  if (searchMatch && searchMatch[1].trim()) {
    const query = searchMatch[1].replace(/(?:的地方|在哪|在哪里|的内容)$/, '').trim();
    if (query) return { type: 'search_book', label: `全书检索：${query}`, query };
  }

  // 3. Add chapter place
  const placeMatch = clean.match(
    /^(?:给)?(?:本章|这一章)?(?:地名|场景词)?(?:加上|添加|加个)(?:地名|场景词)?[，,、:：\s]*(.+)$/
  );
  if (placeMatch && placeMatch[1].trim() && clean.includes('地名')) {
    return {
      type: 'add_chapter_place',
      label: `添加本章地名：${placeMatch[1].trim()}`,
      place: placeMatch[1].trim()
    };
  }

  // 4. TTS pause / resume / rate / stop
  if (/^(?:停止朗读|关闭朗读|别读了|停读|结束朗读)$/.test(clean)) {
    return { type: 'stop_tts', label: '停止朗读' };
  }
  if (/^(?:暂停朗读|先别读|朗读暂停)$/.test(clean)) {
    return { type: 'pause_tts', label: '暂停朗读' };
  }
  if (/^(?:继续朗读|接着读|继续读)$/.test(clean)) {
    return { type: 'resume_tts', label: '继续朗读' };
  }
  if (/(?:读快一点|语速快一点|加快语速|朗读加速)/.test(clean)) {
    return { type: 'tts_rate', action: 'faster', label: '加快朗读语速' };
  }
  if (/(?:读慢一点|语速慢一点|放慢语速|朗读减速)/.test(clean)) {
    return { type: 'tts_rate', action: 'slower', label: '放慢朗读语速' };
  }
  if (/(?:正常语速|恢复语速|默认语速)/.test(clean)) {
    return { type: 'tts_rate', action: 'normal', label: '恢复正常朗读语速' };
  }

  // 5. Flexible TTS start-point commands
  if (/(?:朗读|读一下|读下|给我读|念一下|念下)/.test(clean)) {
    // 5a. Last N chars: "朗读后500字" / "读最后三百字"
    const lastCharsRe = new RegExp(`(?:后|最后|末尾|结尾)${NUM_TOKEN}\\s*个?字`);
    const lc = clean.match(lastCharsRe);
    if (lc) {
      const n = parseCnOrArabicInt(lc[1]);
      if (n) {
        return { type: 'start_tts', mode: 'last_chars', value: n, label: `朗读最后 ${n} 字` };
      }
    }

    // 5b. Last N paragraphs: "从倒数第二段开始给我读下" / "倒数第3段读"
    const lastParaRe = new RegExp(`倒数第?${NUM_TOKEN}\\s*段`);
    const lp = clean.match(lastParaRe);
    if (lp) {
      const n = parseCnOrArabicInt(lp[1]);
      if (n) {
        return {
          type: 'start_tts',
          mode: 'from_last_paragraph',
          value: n,
          label: `从倒数第 ${n} 段开始朗读`
        };
      }
    }

    // 5c. "朗读最后一段" / "读最后一段"
    if (/最后一段|结尾那段|末尾那段/.test(clean)) {
      return { type: 'start_tts', mode: 'from_last_paragraph', value: 1, label: '朗读最后一段' };
    }

    // 5d. From Nth paragraph: "从第二段开始给我读下" / "从第5段朗读"
    const fromParaRe = new RegExp(`第${NUM_TOKEN}\\s*段`);
    const fp = clean.match(fromParaRe);
    if (fp) {
      const n = parseCnOrArabicInt(fp[1]);
      if (n) {
        return {
          type: 'start_tts',
          mode: 'from_paragraph',
          value: n,
          label: `从第 ${n} 段开始朗读`
        };
      }
    }

    // 5e. From beginning: "从头朗读" / "全文朗读" / "朗读"
    if (/从头|全文|全部|开始朗读|朗读|读一下|读下/.test(clean)) {
      return { type: 'start_tts', mode: 'full', label: '从头朗读正文' };
    }
  }

  // 6. Recording & voice-control lifecycle
  if (/^(?:关闭语音控制|关闭魔法小灵|关闭语音指令|退下|休眠|退出语音控制)$/.test(clean)) {
    return { type: 'disable_voice_control', label: '关闭魔法小灵语音控制' };
  }
  if (/^(?:开始录音|打开录音|开始写作|开始口述|开始录)$/.test(clean)) {
    return { type: 'start_recording', label: '开始语音录入' };
  }
  if (/^(?:继续录音|恢复录音|继续写|继续口述|继续录|恢复)$/.test(clean)) {
    return { type: 'resume_recording', label: '继续语音录入' };
  }
  if (/^(?:暂停录音|暂停|先停一下)$/.test(clean)) {
    return { type: 'pause_recording', label: '暂停录音' };
  }
  if (/^(?:停止录音|结束录音|停止|结束)$/.test(clean)) {
    return { type: 'stop_recording', label: '停止录音' };
  }
  if (/^(?:撤销|撤销上一段|删掉上一段|删除上一段|删掉刚才那段|重说|重新说)$/.test(clean)) {
    return { type: 'undo_last_segment', label: '撤销上一段' };
  }
  if (/^(?:合并上一段|合并刚才两段|合并重校)$/.test(clean)) {
    return { type: 'merge_last_two', label: '合并上一段并重校' };
  }
  if (/^(?:换行|另起一段|新段落|空一行)$/.test(clean)) {
    return { type: 'insert_newline', label: '插入换行' };
  }
  if (/^(?:一键排版|排版|整理排版)$/.test(clean)) {
    return { type: 'one_click_format', label: '一键正文排版' };
  }
  if (/^(?:新建章节|下一章|开新一章|新章)$/.test(clean)) {
    return { type: 'new_chapter', label: '新建下一章' };
  }
  if (/^(?:专注模式|进入专注|开启专注)$/.test(clean)) {
    return { type: 'enter_zen', label: '进入专注模式' };
  }
  if (/^(?:退出专注|关闭专注|退出专注模式)$/.test(clean)) {
    return { type: 'exit_zen', label: '退出专注模式' };
  }
  if (/^(?:保存|立即保存|存一下)$/.test(clean)) {
    return { type: 'save_now', label: '立即保存章节' };
  }

  // 7. Ambient white noise
  if (/(?:关掉|关闭|停止).*?(?:白噪音|雨声|风声|夜风|溪流)/.test(clean)) {
    return { type: 'set_ambient', kind: 'off', label: '关闭白噪音' };
  }
  if (/雨声/.test(clean)) return { type: 'set_ambient', kind: 'rain', label: '开启雨声白噪音' };
  if (/夜风|风声/.test(clean)) return { type: 'set_ambient', kind: 'wind', label: '开启夜风白噪音' };
  if (/溪流|水声/.test(clean)) return { type: 'set_ambient', kind: 'stream', label: '开启溪流白噪音' };

  // 8. Sprint timer
  const sprintRe = new RegExp(`(?:开|开启|来个|启动).*?${NUM_TOKEN}\\s*分钟.*?(?:冲刺|番茄|码字)`);
  const sp = clean.match(sprintRe);
  if (sp) {
    const mins = parseCnOrArabicInt(sp[1]);
    if (mins) {
      return {
        type: 'start_sprint',
        minutes: Math.max(5, Math.min(120, mins)),
        label: `开启 ${mins} 分钟码字冲刺`
      };
    }
  }

  // 9. Snapshot
  const snapMatch = clean.match(/^(?:帮我)?(?:存个?|保存)?快照(?:叫|备注|名字叫)?[，,、:：\s]*(.*)$/);
  if (snapMatch && clean.includes('快照')) {
    const note = snapMatch[1].trim() || '语音快照';
    return { type: 'create_snapshot', note, label: `保存快照：${note}` };
  }

  // 10. Chapter status
  if (/(?:标成|标记为?|设为)?定稿/.test(clean)) {
    return { type: 'set_chapter_status', status: 'final', label: '标记本章为定稿' };
  }
  if (/(?:标成|标记为?|设为)?待修/.test(clean)) {
    return { type: 'set_chapter_status', status: 'revising', label: '标记本章为待修' };
  }
  if (/(?:标成|标记为?|设为)?草稿/.test(clean)) {
    return { type: 'set_chapter_status', status: 'draft', label: '标记本章为草稿' };
  }

  // 11. Extract chapter story
  if (/整理.*?(?:角色|人物|剧情)/.test(clean)) {
    return { type: 'extract_story', label: 'AI 整理本章角色与剧情' };
  }

  // 12. Theme quick switch
  if (/灵笔幻夜|灵笔深色/.test(clean)) return { type: 'set_theme', theme: 'lingbi-dark', label: '切换到灵笔幻夜主题' };
  if (/灵笔流光|灵笔浅色|灵笔主题/.test(clean)) return { type: 'set_theme', theme: 'lingbi-light', label: '切换到灵笔流光主题' };
  if (/深色|暗黑|夜间/.test(clean)) return { type: 'set_theme', theme: 'obsidian', label: '切换到暗夜深色主题' };
  if (/护眼绿|松烟绿|浅绿/.test(clean)) return { type: 'set_theme', theme: 'sage', label: '切换到护眼浅绿主题' };
  if (/森林/.test(clean)) return { type: 'set_theme', theme: 'forest', label: '切换到森林深绿主题' };
  if (/暖棕|琥珀|暖色/.test(clean)) return { type: 'set_theme', theme: 'amber', label: '切换到暖棕琥珀主题' };
  if (/浅粉|玫瑰|樱粉/.test(clean)) return { type: 'set_theme', theme: 'rose', label: '切换到柔粉主题' };
  if (/纯白|云白|浅色|白天/.test(clean)) return { type: 'set_theme', theme: 'cloud', label: '切换到云白主题' };

  // 13. Chapter navigation & rename
  if (/^(?:切到?|回到?|打开)?上一章$/.test(clean)) {
    return { type: 'prev_chapter', label: '切到上一章' };
  }
  if (/^(?:切到?|去|打开)下一章$/.test(clean)) {
    return { type: 'next_chapter', label: '切到下一章' };
  }
  const jumpRe = new RegExp(`^(?:跳转?|切到?|打开|去)第?${NUM_TOKEN}\\s*章$`);
  const jm = clean.match(jumpRe);
  if (jm) {
    const no = parseCnOrArabicInt(jm[1]);
    if (no) {
      return { type: 'jump_chapter', query: `第${no}章`, chapterNo: no, label: `跳转到第 ${no} 章` };
    }
  }
  const renameMatch = clean.match(
    /^(?:把)?(?:这章|本章|这一章)?(?:改名叫|重命名为|标题改成|标题改为|改名为)[，,、:：\s]*(.+)$/
  );
  if (renameMatch && renameMatch[1].trim()) {
    const title = renameMatch[1].trim();
    return { type: 'rename_chapter', title, label: `章节改名为：${title}` };
  }

  // 14. View tabs, tools, prev-tail, sidebar
  if (/(?:打开|切到?|看)(?:人物|角色|剧情|设定)/.test(clean)) {
    return { type: 'switch_view', view: 'story', label: '切换到人物与剧情' };
  }
  if (/(?:回到|切回|看)(?:正文|完整正文)/.test(clean)) {
    return { type: 'switch_view', view: 'polished', label: '回到完整正文' };
  }
  if (/(?:看|切到?)(?:纯原文|原文)/.test(clean)) {
    return { type: 'switch_view', view: 'raw', label: '切换到纯原文' };
  }
  if (/(?:打开|看)(?:伏笔|灵感)?便签/.test(clean)) {
    return { type: 'open_tool', tool: 'foreshadow', label: '打开伏笔便签' };
  }
  if (/(?:打开|做个?)?(?:文稿)?体检/.test(clean)) {
    return { type: 'open_tool', tool: 'checkup', label: '打开文稿体检' };
  }
  if (/(?:打开|看)(?:章节)?时光机/.test(clean)) {
    return { type: 'open_tool', tool: 'snapshots', label: '打开章节时光机' };
  }
  if (/(?:打开|看)(?:码字)?日历/.test(clean)) {
    return { type: 'open_tool', tool: 'calendar', label: '打开码字日历' };
  }
  if (/上一章(?:结尾|末尾)/.test(clean)) {
    return { type: 'toggle_prev_tail', label: '查看上一章末尾' };
  }
  if (/(?:收起|隐藏|关闭)侧边?栏/.test(clean)) {
    return { type: 'toggle_sidebar', collapsed: true, label: '收起左侧书库栏' };
  }
  if (/(?:展开|打开|显示)侧边?栏/.test(clean)) {
    return { type: 'toggle_sidebar', collapsed: false, label: '展开左侧书库栏' };
  }

  // 15. Font & size
  if (/(?:换成?|切到?)宋体/.test(clean)) return { type: 'editor_font', font: 'serif', label: '切换为书卷宋体' };
  if (/(?:换成?|切到?)黑体/.test(clean)) return { type: 'editor_font', font: 'sans', label: '切换为现代黑体' };
  if (/字(?:号|体)?(?:调大|放大|大一点)/.test(clean)) {
    return { type: 'editor_size', action: 'larger', label: '调大正文字号' };
  }
  if (/字(?:号|体)?(?:调小|缩小|小一点)/.test(clean)) {
    return { type: 'editor_size', action: 'smaller', label: '调小正文字号' };
  }

  // 16. Word count report & instant backup
  if (/(?:写了多少字|多少字了|字数统计|报一下字数)/.test(clean)) {
    return { type: 'report_words', label: '播报字数统计' };
  }
  if (/(?:立即|马上)?备份(?:全书|一下)?/.test(clean)) {
    return { type: 'backup_now', label: '立即备份全书' };
  }

  // 17. Scenario switch
  if (/(?:切到?|进入)写作模式/.test(clean)) return { type: 'switch_scenario', scenario: 'novel', label: '切到写作模式' };
  if (/(?:切到?|进入)会议模式/.test(clean)) return { type: 'switch_scenario', scenario: 'meeting', label: '切到会议模式' };
  if (/(?:切到?|进入)速记模式/.test(clean)) return { type: 'switch_scenario', scenario: 'general', label: '切到速记模式' };
  if (/(?:切到?|进入)访谈模式/.test(clean)) return { type: 'switch_scenario', scenario: 'interview', label: '切到访谈模式' };
  if (/(?:切到?|进入)学习模式/.test(clean)) return { type: 'switch_scenario', scenario: 'study', label: '切到学习模式' };
  if (/(?:切到?|进入)待办模式/.test(clean)) return { type: 'switch_scenario', scenario: 'todo', label: '切到待办模式' };

  return null;
}
