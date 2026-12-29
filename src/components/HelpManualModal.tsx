import React, { useEffect, useState } from 'react';
import { BookOpen, HelpCircle, Keyboard, Mic, ShieldCheck, Sparkles, X } from 'lucide-react';
import { resolveShortcuts, SHORTCUT_ITEMS, type ShortcutMap } from '../utils/shortcuts';
import { getEffectiveWakeWord, getVoiceCommandGuide } from '../utils/voiceCommands';

interface HelpManualModalProps {
  open: boolean;
  shortcuts?: Partial<ShortcutMap>;
  wakeWord?: string;
  onClose: () => void;
}

type HelpTab = 'voice' | 'shortcuts' | 'writing' | 'setup';

export const HelpManualModal: React.FC<HelpManualModalProps> = ({
  open,
  shortcuts,
  wakeWord,
  onClose
}) => {
  const [tab, setTab] = useState<HelpTab>('voice');
  const activeShortcuts = resolveShortcuts(shortcuts);
  const effectiveWake = getEffectiveWakeWord(wakeWord);
  const voiceGuide = getVoiceCommandGuide(wakeWord);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card settings-modal help-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <HelpCircle size={16} />
            <span>灵笔使用说明书</span>
          </div>
          <button className="icon-btn-sm" onClick={onClose} title="关闭 (Esc)">
            <X size={16} />
          </button>
        </div>

        <div className="settings-tabs">
          <button className={tab === 'voice' ? 'active' : ''} onClick={() => setTab('voice')}>
            <Mic size={13} /> {effectiveWake}语音口令
          </button>
          <button className={tab === 'shortcuts' ? 'active' : ''} onClick={() => setTab('shortcuts')}>
            <Keyboard size={13} /> 快捷键与防断句
          </button>
          <button className={tab === 'writing' ? 'active' : ''} onClick={() => setTab('writing')}>
            <BookOpen size={13} /> 百万字长篇工作流
          </button>
          <button className={tab === 'setup' ? 'active' : ''} onClick={() => setTab('setup')}>
            <ShieldCheck size={13} /> 首次配置与防丢稿
          </button>
        </div>

        <div className="modal-body settings-body">
          {tab === 'voice' && (
            <div className="settings-stack">
              <div className="paths-box">
                <div className="card-title">
                  <Sparkles size={13} /> 唤醒规则（防小说剧情误触）
                </div>
                <div className="field-hint">
                  先点击顶部 <strong>「语音控制」</strong> 开启 <strong>「{effectiveWake}待命」</strong>；开启后无论是否在录写正文，只要以 <strong>「{effectiveWake}」</strong> 开头即可语音操控全部功能，绝不写入正文、绝不触发 AI 润色。可在「设置 → 切段与路径」自定义任意 ≥4 字的唤醒词（自动 AI 同音容错）。喊 <strong>「{effectiveWake}，关闭语音控制」</strong> 或再点一次顶栏按钮即可关闭。
                </div>
              </div>

              <div className="paths-box">
                <div className="card-title">完整语音指令速查表（支持中文数字与自然口语）</div>
                <div className="voice-cmd-grid">
                  {voiceGuide.map((item) => (
                    <div key={item.phrase} className="voice-cmd-row">
                      <code>{item.phrase}</code>
                      <span className="muted">{item.desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="settings-stack">
              <div className="paths-box">
                <div className="card-title">全局快捷键（可在「设置 → 切段与路径」中自定义修改）</div>
                <div className="voice-cmd-grid">
                  {SHORTCUT_ITEMS.map((item) => (
                    <div key={item.id} className="voice-cmd-row">
                      <code>{activeShortcuts[item.id] || '未设置'}</code>
                      <span className="muted">
                        {item.label}（{item.desc}）
                      </span>
                    </div>
                  ))}
                  <div className="voice-cmd-row">
                    <code>Ctrl + Enter</code>
                    <span className="muted">发送右侧输入框文本进行 AI 校对并写入正文</span>
                  </div>
                  <div className="voice-cmd-row">
                    <code>Ctrl + F</code>
                    <span className="muted">当前章查找与替换（支持一键全书替换）</span>
                  </div>
                </div>
              </div>

              <div className="paths-box">
                <div className="card-title">三层防断句与大音频导入</div>
                <div className="field-hint">
                  • <strong>找气口切段</strong>：连续说话达到切片上限时，多等最多 5 秒寻找 180ms 换气空隙再切，避免劈词。<br />
                  • <strong>实时防断句（默认）</strong>：未说完的半句话先虚线暂存，等下一句拼完整再校对。<br />
                  • <strong>停录整段校对</strong>：点右侧顶部胶囊可切换，边录边出原文，停录后一次性整段校对。<br />
                  • <strong>单段补救</strong>：点右侧卡片上的合并图标，一键把拆碎的两段拼回重校并替换正文。<br />
                  • <strong>大音频切片</strong>：导入 30 分钟~2 小时大音频时，自动按每 25~45 秒找静音气口切片，边转边出字。
                </div>
              </div>
            </div>
          )}

          {tab === 'writing' && (
            <div className="settings-stack">
              <div className="paths-box">
                <div className="card-title">百章书库与防吃书体系</div>
                <div className="field-hint">
                  • <strong>左侧书库</strong>：支持搜章名、卷折叠、卷字数统计、章节状态小圆点（灰草稿/橙待修/绿定稿）、上下调序、一键顺延重排章号、整书导出 TXT / Word（.doc）。<br />
                  • <strong>本章语音防错焦点</strong>：在「人物与剧情」页只勾选本章出场角色与世界词条（地点/势力/物品/体系），大长篇绝不串音。<br />
                  • <strong>角色档案</strong>：区分主角（★置顶）/ 重要配角 / 配角，记录与主角关系、性格与各章事迹；写完重要章手动点「AI 整理本章角色与剧情」增量沉淀。<br />
                  • <strong>承接上一章末尾</strong>：正文标题下方可折叠预览上一章最后 280 字，顺着情绪直接往下写。
                </div>
              </div>

              <div className="paths-box">
                <div className="card-title">改稿、体检与专注工具</div>
                <div className="field-hint">
                  • <strong>一键排版</strong>：段首空两格、半行段间距、自动修中文弯引号与省略号，支持一键撤销。<br />
                  • <strong>文稿体检</strong>：一键扫描自定义敏感词、漏配对的未闭合引号、高频口癖词与超长句。<br />
                  • <strong>章节时光机</strong>：大改前存快照，支持红绿差异对比（Diff）一键回退。<br />
                  • <strong>拆章 / 合章</strong>：顶栏「…」菜单支持从光标处拆分为下一章、或合并到上一章。<br />
                  • <strong>专注氛围</strong>：顶栏雨滴图标开启离线白噪音（录音自动静音避让）；底部支持码字冲刺与 12 周热力图日历。
                </div>
              </div>
            </div>
          )}

          {tab === 'setup' && (
            <div className="settings-stack">
              <div className="paths-box">
                <div className="card-title">换新电脑（如小米 Pro 15）3 分钟配置</div>
                <div className="field-hint">
                  1. 进入 <strong>设置 → 语音识别与模型</strong>，选国内镜像下载 <strong>Whisper Small (Q5_1，约 190MB)</strong>。<br />
                  2. 进入 <strong>设置 → AI 校对与提示词</strong>，选本地 Ollama 或内置 GGUF 模型，点 <strong>「测试 AI 校对」</strong> 确认通路。<br />
                  3. 按需在左下角调色板切换 <strong>灵笔流光（浅）/ 灵笔幻夜（深）</strong> 等 8 套主题。
                </div>
              </div>

              <div className="paths-box">
                <div className="card-title">百万字防丢稿三重保险</div>
                <div className="field-hint">
                  • <strong>原子写入</strong>：每次保存均先写临时文件再原子替换，突发断电绝不损坏章节。<br />
                  • <strong>每日自动备份</strong>：关闭软件自动按日期备份全部书本（保留 14 天），可在设置里指定到网盘同步盘。<br />
                  • <strong>整书备份包迁移（.vsbook.json）</strong>：左侧书库顶部点「导出/导入备份包」，把整本书的章节、角色、世界词条与伏笔一键迁移到新电脑。
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            我知道了
          </button>
        </div>
      </div>
    </div>
  );
};
