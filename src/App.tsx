import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import {
  ArrowLeft,
  Flame,
  LoaderCircle,
  Plus,
  Settings2,
} from "lucide-react";
import { api, storage } from "./api";
import type { Settings } from "../shared/types";
import { attachmentDefaults } from "../shared/attachments";

const Editor = lazy(() =>
  import("./Editor").then((module) => ({ default: module.Editor })),
);
const Admin = lazy(() =>
  import("./Admin").then((module) => ({ default: module.Admin })),
);

const defaults: Settings = {
  ...attachmentDefaults,
  backgroundUrl: "",
  overlay: 0.75,
  linkLength: 8,
  retentionDays: 30,
};
const notePath = /^\/n\/([A-Za-z0-9]{3,8})$/;
const lastNoteKey = "nf:last";

function lastNoteId() {
  const id = storage.get(lastNoteKey);
  return id && /^[A-Za-z0-9]{3,8}$/.test(id) ? id : null;
}

// Let modified clicks (new tab/window) fall through to the browser.
const plainClick = (e: MouseEvent<HTMLAnchorElement>) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

export function App() {
  const [config, setConfig] = useState(defaults);
  const [path, setPath] = useState(location.pathname);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [backgroundFailed, setBackgroundFailed] = useState(false);
  const creatingRef = useRef(false);
  const isAdmin = path === "/admin" || path.startsWith("/admin/");
  const match = notePath.exec(path);
  const lastId = match?.[1] ?? lastNoteId();
  const lastHref = lastId ? `/n/${lastId}` : "/";

  const navigate = (to: string, replace = false) => {
    history[replace ? "replaceState" : "pushState"](null, "", to);
    setPath(to);
  };
  function openLastNote(e: MouseEvent<HTMLAnchorElement>) {
    if (!plainClick(e)) return;
    e.preventDefault();
    if (match) return;
    if (lastId) navigate(`/n/${lastId}`);
    else void newNote();
  }
  async function newNote(replace = false) {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    setError("");
    try {
      const result = await api<{ id: string; createToken: string }>(
        "/new",
        "POST",
        {},
      );
      if (!storage.set(`nf:create:${result.id}`, result.createToken))
        throw new Error(
          "浏览器禁止了本地存储，无法新建笔记。请允许此网站使用本地存储。",
        );
      navigate(`/n/${result.id}`, replace);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreating(false);
      creatingRef.current = false;
    }
  }
  useEffect(() => {
    api<Settings>("/config")
      .then(setConfig)
      .catch((e) => setError(e.message));
    const pop = () => setPath(location.pathname);
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (path === "/") void newNote(true);
  }, [path]);
  useEffect(() => {
    if (match) storage.set(lastNoteKey, match[1]);
  }, [match?.[1]]);
  useEffect(() => {
    setBackgroundFailed(false);
  }, [config.backgroundUrl]);

  return (
    <div className={`app ${isAdmin ? "admin-app" : ""}`}>
      {config.backgroundUrl && !backgroundFailed && (
        <div className="background" aria-hidden="true">
          <img
            src={config.backgroundUrl}
            alt=""
            referrerPolicy="origin"
            onError={() => setBackgroundFailed(true)}
          />
          <div
            style={
              {
                background: `rgba(10, 12, 16, ${config.overlay})`,
              } as CSSProperties
            }
          />
        </div>
      )}
      <header className="topbar">
        <a
          className="brand"
          href={lastHref}
          onClick={openLastNote}
          aria-label="NoteFlare"
          title={lastId ? "返回笔记" : "NoteFlare"}
        >
          <span className="brand-mark">
            <Flame size={21} fill="currentColor" />
          </span>
          <span>
            Note<span className="brand-light">Flare</span>
          </span>
        </a>
        <span className="topbar-divider" />
        <span className="tagline">
          {isAdmin ? "控制面板" : "随手记，随处见。"}
        </span>
        <nav>
          {isAdmin ? (
            <a className="button ghost" href={lastHref} onClick={openLastNote}>
              {lastId ? <ArrowLeft size={15} /> : <Plus size={15} />}
              {lastId ? "返回笔记" : "新建笔记"}
            </a>
          ) : (
            <>
              <button
                className="button ghost"
                onClick={() => void newNote()}
                disabled={creating}
                aria-busy={creating}
              >
                {creating ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Plus size={15} />
                )}
                <span>新建笔记</span>
              </button>
              <a
                className="icon-button"
                href="/admin"
                aria-label="管理面板"
                title="管理面板"
              >
                <Settings2 size={18} />
              </a>
            </>
          )}
        </nav>
      </header>
      {error && (
        <div className="global-message" role="alert">
          {error}
          <button onClick={() => setError("")} aria-label="关闭提示">
            ×
          </button>
        </div>
      )}
      <main>
        <Suspense
          fallback={
            <div className="empty-state">
              <LoaderCircle className="spin" />
              正在加载…
            </div>
          }
        >
          {isAdmin ? (
            <Admin settings={config} onSettings={setConfig} />
          ) : match ? (
            <Editor
              key={match[1]}
              id={match[1]}
              settings={config}
              onNew={() => void newNote()}
            />
          ) : (
            <div className="empty-state">
              {path === "/" && creating ? (
                <>
                  <LoaderCircle className="spin" />
                  <h1>正在新建笔记…</h1>
                </>
              ) : (
                <>
                  <Flame size={32} />
                  <h1>{path === "/" ? "新建笔记" : "页面不存在"}</h1>
                  <button
                    className="button primary"
                    onClick={() => void newNote()}
                  >
                    新建笔记
                  </button>
                </>
              )}
            </div>
          )}
        </Suspense>
      </main>
      <footer className="site-footer">
        <span>
          NoteFlare <span className="footer-separator">/</span> Developed by Esing
        </span>
      </footer>
    </div>
  );
}
