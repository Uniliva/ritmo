import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, DragEvent, KeyboardEvent as ReactKeyboardEvent } from "react";
import { readEpub } from "./epub";
import type { ParsedBook } from "./epub";
import { chooseDriveEpub, driveEnabled, isSignedIn, preloadDrive, signOut } from "./google";
import { clearLibrary, getBook, listBooks, removeBook, saveBook, touchBook } from "./library";
import type { LibraryEntry } from "./library";

type Theme = "grafite" | "preto" | "claro" | "creme" | "sepia" | "nevoa" | "salvia";
type Settings = { speed: number; fontSize: number; textWidth: number; theme: Theme };
type SavedPosition = { chapterIndex: number; scrollTop: number };

const THEMES: { id: Theme; label: string; background: string; text: string; light: boolean }[] = [
  { id: "grafite", label: "Grafite", background: "#17191c", text: "#eee9df", light: false },
  { id: "preto", label: "Preto", background: "#050505", text: "#f1f1f1", light: false },
  { id: "claro", label: "Papel", background: "#f4f0e7", text: "#302e2a", light: true },
  { id: "creme", label: "Creme", background: "#faf6ec", text: "#35312a", light: true },
  { id: "sepia", label: "Sépia", background: "#f2e6cc", text: "#4a3a27", light: true },
  { id: "nevoa", label: "Névoa", background: "#ecebe8", text: "#2d2d2c", light: true },
  { id: "salvia", label: "Sálvia", background: "#e5ebdd", text: "#2c3628", light: true },
];

const MOBILE_QUERY = "(max-width: 820px)";
const MIN_FONT_SIZE = 16;
const MAX_FONT_SIZE = 56;

function isMobileScreen() {
  return typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches;
}

const initialSettings: Settings = {
  speed: 32,
  fontSize: isMobileScreen() ? 20 : 34,
  textWidth: 740,
  theme: "grafite",
};

function readSettings(): Settings {
  try {
    const saved = localStorage.getItem("ritmo-settings");
    if (!saved) return initialSettings;
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object") return initialSettings;
    const values = parsed as Record<string, unknown>;
    const theme = values.theme;
    return {
      speed: typeof values.speed === "number" && Number.isFinite(values.speed)
        ? Math.min(120, Math.max(8, values.speed))
        : initialSettings.speed,
      fontSize: typeof values.fontSize === "number" && Number.isFinite(values.fontSize)
        ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, values.fontSize))
        : initialSettings.fontSize,
      textWidth: typeof values.textWidth === "number" && Number.isFinite(values.textWidth)
        ? Math.min(1100, Math.max(520, values.textWidth))
        : initialSettings.textWidth,
      theme: THEMES.some((option) => option.id === theme)
        ? theme as Theme
        : initialSettings.theme,
    };
  } catch {
    return { ...initialSettings };
  }
}

function Icon({
  name,
  size = 18,
}: {
  name: "book" | "upload" | "play" | "pause" | "chevron" | "expand" | "panel" | "width" | "speed" | "theme" | "check" | "close" | "cloud" | "library" | "trash";
  size?: number;
}) {
  const paths = {
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" /><path d="M4 5.5v16M8 7h8M8 11h8" /></>,
    upload: <><path d="M12 16V4m0 0L7 9m5-5 5 5" /><path d="M5 14v5h14v-5" /></>,
    play: <path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none" />,
    pause: <><path d="M8 5h3v14H8zM15 5h3v14h-3z" fill="currentColor" stroke="none" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3" /></>,
    panel: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>,
    width: <><path d="M3 12h18M8 7l-5 5 5 5M16 7l5 5-5 5" /></>,
    speed: <><path d="M4.93 19a10 10 0 1 1 14.14 0" /><path d="m12 12 4-4M12 19h.01" /></>,
    theme: <><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 0-4h-1a1.5 1.5 0 0 1 0-3h2a5 5 0 0 0 5-5c0-3.3-3.6-6-7-6Z" /><circle cx="7.5" cy="10" r=".7" /><circle cx="10" cy="6.8" r=".7" /><circle cx="14" cy="6.8" r=".7" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    cloud: <><path d="M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4.5 4.5 0 0 1 0 9z" /><path d="M12 15.5v-5m0 0-2 2m2-2 2 2" /></>,
    library: <><path d="M4 4h4v16H4zM10 4h4v16h-4z" /><path d="m16.2 5.1 3.6-.9 3 15.5-3.6.9z" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

function progressKey(file: File) {
  return `ritmo-progress:${file.name}:${file.size}`;
}

function localLibraryKey(file: File) {
  return `local:${file.name}:${file.size}:${file.lastModified}`;
}

function formatDate(time: number) {
  return new Date(time).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}

function getSavedPosition(key: string): SavedPosition | null {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) as SavedPosition : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [settings, setSettings] = useState(readSettings);
  const [book, setBook] = useState<ParsedBook | null>(null);
  const [bookKey, setBookKey] = useState("");
  const [activeChapter, setActiveChapter] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState("");
  const [library, setLibrary] = useState<LibraryEntry[]>([]);
  const [libraryKey, setLibraryKey] = useState("");
  const [showLibrary, setShowLibrary] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [driveSignedIn, setDriveSignedIn] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobileScreen());
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<number | null>(null);
  const previousFrameRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const chapter = book?.chapters[activeChapter];
  const chapterCount = book?.chapters.length ?? 0;
  const progress = chapterCount ? ((activeChapter + 1) / chapterCount) * 100 : 0;
  const currentTheme = THEMES.find((option) => option.id === settings.theme) ?? THEMES[0];
  const themeClass = `theme-${currentTheme.id}${currentTheme.light ? " light" : ""}`;

  useEffect(() => {
    localStorage.setItem("ritmo-settings", JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", currentTheme.background);
  }, [currentTheme]);

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => document.removeEventListener("fullscreenchange", updateFullscreen);
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !playing) {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      previousFrameRef.current = null;
      return;
    }

    const step = (time: number) => {
      if (previousFrameRef.current !== null) {
        const elapsed = Math.min(time - previousFrameRef.current, 50);
        element.scrollTop += (settings.speed * elapsed) / 1000;
      }
      previousFrameRef.current = time;
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 2) {
        setPlaying(false);
        return;
      }
      frameRef.current = requestAnimationFrame(step);
    };

    frameRef.current = requestAnimationFrame(step);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      previousFrameRef.current = null;
    };
  }, [playing, settings.speed, activeChapter]);

  useEffect(() => {
    if (!bookKey) return;
    const saved = getSavedPosition(bookKey);
    setActiveChapter(Math.min(saved?.chapterIndex ?? 0, (book?.chapters.length ?? 1) - 1));
    setPlaying(false);
  }, [bookKey, book?.chapters.length]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (showLibrary || !bookKey) {
      element.scrollTop = 0;
      return;
    }
    const saved = getSavedPosition(bookKey);
    element.scrollTop = activeChapter === (saved?.chapterIndex ?? 0) ? (saved?.scrollTop ?? 0) : 0;
  }, [activeChapter, bookKey, chapter, showLibrary]);

  const refreshLibrary = useCallback(async () => {
    try {
      setLibrary(await listBooks());
    } catch {
      setLibrary([]);
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
    preloadDrive();
  }, [refreshLibrary]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isMobileScreen()) {
        setSidebarOpen(false);
        return;
      }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (book && !showLibrary) setPlaying((current) => !current);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setSettings((current) => ({ ...current, speed: Math.min(120, current.speed + 2) }));
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setSettings((current) => ({ ...current, speed: Math.max(8, current.speed - 2) }));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [book, showLibrary]);

  useEffect(() => () => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
  }, []);

  const showBook = useCallback((parsed: ParsedBook, entry: LibraryEntry | null, progress: string) => {
    setBook(parsed);
    setBookKey(progress);
    setLibraryKey(entry?.key ?? "");
    setShowLibrary(false);
    setConfirmClear(false);
  }, []);

  const runLoading = useCallback(async (label: string, task: () => Promise<void>) => {
    setLoading(true);
    setLoadingLabel(label);
    setError("");
    setPlaying(false);
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível abrir este EPUB.");
    } finally {
      setLoading(false);
      setLoadingLabel("");
      void refreshLibrary();
    }
  }, [refreshLibrary]);

  const openFile = useCallback(async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".epub")) {
      setError("Escolha um arquivo com extensão .epub.");
      return;
    }

    await runLoading("Abrindo seu livro...", async () => {
      const key = localLibraryKey(file);
      const progress = progressKey(file);
      const cached = await getBook(key).catch(() => null);
      const parsed = cached ?? await readEpub(file);
      const entry = await saveBook(
        { key, source: "local", sourceId: `local:${file.name}:${file.size}`, progressKey: progress, fileName: file.name },
        parsed,
      ).catch(() => null);
      showBook(parsed, entry, progress);
    });
  }, [runLoading, showBook]);

  const openFromDrive = useCallback(async () => {
    await runLoading("Abrindo do Google Drive...", async () => {
      const picked = await chooseDriveEpub();
      setDriveSignedIn(isSignedIn());
      if (!picked) return;
      const { file, download } = picked;
      const key = `drive:${file.id}:${file.modifiedTime}`;
      const progress = `ritmo-progress:drive:${file.id}`;
      let parsed = await getBook(key).catch(() => null);
      if (!parsed) {
        setLoadingLabel("Baixando o livro...");
        parsed = await readEpub(await download());
      }
      const entry = await saveBook(
        { key, source: "drive", sourceId: `drive:${file.id}`, progressKey: progress, fileName: file.name },
        parsed,
      ).catch(() => null);
      showBook(parsed, entry, progress);
    });
  }, [runLoading, showBook]);

  const openCached = useCallback(async (entry: LibraryEntry) => {
    await runLoading("Abrindo da biblioteca...", async () => {
      const parsed = await getBook(entry.key);
      if (!parsed) throw new Error("Este livro não está mais guardado. Abra o arquivo de novo.");
      await touchBook(entry.key).catch(() => undefined);
      showBook(parsed, entry, entry.progressKey);
    });
  }, [runLoading, showBook]);

  const forgetBook = async (entry: LibraryEntry) => {
    await removeBook(entry.key).catch(() => undefined);
    await refreshLibrary();
  };

  const onClearLibrary = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    try {
      await clearLibrary();
    } catch {
      setError("Não foi possível limpar a biblioteca.");
    }
    await refreshLibrary();
  };

  const onSignOut = () => {
    signOut();
    setDriveSignedIn(false);
  };

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void openFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setDragging(false);
    void openFile(event.dataTransfer.files[0]);
  };

  const onScroll = () => {
    if (!bookKey || showLibrary || !scrollRef.current) return;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      localStorage.setItem(
        bookKey,
        JSON.stringify({ chapterIndex: activeChapter, scrollTop: scrollRef.current?.scrollTop ?? 0 }),
      );
    }, 250);
  };

  const chooseChapter = (index: number) => {
    if (index < 0 || index >= chapterCount) return;
    setPlaying(false);
    setActiveChapter(index);
    localStorage.setItem(bookKey, JSON.stringify({ chapterIndex: index, scrollTop: 0 }));
    if (isMobileScreen()) setSidebarOpen(false);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setFullscreen(true);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      setError("Não foi possível ativar a tela cheia neste navegador.");
    }
  };

  const handleReaderKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "PageDown" && activeChapter < chapterCount - 1) chooseChapter(activeChapter + 1);
    if (event.key === "PageUp" && activeChapter > 0) chooseChapter(activeChapter - 1);
  };

  return (
    <main
      className={`app ${themeClass} ${fullscreen ? "fullscreen-mode" : ""} ${dragging ? "is-dragging" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={fileInputRef}
        className="visually-hidden"
        type="file"
        accept=".epub,application/epub+zip"
        onChange={onFileChange}
      />
      <header className="topbar">
        <a className="brand" href="/" aria-label="Ritmo, início">
          <span className="brand-mark"><span /></span>
          <span>ritmo<span className="brand-period">.</span></span>
        </a>
        <div className="topbar-right">
          <button
            className={`button button-outline button-compact ${showLibrary ? "is-active" : ""}`}
            onClick={() => { setConfirmClear(false); setShowLibrary((open) => !open); }}
            aria-pressed={showLibrary}
            title="Livros recentes"
          >
            <Icon name="library" size={16} />
            <span className="button-label">Biblioteca</span>
          </button>
          {driveEnabled && (
            <button className="button button-outline button-compact" onClick={() => void openFromDrive()} disabled={loading} title="Abrir do Google Drive">
              <Icon name="cloud" size={16} />
              <span className="button-label">Drive</span>
            </button>
          )}
          <button className="button button-outline" onClick={() => fileInputRef.current?.click()}>
            <Icon name="upload" size={16} />
            <span>Abrir EPUB</span>
          </button>
        </div>
      </header>

      <section className={`workspace ${sidebarOpen ? "" : "sidebar-collapsed"}`}>
        {sidebarOpen && (
          <button
            className="sidebar-backdrop"
            onClick={() => setSidebarOpen(false)}
            aria-label="Fechar painel de capítulos"
            tabIndex={-1}
          />
        )}
        <aside className="sidebar" id="reading-sidebar" aria-hidden={!sidebarOpen}>
          <div className="sidebar-heading">
            <div>
              <p className="eyebrow">ESPAÇO DE LEITURA</p>
              <h1>Seu ritmo,{" "}<br />sua leitura.</h1>
            </div>
            <div className="live-indicator" title="Seus livros ficam no dispositivo"><span /></div>
          </div>

          {book ? (
            <div className="book-card">
              <div className="book-cover"><Icon name="book" size={23} /></div>
              <div className="book-info">
                <strong>{book.title}</strong>
                <span>{chapterCount} {chapterCount === 1 ? "capítulo" : "capítulos"}</span>
              </div>
              <div className="book-progress" aria-label={`${Math.round(progress)}% dos capítulos`}>
                <span style={{ width: `${progress}%` }} />
              </div>
            </div>
          ) : (
            <button className="empty-book" onClick={() => fileInputRef.current?.click()}>
              <span className="empty-book-icon"><Icon name="upload" size={18} /></span>
              <span><strong>Nenhum livro aberto</strong><small>Escolha um EPUB para começar</small></span>
              <Icon name="chevron" size={17} />
            </button>
          )}

          <div className="section-title">
            <span>CAPÍTULOS</span>
            {book && <span className="chapter-count">{String(activeChapter + 1).padStart(2, "0")} / {String(chapterCount).padStart(2, "0")}</span>}
          </div>
          {book ? (
            <nav className="chapter-list" aria-label="Capítulos">
              {book.chapters.map((item, index) => (
                <button
                  key={item.id}
                  className={`chapter-item ${index === activeChapter ? "active" : ""}`}
                  onClick={() => chooseChapter(index)}
                  title={item.title}
                >
                  <span className="chapter-index">{String(index + 1).padStart(2, "0")}</span>
                  <span className="chapter-name">{item.title}</span>
                  {index === activeChapter && <span className="chapter-active-dot" />}
                </button>
              ))}
            </nav>
          ) : (
            <p className="empty-chapters">Os capítulos do livro aparecem aqui.</p>
          )}

          <div className="sidebar-footer">
            <span className="privacy-dot" />
            <a href={`${import.meta.env.BASE_URL}privacidade.html`}>Seus arquivos ficam só neste dispositivo</a>
          </div>
        </aside>

        <section className={`reader-panel ${themeClass}`}>
          <div className="reader-toolbar">
            <div className="reading-location">
              <span className={book ? "book-title" : "location-label"}>{book?.title ?? "LENDO AGORA"}</span>
              <strong>{chapter?.title ?? "Sua próxima leitura"}</strong>
            </div>
            <div className="toolbar-actions">
              {book && (
                <span className="chapter-progress">{String(activeChapter + 1).padStart(2, "0")} <i>/</i> {String(chapterCount).padStart(2, "0")}</span>
              )}
              <button
                className={`icon-button play-toggle ${playing ? "is-playing" : ""}`}
                onClick={() => setPlaying((current) => !current)}
                disabled={!book || showLibrary}
                aria-label={playing ? "Pausar rolagem" : "Iniciar rolagem"}
                title={playing ? "Pausar rolagem" : "Iniciar rolagem"}
              >
                <Icon name={playing ? "pause" : "play"} size={16} />
              </button>
              <details className="toolbar-popover speed-control" name="reader-controls">
                <summary className="icon-button" aria-label="Ajustar velocidade" title="Ajustar velocidade">
                  <Icon name="speed" size={17} />
                </summary>
                <div className="popover-panel">
                  <label className="range-control popover-range">
                    <span className="range-heading"><span>Velocidade</span><strong>{settings.speed}<small> px/s</small></strong></span>
                    <input
                      type="range"
                      min="8"
                      max="120"
                      step="1"
                      value={settings.speed}
                      onChange={(event) => setSettings((current) => ({ ...current, speed: Number(event.target.value) }))}
                      aria-label="Velocidade da rolagem"
                      style={{ "--range-progress": `${((settings.speed - 8) / 112) * 100}%` } as React.CSSProperties}
                    />
                    <span className="range-ends"><span>Lento</span><span>Rápido</span></span>
                  </label>
                </div>
              </details>
              <details className="toolbar-popover" name="reader-controls">
                <summary className="icon-button text-size-icon" aria-label="Ajustar tamanho da letra" title="Ajustar tamanho da letra">
                  Aa
                </summary>
                <div className="popover-panel">
                  <label className="range-control popover-range">
                    <span className="range-heading"><span>Tamanho da letra</span><strong>{settings.fontSize}<small> px</small></strong></span>
                    <input
                      type="range"
                      min={MIN_FONT_SIZE}
                      max={MAX_FONT_SIZE}
                      step="1"
                      value={settings.fontSize}
                      onChange={(event) => setSettings((current) => ({ ...current, fontSize: Number(event.target.value) }))}
                      aria-label="Tamanho da letra"
                      style={{ "--range-progress": `${((settings.fontSize - MIN_FONT_SIZE) / (MAX_FONT_SIZE - MIN_FONT_SIZE)) * 100}%` } as React.CSSProperties}
                    />
                    <span className="range-ends"><span>Pequena</span><span>Grande</span></span>
                  </label>
                </div>
              </details>
              <details className="toolbar-popover" name="reader-controls">
                <summary className="icon-button" aria-label="Escolher tema" title="Escolher tema">
                  <Icon name="theme" size={17} />
                </summary>
                <div className="popover-panel theme-popover">
                  <span className="popover-title">Tema de leitura</span>
                  <div className="theme-options">
                    {THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        className={`theme-option ${settings.theme === theme.id ? "selected" : ""}`}
                        onClick={() => setSettings((current) => ({ ...current, theme: theme.id }))}
                        aria-label={`Tema ${theme.label}`}
                        aria-pressed={settings.theme === theme.id}
                        title={theme.label}
                      >
                        <span style={{ backgroundColor: theme.background, color: theme.text }}>Aa</span>
                        <small>{theme.label}</small>
                        {settings.theme === theme.id && <i><Icon name="check" size={10} /></i>}
                      </button>
                    ))}
                  </div>
                </div>
              </details>
              <details className="toolbar-popover width-control" name="reader-controls">
                <summary className="icon-button" aria-label="Ajustar largura do texto" title="Ajustar largura do texto">
                  <Icon name="width" size={17} />
                </summary>
                <div className="popover-panel">
                  <label className="range-control popover-range">
                    <span className="range-heading"><span>Largura do texto</span><strong>{settings.textWidth}<small> px</small></strong></span>
                    <input
                      type="range"
                      min="520"
                      max="1100"
                      step="20"
                      value={settings.textWidth}
                      onChange={(event) => setSettings((current) => ({ ...current, textWidth: Number(event.target.value) }))}
                      aria-label="Largura do texto"
                      style={{ "--range-progress": `${((settings.textWidth - 520) / 580) * 100}%` } as React.CSSProperties}
                    />
                    <span className="range-ends"><span>Compacta</span><span>Ampla</span></span>
                  </label>
                </div>
              </details>
              <button
                className="icon-button sidebar-toggle"
                onClick={() => setSidebarOpen((open) => !open)}
                aria-label={sidebarOpen ? "Recolher painel lateral" : "Expandir painel lateral"}
                aria-expanded={sidebarOpen}
                aria-controls="reading-sidebar"
                title={sidebarOpen ? "Recolher painel lateral" : "Expandir painel lateral"}
              >
                <Icon name="panel" size={17} />
              </button>
              <button className="icon-button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Sair da tela cheia" : "Tela cheia"} title={fullscreen ? "Sair da tela cheia" : "Tela cheia"}>
                <Icon name="expand" size={17} />
              </button>
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button aria-label="Fechar mensagem" onClick={() => setError("")}><Icon name="close" size={16} /></button>
            </div>
          )}

          <div
            ref={scrollRef}
            className="reading-viewport"
            onScroll={onScroll}
            onKeyDown={handleReaderKeyDown}
            tabIndex={0}
            aria-label="Texto do livro"
          >
            {showLibrary ? (
              <div className="library">
                <div className="library-header">
                  <div>
                    <p className="eyebrow">BIBLIOTECA</p>
                    <h2>Livros recentes</h2>
                  </div>
                  <button className="icon-button" onClick={() => setShowLibrary(false)} aria-label="Fechar biblioteca" title="Fechar biblioteca">
                    <Icon name="close" size={17} />
                  </button>
                </div>
                <p className="library-note">Guardados neste dispositivo. Abrem sem internet e sem entrar no Google.</p>
                {library.length ? (
                  <ul className="library-list">
                    {library.map((entry) => (
                      <li key={entry.key} className={entry.key === libraryKey ? "current" : ""}>
                        <button className="library-item" onClick={() => void openCached(entry)} disabled={loading}>
                          <span className="library-cover"><Icon name={entry.source === "drive" ? "cloud" : "book"} size={18} /></span>
                          <span className="library-info">
                            <strong>{entry.title}</strong>
                            <small>
                              {entry.source === "drive" ? "Google Drive" : "Arquivo local"} · {entry.chapterCount} {entry.chapterCount === 1 ? "capítulo" : "capítulos"} · {formatDate(entry.openedAt)}
                            </small>
                          </span>
                        </button>
                        <button className="icon-button library-remove" onClick={() => void forgetBook(entry)} aria-label={`Remover ${entry.title} da biblioteca`} title="Remover da biblioteca">
                          <Icon name="trash" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="library-empty">Nenhum livro guardado ainda. Os livros que você abrir aparecem aqui.</p>
                )}
                <div className="library-actions">
                  <button className="button button-outline" onClick={() => fileInputRef.current?.click()} disabled={loading}>
                    <Icon name="upload" size={16} /> Abrir EPUB
                  </button>
                  {driveEnabled && (
                    <button className="button button-outline" onClick={() => void openFromDrive()} disabled={loading}>
                      <Icon name="cloud" size={16} /> Abrir do Drive
                    </button>
                  )}
                  {library.length > 0 && (
                    <button className={`button button-outline button-danger ${confirmClear ? "is-confirming" : ""}`} onClick={() => void onClearLibrary()}>
                      <Icon name="trash" size={16} /> {confirmClear ? "Confirmar: apagar tudo" : "Limpar biblioteca"}
                    </button>
                  )}
                  {driveSignedIn && (
                    <button className="button button-outline" onClick={onSignOut}>Sair do Google</button>
                  )}
                </div>
                {loading && <p className="library-loading" role="status">{loadingLabel}</p>}
              </div>
            ) : chapter ? (
              <article className="reading-content" style={{ fontSize: `${settings.fontSize}px`, maxWidth: `${settings.textWidth}px` }}>
                <div className="chapter-kicker">CAPÍTULO {String(activeChapter + 1).padStart(2, "0")}</div>
                <h2>{chapter.title}</h2>
                <div className="chapter-rule"><span /></div>
                {chapter.paragraphs.map((paragraph, index) => {
                  if (paragraph.kind === "heading") {
                    if (index === 0 && paragraph.text === chapter.title) return null;
                    return <h3 key={index}>{paragraph.text}</h3>;
                  }
                  if (paragraph.kind === "quote") return <blockquote key={index}>{paragraph.text}</blockquote>;
                  if (paragraph.kind === "list") return <p className="list-paragraph" key={index}><span>·</span>{paragraph.text}</p>;
                  return <p key={index}>{paragraph.text}</p>;
                })}
                <div className="chapter-end">
                  <span />
                  <p>Fim do capítulo</p>
                  {activeChapter < chapterCount - 1 && (
                    <button onClick={() => chooseChapter(activeChapter + 1)}>
                      Próximo capítulo <Icon name="chevron" size={15} />
                    </button>
                  )}
                </div>
              </article>
            ) : (
              <div className="welcome">
                <div className="welcome-orbit orbit-one" />
                <div className="welcome-orbit orbit-two" />
                <div className="welcome-icon"><Icon name="book" size={29} /></div>
                <p className="eyebrow">UM ESPAÇO FEITO PARA VOCÊ</p>
                <h2>Encontre o seu<br /><em>ritmo de leitura.</em></h2>
                <p className="welcome-copy">Abra um livro EPUB e transforme a leitura em uma experiência mais fluida, confortável e no seu tempo.</p>
                <div className="welcome-actions">
                  <button className="button button-primary" onClick={() => fileInputRef.current?.click()} disabled={loading}>
                    <Icon name="upload" size={17} />
                    {loading ? loadingLabel || "Abrindo seu livro..." : "Escolher um EPUB"}
                  </button>
                  {driveEnabled && (
                    <button className="button button-outline welcome-drive" onClick={() => void openFromDrive()} disabled={loading}>
                      <Icon name="cloud" size={17} />
                      Abrir do Google Drive
                    </button>
                  )}
                </div>
                <span className="supported-format">Compatível com arquivos .EPUB</span>
                <nav className="legal-links" aria-label="Informações legais">
                  <a className="privacy-link" href={`${import.meta.env.BASE_URL}privacidade.html`}>Política de privacidade</a>
                  <span aria-hidden="true">·</span>
                  <a className="privacy-link" href={`${import.meta.env.BASE_URL}termos.html`}>Termos de serviço</a>
                </nav>
                {library.length > 0 && (
                  <div className="welcome-recent">
                    <span className="welcome-recent-title">CONTINUE LENDO</span>
                    {library.slice(0, 3).map((entry) => (
                      <button key={entry.key} className="welcome-recent-item" onClick={() => void openCached(entry)} disabled={loading}>
                        <Icon name={entry.source === "drive" ? "cloud" : "book"} size={15} />
                        <span title={entry.title}>{entry.title.length > 80 ? `${entry.title.slice(0, 79).trimEnd()}…` : entry.title}</span>
                        <Icon name="chevron" size={14} />
                      </button>
                    ))}
                    {library.length > 3 && (
                      <button className="welcome-recent-more" onClick={() => setShowLibrary(true)}>Ver todos ({library.length})</button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

        </section>
      </section>

      {dragging && <div className="drop-overlay"><div><Icon name="upload" size={28} /><strong>Solte seu EPUB aqui</strong><span>Seu livro será aberto neste dispositivo</span></div></div>}
    </main>
  );
}
