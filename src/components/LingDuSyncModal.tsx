import React, { useEffect, useState } from 'react';
import { Check, Copy, Power, RefreshCw, Smartphone, Wifi, X } from 'lucide-react';

interface LanSyncStatus {
  running: boolean;
  port: number;
  pin: string;
  deviceName: string;
  urls: Array<{ url: string; label: string }>;
  logs: Array<{ time: number; message: string }>;
}

interface LingDuSyncModalProps {
  open: boolean;
  onClose: () => void;
}

export const LingDuSyncModal: React.FC<LingDuSyncModalProps> = ({ open, onClose }) => {
  const [status, setStatus] = useState<LanSyncStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const refresh = async () => {
    try {
      const s = await window.voiceAPI.getLanSyncStatus();
      setStatus(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : '获取互传状态失败');
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => window.clearInterval(timer);
  }, [open]);

  if (!open) return null;

  const handleToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = status?.running
        ? await window.voiceAPI.stopLanSync()
        : await window.voiceAPI.startLanSync(43210);
      setStatus(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '启动/停止失败');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshPin = async () => {
    try {
      const next = await window.voiceAPI.regenerateLanSyncPin();
      setStatus(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '刷新配对码失败');
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedUrl(text);
    setTimeout(() => setCopiedUrl(null), 1500);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 520, width: '92vw' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Smartphone size={18} />
            <h3 style={{ margin: 0 }}>灵读 ↔ 灵笔 双向直连互传</h3>
          </div>
          <button className="nav-icon-btn" onClick={onClose} title="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field-hint" style={{ lineHeight: 1.6 }}>
            <strong>100% 零云端直连</strong>：同 Wi-Fi 局域网直接互传，或手机/电脑安装{' '}
            <strong>Tailscale</strong> 组成点对点加密虚拟内网，出门在外也能零云端直连。
            <br />• <strong>灵笔 → 灵读</strong>：手机/平板直接拉取灵笔书库整书看稿。
            <br />• <strong>灵读 → 灵笔</strong>：手机看稿批注自动回传写入本书与伏笔清单。
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 14px',
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--bg-elevated, rgba(127,127,127,0.06))'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Wifi size={18} style={{ color: status?.running ? '#16a34a' : 'var(--text-muted)' }} />
              <div>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {status?.running ? '直连互传服务运行中' : '直连互传服务未开启'}
                </div>
                <div style={{ fontSize: 12, opacity: 0.7 }}>
                  设备：{status?.deviceName || '本机'} · 端口 {status?.port || 43210}
                </div>
              </div>
            </div>
            <button
              className={`btn ${status?.running ? 'btn-ghost' : 'btn-primary'}`}
              disabled={busy}
              onClick={handleToggle}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <Power size={14} />
              <span>{status?.running ? '停止服务' : '开启互传'}</span>
            </button>
          </div>

          {status?.running && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--border)'
                }}
              >
                <div>
                  <div style={{ fontSize: 12, opacity: 0.7 }}>4 位安全配对码（在灵读中输入）</div>
                  <div
                    style={{
                      fontSize: 26,
                      fontWeight: 700,
                      letterSpacing: '0.28em',
                      fontFamily: 'monospace',
                      marginTop: 2
                    }}
                  >
                    {status.pin}
                  </div>
                </div>
                <button
                  className="btn btn-ghost"
                  onClick={handleRefreshPin}
                  title="刷新配对码"
                  style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                >
                  <RefreshCw size={13} />
                  <span>刷新</span>
                </button>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 12,
                  border: '1px solid var(--border)',
                  background: 'rgba(123, 92, 255, 0.08)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>⚡ 一键配对口令（推荐）</div>
                  <div style={{ fontSize: 11, opacity: 0.72, marginTop: 2 }}>
                    已打包内网 IP + Tailscale 地址 + 配对码，粘贴到灵读 1 秒直连
                  </div>
                </div>
                <button
                  className="btn btn-primary"
                  style={{ whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 5 }}
                  onClick={() => {
                    const payload = {
                      urls: status.urls.map((u) => u.url),
                      pin: status.pin
                    };
                    const token = `LINGBI::${btoa(unescape(encodeURIComponent(JSON.stringify(payload))))}`;
                    handleCopy(token);
                  }}
                >
                  {copiedUrl?.startsWith('LINGBI::') ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedUrl?.startsWith('LINGBI::') ? '已复制口令' : '复制配对口令'}</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, opacity: 0.75, fontWeight: 600 }}>
                  可用直连地址（在手机/平板「灵读 → 灵笔直连」中填入任意一个）：
                </div>
                {status.urls.map((item) => (
                  <div
                    key={item.url}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      fontSize: 12
                    }}
                  >
                    <div>
                      <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>{item.url}</div>
                      <div style={{ fontSize: 11, opacity: 0.65 }}>{item.label}</div>
                    </div>
                    <button
                      className="btn btn-ghost"
                      onClick={() => handleCopy(item.url)}
                      style={{ padding: '4px 8px', fontSize: 11 }}
                    >
                      {copiedUrl === item.url ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {status && status.logs.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 12, opacity: 0.75, fontWeight: 600 }}>最近互传记录</div>
              <div
                style={{
                  maxHeight: 120,
                  overflowY: 'auto',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  fontSize: 11,
                  lineHeight: 1.7
                }}
              >
                {status.logs.map((l, idx) => (
                  <div key={idx}>
                    <span style={{ opacity: 0.55, marginRight: 6 }}>
                      {new Date(l.time).toLocaleTimeString('zh-CN')}
                    </span>
                    <span>{l.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div style={{ color: '#ef4444', fontSize: 12 }}>{error}</div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
};
