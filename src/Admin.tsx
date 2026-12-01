import { useEffect, useRef, useState } from "react";
import {
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api } from "./api";
import type { Settings, Stats } from "../shared/types";
import { MiB, formatBytes } from "../shared/attachments";
import "./attachments.css";

export function Admin({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (s: Settings) => void;
}) {
  const [form, setForm] = useState(settings);
  const [stats, setStats] = useState<Stats | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const cleanupBusy = useRef(false);
  const refresh = async () => {
    setStats(await api<Stats>("/admin/stats"));
  };
  useEffect(() => {
    setForm(settings);
  }, [settings]);
  useEffect(() => {
    void refresh().catch((e) => setMessage(e.message));
  }, []);
  useEffect(() => {
    setPreviewError(false);
  }, [form.backgroundUrl]);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result = await api<Settings>("/admin/settings", "PUT", form);
      onSettings(result);
      setMessage("设置已保存。");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cleanup(kind: "expired" | "all") {
    if (cleanupBusy.current) return;
    cleanupBusy.current = true;
    setCleaning(true);
    setMessage("正在清理…");
    let total = 0;
    let cutoff: number | undefined;
    try {
      for (let i = 0; i < 200; i++) {
        const result = await api<{
          deleted: number;
          remaining: number;
          cutoff: number;
          attachments: {
            deleted: number;
            remaining: number;
            actionable: number;
          };
        }>("/admin/cleanup", "POST", { kind, confirmation, cutoff });
        cutoff = result.cutoff;
        total += result.deleted;
        setMessage(`已删除 ${total} 篇，剩余 ${result.remaining} 篇。`);
        if (!result.remaining && !result.attachments.actionable) {
          setMessage(
            `清理完成，共删除 ${total} 篇笔记。${result.attachments.remaining ? `另有 ${result.attachments.remaining} 个附件会在下次自动清理时删除。` : ""}`,
          );
          break;
        }
        if (i === 199)
          setMessage(`已删除 ${total} 篇，还有未处理的，请再点一次。`);
      }
      setConfirm(false);
      setConfirmation("");
    } catch (e) {
      setMessage(`已删除 ${total} 篇。${(e as Error).message}`);
    } finally {
      cleanupBusy.current = false;
      setCleaning(false);
      void refresh().catch(() => {});
    }
  }
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setForm((old) => ({ ...old, [key]: value }));
  const last = stats?.lastCleanup;
  const files = stats?.attachments;
  const dirty = (Object.keys(form) as (keyof Settings)[]).some(
    (key) => form[key] !== settings[key],
  );
  const lastStatus =
    { complete: "完成", partial: "未完成", failed: "失败" }[
      last?.status || ""
    ] || "未知";
  return (
    <section className="admin-workspace">
      <div className="admin-header">
        <h1>管理</h1>
        <span className="admin-badge">
          <ShieldCheck size={15} /> 管理员
        </span>
      </div>
      {message && (
        <div className="admin-message" role="status">
          {message}
        </div>
      )}
      <div className="admin-summary">
        <span>
          <span>活跃笔记</span> <strong>{stats?.active ?? "—"}</strong> 篇
        </span>
        <span>
          <span>已过期</span> <strong>{stats?.expired ?? "—"}</strong> 篇
        </span>
        <span>
          <span>上次清理</span>{" "}
          {last?.ran_at
            ? `${new Date(last.ran_at).toLocaleString("zh-CN", {
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })} · 删除 ${last.deleted} 篇 · ${lastStatus}`
            : "尚无记录"}
        </span>
        <button
          className="icon-button"
          disabled={cleaning}
          aria-label="刷新统计"
          title="刷新统计"
          onClick={() => void refresh().catch((e) => setMessage(e.message))}
        >
          <RefreshCw size={15} />
        </button>
      </div>

      <div className="admin-panel">
        <section className="admin-section">
          <h2>外观</h2>
          <div className="field">
            <label htmlFor="background">背景图片地址</label>
            <input
              id="background"
              type="url"
              placeholder="https://images.example.com/background.jpg"
              value={form.backgroundUrl}
              onChange={(e) => set("backgroundUrl", e.target.value)}
            />
            <p className="help">填写 HTTPS 图片地址；留空则使用纯色背景。</p>
          </div>
          <div className="field">
            <div className="range-label">
              <label htmlFor="overlay">深色遮罩强度</label>
              <span>{Math.round(form.overlay * 100)}%</span>
            </div>
            <input
              id="overlay"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={form.overlay}
              onChange={(e) => set("overlay", Number(e.target.value))}
            />
            <div className="background-preview">
              {form.backgroundUrl.startsWith("https://") && !previewError && (
                <img
                  src={form.backgroundUrl}
                  referrerPolicy="origin"
                  alt="背景预览"
                  onError={() => setPreviewError(true)}
                />
              )}
              <div
                className="preview-shade"
                style={{ background: `rgba(10,12,16,${form.overlay})` }}
              />
              <div className="preview-caption">
                {previewError ? "图片无法加载，将使用纯色背景" : "背景效果预览"}
              </div>
            </div>
          </div>
        </section>

        <section className="admin-section">
          <h2>笔记</h2>
          <div className="field-row">
            <div className="field">
              <label htmlFor="length">随机链接长度</label>
              <select
                id="length"
                value={form.linkLength}
                onChange={(e) => set("linkLength", Number(e.target.value))}
              >
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 位{n === 8 ? " · 推荐" : ""}
                  </option>
                ))}
              </select>
              <p className="help">只影响之后新建的笔记。越短越容易被猜到。</p>
            </div>
            <div className="field">
              <label htmlFor="retention">笔记保留天数</label>
              <div className="input-suffix">
                <input
                  id="retention"
                  type="number"
                  min="1"
                  max="365"
                  value={form.retentionDays}
                  onChange={(e) =>
                    set("retentionDays", Number(e.target.value))
                  }
                />
                <span>天</span>
              </div>
              <p className="help">1–365 天，从最后一次修改算起。</p>
            </div>
          </div>
          <p className="help">
            改动保留天数后，各笔记在下次保存时按新天数计算；只查看不会延长期限。笔记一到期就无法访问，每天由定时任务统一删除。
          </p>
        </section>

        <section className="admin-section">
          <h2>附件</h2>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={form.uploadsEnabled}
              onChange={(e) => set("uploadsEnabled", e.target.checked)}
            />
            允许上传新附件
          </label>
          <p className="attachment-usage">
            已存 {files?.count ?? "—"} 个，共{" "}
            {formatBytes(files?.usedBytes ?? 0)}
            {!!files?.reservedBytes &&
              ` · 上传中 ${formatBytes(files.reservedBytes)}`}
            {!!files?.deletingCount &&
              ` · 待删除 ${files.deletingCount} 个（${formatBytes(files.deletingBytes)}）`}
            {!!files?.failedCount && ` · 删除失败 ${files.failedCount} 个`}
            {" · 剩余 "}
            {formatBytes(
              Math.max(
                0,
                form.maxTotalBytes -
                  (files?.usedBytes ?? 0) -
                  (files?.reservedBytes ?? 0) -
                  (files?.deletingBytes ?? 0),
              ),
            )}
          </p>
          <div className="field-row">
            <div className="field">
              <label htmlFor="max-file">单个文件上限（MB，1–50）</label>
              <input
                id="max-file"
                type="number"
                min="1"
                max="50"
                value={form.maxFileBytes / MiB}
                onChange={(e) =>
                  set("maxFileBytes", Number(e.target.value) * MiB)
                }
              />
            </div>
            <div className="field">
              <label htmlFor="max-count">每篇附件数量（1–100）</label>
              <input
                id="max-count"
                type="number"
                min="1"
                max="100"
                value={form.maxNoteFiles}
                onChange={(e) => set("maxNoteFiles", Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="max-note">每篇总容量（MB，最多 1024）</label>
              <input
                id="max-note"
                type="number"
                min="1"
                max="1024"
                value={form.maxNoteBytes / MiB}
                onChange={(e) =>
                  set("maxNoteBytes", Number(e.target.value) * MiB)
                }
              />
            </div>
            <div className="field">
              <label htmlFor="max-total">全站总容量（MB）</label>
              <input
                id="max-total"
                type="number"
                min="1"
                max="102400"
                value={form.maxTotalBytes / MiB}
                onChange={(e) =>
                  set("maxTotalBytes", Number(e.target.value) * MiB)
                }
              />
            </div>
          </div>
          <p className="help">
            数值需满足：单个文件 ≤ 每篇 ≤ 全站。调低上限或关闭上传不会删除已有附件。未完成的上传最多保留
            2 天后自动删除。1 MB 按 1024 KB 计算。
          </p>
        </section>

        <div className="admin-save">
          <span>{dirty ? "有未保存的更改" : ""}</span>
          <button
            className="button primary"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void save()}
          >
            {busy && <LoaderCircle className="spin" size={15} />}
            保存设置
          </button>
        </div>
      </div>

      <section className="admin-panel cleanup-panel">
        <div>
          <h2>数据清理</h2>
          <p>附件会随笔记一起删除。网站设置不受影响。</p>
        </div>
        <div className="cleanup-actions">
          <button
            className="button secondary"
            disabled={cleaning || !stats}
            onClick={() => void cleanup("expired")}
            aria-busy={cleaning}
          >
            {cleaning && <LoaderCircle className="spin" size={15} />}
            清理过期笔记
          </button>
          <button
            className="button danger"
            disabled={cleaning || !stats}
            onClick={() => {
              setConfirm(true);
              setConfirmation("");
            }}
          >
            清空全部笔记
          </button>
        </div>
      </section>
      {confirm && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
          >
            <h2 id="confirm-title">清空全部笔记？</h2>
            <p>
              将删除全部 {(stats?.active ?? 0) + (stats?.expired ?? 0)}{" "}
              篇笔记及其附件，包括未过期的。此操作无法撤销。
            </p>
            <label htmlFor="confirmation">请输入“清空全部”确认</label>
            <input
              id="confirmation"
              autoFocus
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              autoComplete="off"
            />
            <div className="modal-actions">
              <button
                className="button secondary"
                disabled={cleaning}
                onClick={() => setConfirm(false)}
              >
                取消
              </button>
              <button
                className="button danger"
                disabled={confirmation !== "清空全部" || cleaning}
                aria-busy={cleaning}
                onClick={() => void cleanup("all")}
              >
                {cleaning ? "正在清空…" : "确认清空"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
