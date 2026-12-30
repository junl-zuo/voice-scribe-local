import React, { useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookMarked,
  Briefcase,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Download,
  Feather,
  FilePlus2,
  FileText,
  FolderPlus,
  GraduationCap,
  HelpCircle,
  ListOrdered,
  Mic,
  NotebookPen,
  Palette,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  X
} from 'lucide-react';
import type { BookProject, ChapterStatus, ScenarioId, SessionSummary } from '../../electron/types';
import { getScenarioUIConfig } from '../presets';
import { LingDuSyncModal } from './LingDuSyncModal';
import lingbiIcon from '../assets/lingbi-icon.png';
import { THEME_OPTIONS, type AppTheme } from '../themes';

function formatWordCount(count: number): string {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}万`;
  return String(count);
}

const STATUS_META: Record<ChapterStatus, { label: string; next: ChapterStatus }> = {
  draft: { label: '草稿（点击切换为待修）', next: 'revising' },
  revising: { label: '待修（点击切换为定稿）', next: 'final' },
  final: { label: '定稿（点击切换为草稿）', next: 'draft' }
};

interface LibrarySidebarProps {
  scenarioId: ScenarioId;
  onSelectScenario: (id: ScenarioId) => void;
  books: BookProject[];
  activeBook: BookProject | null;
  bookChapters: SessionSummary[];
  activeSessionId: string;
  onSelectBook: (bookId: string) => void;
  onCreateBook: (name: string) => void;
  onRenameBook: (bookId: string, name: string) => void;
  onDeleteBook: (bookId: string) => void;
  onCreateVolume: (name: string) => void;
  onRenameVolume: (volumeId: string, name: string) => void;
  onDeleteVolume: (volumeId: string) => void;
  onSelectChapter: (sessionId: string) => void;
  onCreateChapter: (volumeId: string) => void;
  onRenameChapter: (sessionId: string, newTitle: string) => void;
  onDeleteChapter: (sessionId: string) => void;
  onCycleChapterStatus: (sessionId: string, nextStatus: ChapterStatus) => void;
  onMoveChapter: (volumeId: string, sessionId: string, direction: 'up' | 'down') => void;
  onRenumberChapters: () => void;
  onExportWholeBook: (format: 'txt' | 'md' | 'doc') => void;
  onExportBookBackup: () => void;
  onImportBookBackup: () => void;
  onOpenBookSearch: () => void;
  onCollapseSidebar: () => void;
  theme: AppTheme;
  onSelectTheme: (theme: AppTheme) => void;
  canRecord: boolean;
  aiReady: boolean;
  activeAiLabel: string;
  dailyGoal?: number;
  onOpenSettings: (tab: 'ai' | 'whisper' | 'advanced') => void;
  onOpenHelp: () => void;
}

const SCENARIO_NAV: Array<{
  id: ScenarioId;
  label: string;
  icon: React.ComponentType<{ size?: number | string }>;
}> = [
  { id: 'novel', label: '写作', icon: Feather },
  { id: 'meeting', label: '会议', icon: Briefcase },
  { id: 'general', label: '速记', icon: NotebookPen },
  { id: 'interview', label: '访谈', icon: Mic },
  { id: 'study', label: '学习', icon: GraduationCap },
  { id: 'todo', label: '待办', icon: CheckSquare }
];

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({
  scenarioId,
  onSelectScenario,
  books,
  activeBook,
  bookChapters,
  activeSessionId,
  onSelectBook,
  onCreateBook,
  onRenameBook,
  onDeleteBook,
  onCreateVolume,
  onRenameVolume,
  onDeleteVolume,
  onSelectChapter,
  onCreateChapter,
  onRenameChapter,
  onDeleteChapter,
  onCycleChapterStatus,
  onMoveChapter,
  onRenumberChapters,
  onExportWholeBook,
  onExportBookBackup,
  onImportBookBackup,
  onOpenBookSearch,
  onCollapseSidebar,
  theme,
  onSelectTheme,
  canRecord,
  aiReady,
  activeAiLabel,
  dailyGoal = 3000,
  onOpenSettings,
  onOpenHelp
}) => {
  const [lingDuSyncOpen, setLingDuSyncOpen] = useState(false);
  const [bookInputMode, setBookInputMode] = useState<'none' | 'create' | 'rename'>('none');
  const [bookNameDraft, setBookNameDraft] = useState('');

  const [creatingVolume, setCreatingVolume] = useState(false);
  const [newVolumeDraft, setNewVolumeDraft] = useState('');
  const [editingVolumeId, setEditingVolumeId] = useState<string | null>(null);
  const [volumeNameDraft, setVolumeNameDraft] = useState('');
  const [collapsedVolumes, setCollapsedVolumes] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('voicescribe_collapsed_vols_v1');
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      // ignore
    }
    return {};
  });

  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterTitleDraft, setChapterTitleDraft] = useState('');
  const [chapterQuery, setChapterQuery] = useState('');
  const [scenarioMenuOpen, setScenarioMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  const ui = getScenarioUIConfig(scenarioId);
  const currentScenarioNav =
    SCENARIO_NAV.find((item) => item.id === scenarioId) || SCENARIO_NAV[0];
  const CurrentScenarioIcon = currentScenarioNav.icon;
  const volumes = activeBook?.volumes || [];
  const defaultVolumeId = volumes[0]?.id || 'vol_default';
  const totalBookChars = bookChapters.reduce((sum, ch) => sum + (ch.charCount || 0), 0);
  const finalChapters = bookChapters.filter((ch) => ch.chapterStatus === 'final');
  const finalChars = finalChapters.reduce((sum, ch) => sum + (ch.charCount || 0), 0);
  const stockDays = dailyGoal > 0 ? Math.floor(finalChars / dailyGoal) : 0;

  const handleConfirmBookInput = () => {
    const clean = bookNameDraft.trim();
    if (!clean) return;
    if (bookInputMode === 'create') {
      onCreateBook(clean);
    } else if (bookInputMode === 'rename' && activeBook) {
      onRenameBook(activeBook.id, clean);
    }
    setBookInputMode('none');
    setBookNameDraft('');
  };

  const handleConfirmCreateVolume = () => {
    const clean = newVolumeDraft.trim();
    if (clean) {
      onCreateVolume(clean);
    }
    setCreatingVolume(false);
    setNewVolumeDraft('');
  };

  const handleConfirmRenameVolume = () => {
    if (!editingVolumeId) return;
    const clean = volumeNameDraft.trim();
    if (clean) {
      onRenameVolume(editingVolumeId, clean);
    }
    setEditingVolumeId(null);
    setVolumeNameDraft('');
  };

  const handleConfirmChapterRename = () => {
    if (!editingChapterId) return;
    const clean = chapterTitleDraft.trim();
    if (clean) {
      onRenameChapter(editingChapterId, clean);
    }
    setEditingChapterId(null);
    setChapterTitleDraft('');
  };

  const toggleVolume = (volId: string) => {
    setCollapsedVolumes((prev) => {
      const next = { ...prev, [volId]: !prev[volId] };
      try {
        window.localStorage.setItem('voicescribe_collapsed_vols_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const allCollapsed = volumes.length > 0 && volumes.every((v) => collapsedVolumes[v.id]);
  const handleToggleAllVolumes = () => {
    const nextState: Record<string, boolean> = {};
    for (const v of volumes) {
      nextState[v.id] = !allCollapsed;
    }
    setCollapsedVolumes(nextState);
    try {
      window.localStorage.setItem('voicescribe_collapsed_vols_v1', JSON.stringify(nextState));
    } catch {
      // ignore
    }
  };

  return (
    <aside className="nav-sidebar">
      {/* Top Brand Row */}
      <div className="nav-brand-row">
        <div className="nav-brand">
          <img src={lingbiIcon} alt="灵笔" className="nav-brand-logo" />
          <span className="nav-brand-title">灵笔</span>
        </div>
        <button
          className="nav-icon-btn"
          onClick={onCollapseSidebar}
          title="收起侧栏"
        >
          <PanelLeftClose size={15} />
        </button>
      </div>

      {/* Book / Workspace Selector */}
      <div className="nav-collection-block">
        <div className="nav-section-head">
          <span className="nav-section-title">
            <BookMarked size={12} /> {ui.libraryTitle}
          </span>
          <div className="nav-hover-tools">
            <button
              className="nav-icon-btn-xs"
              onClick={() => {
                setBookInputMode('create');
                setBookNameDraft('');
              }}
              title={`新建${ui.collectionUnit}`}
            >
              <Plus size={13} />
            </button>
            {activeBook && (
              <>
                <button
                  className="nav-icon-btn-xs"
                  onClick={() => onExportWholeBook('txt')}
                  title="合并导出整本 TXT"
                >
                  <Download size={12} />
                </button>
                <button
                  className="nav-icon-btn-xs"
                  onClick={() => onExportWholeBook('doc')}
                  title="一键导出整本 Word (.doc，带目录与首行缩进排版)"
                >
                  <FileText size={12} />
                </button>
                <button
                  className="nav-icon-btn-xs"
                  onClick={onExportBookBackup}
                  title="导出整书备份包 (.vsbook.json，含所有章节与设定)"
                >
                  <Archive size={12} />
                </button>
                <button
                  className="nav-icon-btn-xs"
                  onClick={onImportBookBackup}
                  title="导入整书备份包 (.vsbook.json)"
                >
                  <Upload size={12} />
                </button>
                <button
                  className="nav-icon-btn-xs"
                  onClick={() => setLingDuSyncOpen(true)}
                  title="灵读直连双向互传（局域网 / Tailscale，零云端）"
                >
                  <Wifi size={12} />
                </button>
                <button
                  className="nav-icon-btn-xs"
                  onClick={() => {
                    setBookInputMode('rename');
                    setBookNameDraft(activeBook.name);
                  }}
                  title={`重命名${ui.collectionUnit}`}
                >
                  <Pencil size={11} />
                </button>
              </>
            )}
            {activeBook && books.length > 1 && (
              <button
                className="nav-icon-btn-xs danger"
                onClick={() => onDeleteBook(activeBook.id)}
                title={`删除${ui.collectionUnit}`}
              >
                <Trash2 size={11} />
              </button>
            )}
          </div>
        </div>

        {bookInputMode !== 'none' ? (
          <div className="inline-row">
            <input
              type="text"
              className="nav-inline-input"
              autoFocus
              value={bookNameDraft}
              onChange={(e) => setBookNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmBookInput();
                if (e.key === 'Escape') setBookInputMode('none');
              }}
              placeholder={
                bookInputMode === 'create'
                  ? `输入新${ui.collectionUnit}名...`
                  : `重命名${ui.collectionUnit}...`
              }
            />
            <button className="nav-icon-btn-xs" onClick={handleConfirmBookInput} title="确认">
              <Check size={13} />
            </button>
            <button className="nav-icon-btn-xs" onClick={() => setBookInputMode('none')} title="取消">
              <X size={13} />
            </button>
          </div>
        ) : (
          <select
            className="nav-book-select"
            value={activeBook?.id || ''}
            onChange={(e) => onSelectBook(e.target.value)}
          >
            {books.map((b) => (
              <option key={b.id} value={b.id}>
                {scenarioId === 'novel' ? `《${b.name}》` : b.name}
              </option>
            ))}
          </select>
        )}

        <div className="nav-book-meta">
          <span>
            {volumes.length} {ui.volumeUnit} · {bookChapters.length} {ui.itemUnit} ·{' '}
            {formatWordCount(totalBookChars)} 字
          </span>
          <button
            className="nav-text-action"
            onClick={() => {
              setCreatingVolume(true);
              setNewVolumeDraft(
                scenarioId === 'novel'
                  ? `第${volumes.length + 1}篇`
                  : `${ui.volumeUnit} ${volumes.length + 1}`
              );
            }}
          >
            <FolderPlus size={11} /> {ui.newVolumeLabel}
          </button>
        </div>

        {scenarioId === 'novel' && finalChapters.length > 0 && (
          <div className="stock-days-badge" title="按当前日更目标估算定稿存稿可支撑天数">
            <span>
              定稿存稿 {finalChapters.length} 章 · {formatWordCount(finalChars)}字
            </span>
            <strong>约够 {stockDays} 天日更</strong>
          </div>
        )}

        {/* Long-form Chapter Filter & Quick Tools */}
        <div className="nav-tree-toolbar">
          <div className="nav-search-box">
            <Search size={11} className="muted" />
            <input
              type="text"
              value={chapterQuery}
              onChange={(e) => setChapterQuery(e.target.value)}
              placeholder={`搜${ui.itemUnit}名...`}
            />
            {chapterQuery && (
              <button
                className="nav-search-clear"
                onClick={() => setChapterQuery('')}
                title="清空"
              >
                <X size={10} />
              </button>
            )}
          </div>
          <button
            className="nav-icon-btn-xs"
            onClick={onOpenBookSearch}
            title="全书正文关键词检索 (Ctrl+Shift+F)"
          >
            <Search size={12} />
          </button>
          <button
            className="nav-icon-btn-xs"
            onClick={handleToggleAllVolumes}
            title={allCollapsed ? '展开所有分篇' : '折叠所有分篇'}
          >
            <ChevronsUpDown size={12} />
          </button>
          {scenarioId === 'novel' && (
            <button
              className="nav-icon-btn-xs"
              onClick={onRenumberChapters}
              title="按当前顺序一键顺延重排章号（第1章、第2章…）"
            >
              <ListOrdered size={12} />
            </button>
          )}
        </div>

        {creatingVolume && (
          <div className="inline-row" style={{ marginTop: 6 }}>
            <input
              type="text"
              className="nav-inline-input"
              autoFocus
              value={newVolumeDraft}
              onChange={(e) => setNewVolumeDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmCreateVolume();
                if (e.key === 'Escape') setCreatingVolume(false);
              }}
              placeholder={`输入${ui.volumeUnit}名...`}
            />
            <button className="nav-icon-btn-xs" onClick={handleConfirmCreateVolume} title="确认">
              <Check size={13} />
            </button>
            <button className="nav-icon-btn-xs" onClick={() => setCreatingVolume(false)} title="取消">
              <X size={13} />
            </button>
          </div>
        )}
      </div>

      {/* Volume -> Chapter Outline Tree */}
      <div className="nav-tree">
        {volumes.map((vol) => {
          const q = chapterQuery.trim().toLowerCase();
          const allVolChapters = bookChapters
            .filter((ch) => {
              const assignedVol =
                ch.volumeId && volumes.some((v) => v.id === ch.volumeId)
                  ? ch.volumeId
                  : defaultVolumeId;
              return assignedVol === vol.id;
            })
            .sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));

          const volChars = allVolChapters.reduce((sum, c) => sum + (c.charCount || 0), 0);
          const volChapters = q
            ? allVolChapters.filter((ch) => ch.title.toLowerCase().includes(q))
            : allVolChapters;

          // Auto-expand volume when searching and there are matches
          const isCollapsed = q ? volChapters.length === 0 : Boolean(collapsedVolumes[vol.id]);

          return (
            <div key={vol.id} className="tree-volume">
              <div className="tree-volume-head">
                {editingVolumeId === vol.id ? (
                  <input
                    type="text"
                    className="nav-inline-input"
                    autoFocus
                    value={volumeNameDraft}
                    onChange={(e) => setVolumeNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmRenameVolume();
                      if (e.key === 'Escape') setEditingVolumeId(null);
                    }}
                    onBlur={handleConfirmRenameVolume}
                  />
                ) : (
                  <>
                    <button
                      className="tree-volume-toggle"
                      onClick={() => toggleVolume(vol.id)}
                    >
                      {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      <span className="tree-volume-name">{vol.name}</span>
                      <span className="tree-volume-count">
                        {allVolChapters.length} · {formatWordCount(volChars)}字
                      </span>
                    </button>
                    <div className="tree-row-tools">
                      <button
                        className="nav-icon-btn-xs"
                        onClick={() => onCreateChapter(vol.id)}
                        title={ui.newItemLabel}
                      >
                        <FilePlus2 size={12} />
                      </button>
                      <button
                        className="nav-icon-btn-xs"
                        onClick={() => {
                          setEditingVolumeId(vol.id);
                          setVolumeNameDraft(vol.name);
                        }}
                        title={`重命名${ui.volumeUnit}`}
                      >
                        <Pencil size={11} />
                      </button>
                      {volumes.length > 1 && (
                        <button
                          className="nav-icon-btn-xs danger"
                          onClick={() => onDeleteVolume(vol.id)}
                          title={`删除${ui.volumeUnit}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {!isCollapsed && (
                <div className="tree-chapters">
                  {volChapters.length === 0 ? (
                    <button
                      className="tree-empty-add"
                      onClick={() => onCreateChapter(vol.id)}
                    >
                      + {ui.newItemLabel}
                    </button>
                  ) : (
                    volChapters.map((ch, idx) => {
                      const isActive = ch.id === activeSessionId;
                      const isEditing = editingChapterId === ch.id;
                      const st: ChapterStatus = ch.chapterStatus || 'draft';
                      return (
                        <div
                          key={ch.id}
                          className={`tree-chapter ${isActive ? 'active' : ''}`}
                        >
                          {isEditing ? (
                            <input
                              type="text"
                              className="nav-inline-input"
                              autoFocus
                              value={chapterTitleDraft}
                              onChange={(e) => setChapterTitleDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleConfirmChapterRename();
                                if (e.key === 'Escape') setEditingChapterId(null);
                              }}
                              onBlur={handleConfirmChapterRename}
                            />
                          ) : (
                            <>
                              <button
                                className={`chapter-status-dot status-${st}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCycleChapterStatus(ch.id, STATUS_META[st].next);
                                }}
                                title={STATUS_META[st].label}
                              />
                              <button
                                className="tree-chapter-btn"
                                onClick={() => onSelectChapter(ch.id)}
                                title={ch.title}
                              >
                                <span className="tree-chapter-title">{ch.title}</span>
                                <span className="tree-chapter-chars">{ch.charCount}</span>
                              </button>
                              <div className="tree-row-tools">
                                {!q && idx > 0 && (
                                  <button
                                    className="nav-icon-btn-xs"
                                    onClick={() => onMoveChapter(vol.id, ch.id, 'up')}
                                    title="上移一章"
                                  >
                                    <ArrowUp size={10} />
                                  </button>
                                )}
                                {!q && idx < volChapters.length - 1 && (
                                  <button
                                    className="nav-icon-btn-xs"
                                    onClick={() => onMoveChapter(vol.id, ch.id, 'down')}
                                    title="下移一章"
                                  >
                                    <ArrowDown size={10} />
                                  </button>
                                )}
                                <button
                                  className="nav-icon-btn-xs"
                                  onClick={() => {
                                    setEditingChapterId(ch.id);
                                    setChapterTitleDraft(ch.title);
                                  }}
                                  title="重命名"
                                >
                                  <Pencil size={11} />
                                </button>
                                {bookChapters.length > 1 && (
                                  <button
                                    className="nav-icon-btn-xs danger"
                                    onClick={() => onDeleteChapter(ch.id)}
                                    title="删除"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Subtle Bottom Scenario Switcher + Utility Dock */}
      <div className="nav-footer-wrap">
        <div className="scenario-dropup-anchor">
          <button
            className="scenario-subtle-trigger"
            onClick={() => setScenarioMenuOpen((v) => !v)}
            title="切换工作场景"
          >
            <CurrentScenarioIcon size={12} />
            <span>场景 · {currentScenarioNav.label}</span>
            <ChevronDown size={11} className={scenarioMenuOpen ? 'flip-up' : ''} />
          </button>

          {scenarioMenuOpen && (
            <div className="scenario-dropup-menu">
              {SCENARIO_NAV.map((item) => {
                const Icon = item.icon;
                const active = scenarioId === item.id;
                return (
                  <button
                    key={item.id}
                    className={active ? 'active' : ''}
                    onClick={() => {
                      onSelectScenario(item.id);
                      setScenarioMenuOpen(false);
                    }}
                  >
                    <Icon size={13} />
                    <span>{item.label}模式</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="nav-footer">
          <div className="nav-status-stack">
            <button
              className="nav-status-btn"
              onClick={() => onOpenSettings('whisper')}
              title="配置 Whisper 语音模型"
            >
              <span className={`status-led ${canRecord ? 'ok' : 'warn'}`} />
              <span className="nav-status-text">{canRecord ? '语音引擎就绪' : '未下载语音模型'}</span>
            </button>
            <button
              className="nav-status-btn"
              onClick={() => onOpenSettings('ai')}
              title="配置内置 AI 模型或 Ollama"
            >
              <span className={`status-led ${aiReady ? 'ok' : 'warn'}`} />
              <Sparkles size={11} />
              <span className="nav-status-text">{activeAiLabel}</span>
            </button>
          </div>

          <div className="nav-footer-actions">
            <div className="theme-dropup-anchor">
              <button
                className="nav-icon-btn"
                onClick={() => {
                  setThemeMenuOpen((v) => !v);
                  setScenarioMenuOpen(false);
                }}
                title="切换主题配色"
              >
                <Palette size={15} />
              </button>
              {themeMenuOpen && (
                <div className="theme-dropup-menu">
                  <div className="theme-menu-label">主题配色</div>
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      className={theme === t.id ? 'active' : ''}
                      onClick={() => {
                        onSelectTheme(t.id);
                        setThemeMenuOpen(false);
                      }}
                    >
                      <span
                        className="theme-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${t.bgSwatch} 50%, ${t.accentSwatch} 50%)`
                        }}
                      />
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              className="nav-icon-btn"
              onClick={onOpenHelp}
              title="灵笔使用说明书与语音口令"
            >
              <HelpCircle size={15} />
            </button>
            <button
              className="nav-icon-btn"
              onClick={() => onOpenSettings('ai')}
              title="打开设置"
            >
              <Settings2 size={15} />
            </button>
          </div>
        </div>
      </div>
      <LingDuSyncModal open={lingDuSyncOpen} onClose={() => setLingDuSyncOpen(false)} />
    </aside>
  );
};
