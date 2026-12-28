import React, { useMemo, useState } from 'react';
import { CalendarDays, Flame, Target, TrendingUp, X } from 'lucide-react';

interface WritingCalendarModalProps {
  open: boolean;
  dailyHistory: Record<string, number>;
  todayWords: number;
  dailyGoal: number;
  onDailyGoalChange: (goal: number) => void;
  onClose: () => void;
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export const WritingCalendarModal: React.FC<WritingCalendarModalProps> = ({
  open,
  dailyHistory,
  todayWords,
  dailyGoal,
  onDailyGoalChange,
  onClose
}) => {
  const [goalDraft, setGoalDraft] = useState(String(dailyGoal));

  const stats = useMemo(() => {
    const today = new Date();
    const todayKey = toDateKey(today);
    const merged: Record<string, number> = { ...dailyHistory, [todayKey]: todayWords };

    // Build last 84 days (12 weeks)
    const cells: Array<{ key: string; count: number; level: number; label: string }> = [];
    for (let i = 83; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = toDateKey(d);
      const count = merged[key] || 0;
      let level = 0;
      if (count > 0) {
        const ratio = count / Math.max(500, dailyGoal);
        if (ratio >= 1) level = 4;
        else if (ratio >= 0.6) level = 3;
        else if (ratio >= 0.25) level = 2;
        else level = 1;
      }
      cells.push({
        key,
        count,
        level,
        label: `${key}：${count.toLocaleString()} 字`
      });
    }

    // Current month total
    const ymPrefix = todayKey.slice(0, 7);
    let monthTotal = 0;
    let totalRecorded = 0;
    for (const [k, v] of Object.entries(merged)) {
      totalRecorded += v || 0;
      if (k.startsWith(ymPrefix)) monthTotal += v || 0;
    }

    // Streak count (consecutive days with > 0 words ending today or yesterday)
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const c = merged[toDateKey(d)] || 0;
      if (c > 0) {
        streak++;
      } else if (i === 0) {
        // Haven't written today yet, check starting from yesterday
        continue;
      } else {
        break;
      }
    }

    return { cells, monthTotal, totalRecorded, streak };
  }, [dailyHistory, todayWords, dailyGoal]);

  if (!open) return null;

  const todayPercent = Math.min(100, Math.round((todayWords / Math.max(100, dailyGoal)) * 100));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-md" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="inline-row">
            <CalendarDays size={15} />
            <strong>码字日历与日更统计</strong>
          </div>
          <button className="icon-btn-sm" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="calendar-stat-grid">
            <div className="calendar-stat-card">
              <div className="calendar-stat-label">
                <Flame size={13} /> 连续日更
              </div>
              <div className="calendar-stat-val">{stats.streak} 天</div>
            </div>
            <div className="calendar-stat-card">
              <div className="calendar-stat-label">
                <TrendingUp size={13} /> 本月累计
              </div>
              <div className="calendar-stat-val">{stats.monthTotal.toLocaleString()} 字</div>
            </div>
            <div className="calendar-stat-card">
              <div className="calendar-stat-label">
                <Target size={13} /> 今日进度 ({todayPercent}%)
              </div>
              <div className="calendar-stat-val">
                {todayWords.toLocaleString()} / {dailyGoal.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="calendar-heatmap-card">
            <div className="settings-row-between">
              <span className="story-field-label">近 12 周码字热力图（悬停查看每日字数）</span>
              <div className="heatmap-legend">
                <span>少</span>
                <span className="hm-cell lv-0" />
                <span className="hm-cell lv-1" />
                <span className="hm-cell lv-2" />
                <span className="hm-cell lv-3" />
                <span className="hm-cell lv-4" />
                <span>多</span>
              </div>
            </div>
            <div className="heatmap-grid">
              {stats.cells.map((c) => (
                <div
                  key={c.key}
                  className={`hm-cell lv-${c.level}`}
                  title={c.label}
                />
              ))}
            </div>
          </div>

          <div className="settings-row-between" style={{ marginTop: 12 }}>
            <span className="story-field-label">每日码字目标（字）</span>
            <div className="inline-row">
              <input
                type="number"
                className="story-text-input"
                style={{ width: 120 }}
                min={200}
                step={500}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
              />
              <button
                className="btn btn-xs btn-primary"
                onClick={() => {
                  const n = Math.max(200, Number(goalDraft) || 3000);
                  onDailyGoalChange(n);
                }}
              >
                更新目标
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
