import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Camera,
  Crosshair,
  ExternalLink,
  Globe,
  Hand,
  Layers,
  Laptop,
  Pin,
  Plus,
  RotateCw,
  Send,
  Smartphone,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrowserAgentActionLog,
  BrowserPageContext,
  DevTerminalLogEntry,
} from '../../types/app';

export interface BrowserTabItem {
  id: string;
  title: string;
  initialUrl: string;
  url: string;
}

interface KimaBrowserPaneProps {
  initialUrl?: string;
  logs?: DevTerminalLogEntry[];
  browserActions?: BrowserAgentActionLog[];
  onAskAboutPage: (context: BrowserPageContext) => void;
  onAttachScreenshot?: () => void;
  onBrowserContextChange?: (context: BrowserPageContext | null) => void;
}

interface WebviewElementLike extends HTMLElement {
  src: string;
  loadURL?: (url: string) => Promise<void>;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  getTitle: () => string;
  getURL: () => string;
  executeJavaScript: (code: string) => Promise<unknown>;
}

function classifyBrowserTarget(
  raw: string
):
  | { kind: 'empty'; url: 'about:blank' }
  | { kind: 'local'; url: string }
  | { kind: 'external'; url: string }
  | { kind: 'blocked' } {
  const clean = raw.trim();
  if (!clean || clean === 'about:blank') {
    return { kind: 'empty', url: 'about:blank' };
  }
  if (/^(?:javascript|data|vbscript|file|blob):/i.test(clean)) {
    return { kind: 'blocked' };
  }
  if (/^localhost(:\d+)?(?:\/.*)?$/i.test(clean) || /^127\.0\.0\.1(:\d+)?(?:\/.*)?$/.test(clean)) {
    return { kind: 'local', url: `http://${clean}` };
  }
  try {
    const parsed = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return { kind: 'local', url: parsed.toString() };
    }
    if (clean.includes('.') && !clean.includes(' ')) {
      return { kind: 'external', url: `https://${parsed.hostname}${parsed.pathname}${parsed.search}` };
    }
  } catch {
    // search query
  }
  return {
    kind: 'external',
    url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`,
  };
}

export const KimaBrowserPane: React.FC<KimaBrowserPaneProps> = ({
  initialUrl = '',
  logs = [],
  browserActions = [],
  onAskAboutPage,
  onAttachScreenshot,
  onBrowserContextChange,
}) => {
  const initialClassified = classifyBrowserTarget(initialUrl);
  const normalizedInitial =
    initialClassified.kind === 'local' ? initialClassified.url : '';
  const [tabs, setTabs] = useState<BrowserTabItem[]>([
    {
      id: 'btab-1',
      title: 'Local Preview',
      initialUrl: normalizedInitial || 'about:blank',
      url: normalizedInitial,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('btab-1');
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const [addressDraft, setAddressDraft] = useState(activeTab.url);
  const [externalNotice, setExternalNotice] = useState<string | null>(null);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadStatus, setLoadStatus] = useState<'idle' | 'starting' | 'loading' | 'ready' | 'error'>(
    normalizedInitial ? 'starting' : 'idle'
  );
  const [loadErrorDesc, setLoadErrorDesc] = useState<string | null>(null);
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [logsOpen, setLogsOpen] = useState(false);
  const [agentLogOpen, setAgentLogOpen] = useState(false);
  const [humanControlActive, setHumanControlActive] = useState(false);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [annotatedPins, setAnnotatedPins] = useState<
    Array<{
      pinNumber: number;
      selector: string;
      tagName: string;
      componentName?: string;
      width: number;
      height: number;
      textExcerpt: string;
      stylesSummary: string;
      note: string;
    }>
  >([]);
  const [logFilter, setLogFilter] = useState<'all' | 'stdout' | 'stderr'>('all');
  const [logQuery, setLogQuery] = useState('');
  const [highlightedText, setHighlightedText] = useState('');

  const webviewRef = useRef<WebviewElementLike | null>(null);

  const probeAndLoadLocalUrl = async (target: string, tabId = activeTab.id) => {
    const clean = target.trim();
    if (!clean || clean === 'about:blank') {
      setIsLoading(false);
      setLoadStatus('idle');
      setLoadErrorDesc(null);
      return;
    }

    setAddressDraft(clean);
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, url: clean, initialUrl: clean } : t))
    );

    const probeFn = window.kimaAPI?.code?.probeUrl;
    if (probeFn) {
      setIsLoading(false);
      setLoadStatus('starting');
      setLoadErrorDesc(null);
      let serverReady = false;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          const probe = await probeFn(clean);
          if (probe.ok) {
            serverReady = true;
            break;
          }
        } catch {
          // retry until local dev server binds port
        }
        if (attempt < 5) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      if (!serverReady) {
        setIsLoading(false);
        setLoadStatus('error');
        setLoadErrorDesc(`No local dev server responded at ${clean}`);
        return;
      }
    }

    setIsLoading(true);
    setLoadStatus('loading');
    setLoadErrorDesc(null);

    if (webviewRef.current) {
      if (typeof webviewRef.current.loadURL === 'function') {
        void webviewRef.current.loadURL(clean).catch((err) => {
          console.debug('[KimaBrowserPane] loadURL error:', err);
        });
      } else {
        webviewRef.current.src = clean;
      }
    }
  };

  useEffect(() => {
    const unsub = window.kimaAPI?.app.onExternalRedirect((url) => {
      setExternalNotice(`Opened in default browser: ${url}`);
    });
    return () => unsub?.();
  }, []);

  useEffect(() => {
    const classified = classifyBrowserTarget(initialUrl);
    if (classified.kind === 'empty') {
      if (!activeTab.url) {
        setIsLoading(false);
        setLoadStatus('idle');
        setLoadErrorDesc(null);
      }
      return;
    }
    if (classified.kind === 'external') {
      void window.kimaAPI?.app.openExternal(classified.url);
      setExternalNotice(
        'External websites open in your default Windows browser. Built-in preview stays local.'
      );
      return;
    }
    if (classified.kind === 'local' && classified.url !== activeTab.url) {
      void probeAndLoadLocalUrl(classified.url, activeTab.id);
    } else if (classified.kind === 'local' && loadStatus === 'loading' && !isLoading) {
      void probeAndLoadLocalUrl(classified.url, activeTab.id);
    }
  }, [initialUrl]);

  useEffect(() => {
    setAddressDraft(activeTab.url);
  }, [activeTab.id, activeTab.url]);

  const extractPageSnapshot = async (): Promise<BrowserPageContext | null> => {
    const wv = webviewRef.current;
    if (!wv) return null;
    try {
      const payload = (await wv.executeJavaScript(
        `(() => ({
          title: document.title || location.hostname || 'Web Page',
          url: location.href,
          selection: (window.getSelection()?.toString() || '').trim(),
          content: (document.body?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 12000)
        }))()`
      )) as (BrowserPageContext & { selection?: string }) | null;
      if (payload?.selection) setHighlightedText(payload.selection);
      return payload;
    } catch {
      return {
        title: activeTab.title || 'Web Page',
        url: activeTab.url,
        content: '',
      };
    }
  };

  const webviewMounted = Boolean(
    activeTab.url &&
      loadStatus !== 'idle' &&
      loadStatus !== 'starting' &&
      loadStatus !== 'error'
  );

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || !webviewMounted) return;

    const handleStart = () => {
      setIsLoading(true);
      setLoadStatus('loading');
      setLoadErrorDesc(null);
    };
    const handleFail = (ev: Event & { errorDescription?: string; errorCode?: number }) => {
      if (ev.errorCode === -3) return;
      setIsLoading(false);
      setLoadStatus('error');
      setLoadErrorDesc(ev.errorDescription || 'Page could not be loaded.');
    };
    const handleStop = () => {
      setIsLoading(false);
      setLoadStatus((prev) => (prev === 'error' ? 'error' : 'ready'));
      void wv
        .executeJavaScript(
          `(() => {
            if (!document.getElementById('__kima_dark_scrollbars')) {
              const st = document.createElement('style');
              st.id = '__kima_dark_scrollbars';
              st.textContent = 'html { color-scheme: dark !important; } ::-webkit-scrollbar { width: 6px; height: 6px; } ::-webkit-scrollbar-track { background: #191918 !important; } ::-webkit-scrollbar-thumb { background: #353532 !important; border-radius: 999px; } * { scrollbar-width: thin; scrollbar-color: #353532 #191918; }';
              document.head?.appendChild(st);
            }
          })()`
        )
        .catch(() => {});
      try {
        setCanBack(wv.canGoBack());
        setCanForward(wv.canGoForward());
        const nextUrl = wv.getURL?.() || activeTab.url;
        const nextTitle = wv.getTitle?.() || nextUrl;
        setAddressDraft(nextUrl);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTab.id ? { ...t, url: nextUrl, title: nextTitle } : t
          )
        );
        void extractPageSnapshot().then((ctx) => onBrowserContextChange?.(ctx));
      } catch {
        // ignore before initial ready
      }
    };

    wv.addEventListener('did-start-loading', handleStart);
    wv.addEventListener('did-fail-load', handleFail as EventListener);
    wv.addEventListener('did-stop-loading', handleStop);
    wv.addEventListener('dom-ready', handleStop);

    const safetyTimer = window.setTimeout(() => {
      void wv
        .executeJavaScript('document.readyState')
        .then((rs) => {
          if (rs === 'complete' || rs === 'interactive') {
            handleStop();
          }
        })
        .catch(() => {});
    }, 1200);

    return () => {
      window.clearTimeout(safetyTimer);
      wv.removeEventListener('did-start-loading', handleStart);
      wv.removeEventListener('did-fail-load', handleFail as EventListener);
      wv.removeEventListener('did-stop-loading', handleStop);
      wv.removeEventListener('dom-ready', handleStop);
    };
  }, [activeTab.id, webviewMounted]);

  // Visual Annotate Mode inside <webview>: monochrome hover outline, click/shift-click, arrow nav, dblclick text edit, numbered pins
  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv || loadStatus !== 'ready') return;

    const enableScript = `(() => {
      if (window.__kimaAnnotateActive) return;
      window.__kimaAnnotateActive = true;
      window.__kimaPins = window.__kimaPins || [];
      const box = document.createElement('div');
      box.id = '__kima_ann_hover';
      box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:1.5px solid #F5F5F4;background:rgba(245,245,244,0.08);display:none;box-sizing:border-box;';
      const badge = document.createElement('div');
      badge.id = '__kima_ann_badge';
      badge.dir = 'ltr';
      badge.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#191918;color:#F5F5F4;border:1px solid rgba(255,255,255,0.22);border-radius:6px;padding:2px 6px;font:11px/1.3 monospace;display:none;white-space:nowrap;direction:ltr;unicode-bidi:isolate;';
      document.body.appendChild(box);
      document.body.appendChild(badge);

      const getSelector = (el) => {
        if (!el || el.nodeType !== 1) return '';
        if (el.id) return '#' + CSS.escape(el.id);
        const cls = typeof el.className === 'string'
          ? el.className.trim().split(/\\s+/).filter(c => c && !c.startsWith('__kima')).slice(0, 2).join('.')
          : '';
        return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
      };

      const findReactComp = (el) => {
        const key = Object.keys(el).find(k => k.startsWith('__reactFiber'));
        let fiber = key ? el[key] : null;
        let steps = 0;
        while (fiber && steps < 12) {
          if (typeof fiber.type === 'function' && fiber.type.name) return fiber.type.name;
          fiber = fiber.return;
          steps++;
        }
        return '';
      };

      const onMove = (e) => {
        if (!window.__kimaAnnotateActive) return;
        const target = e.target;
        if (!target || String(target.id || '').startsWith('__kima_')) return;
        const r = target.getBoundingClientRect();
        box.style.display = 'block';
        box.style.left = r.left + 'px';
        box.style.top = r.top + 'px';
        box.style.width = r.width + 'px';
        box.style.height = r.height + 'px';
        badge.style.display = 'block';
        badge.style.left = Math.max(4, r.left) + 'px';
        badge.style.top = Math.max(4, r.top - 22) + 'px';
        badge.textContent = getSelector(target) + ' (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')';
      };

      const capturePin = (el, noteText) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const num = window.__kimaPins.length + 1;
        const pinEl = document.createElement('div');
        pinEl.className = '__kima_pin_badge';
        pinEl.dir = 'ltr';
        pinEl.textContent = '#' + num;
        pinEl.style.cssText = 'position:fixed;z-index:2147483647;background:#F5F5F4;color:#191918;font:700 11px/1 monospace;padding:3px 6px;border-radius:999px;border:1px solid #191918;pointer-events:none;direction:ltr;left:' + Math.max(4, r.left) + 'px;top:' + Math.max(4, r.top) + 'px;';
        document.body.appendChild(pinEl);
        const rec = {
          pinNumber: num,
          selector: getSelector(el),
          tagName: el.tagName.toLowerCase(),
          componentName: findReactComp(el),
          width: Math.round(r.width),
          height: Math.round(r.height),
          textExcerpt: (el.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 200),
          stylesSummary: 'color:' + cs.color + '; bg:' + cs.backgroundColor + '; font:' + cs.fontSize,
          note: noteText || ''
        };
        window.__kimaPins.push(rec);
        window.__kimaSelectedEl = el;
      };

      const onClick = (e) => {
        if (!window.__kimaAnnotateActive) return;
        const target = e.target;
        if (!target || String(target.id || '').startsWith('__kima_')) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.shiftKey) {
          document.querySelectorAll('.__kima_pin_badge').forEach(p => p.remove());
          window.__kimaPins = [];
        }
        capturePin(target, '');
      };

      const onDblClick = (e) => {
        if (!window.__kimaAnnotateActive) return;
        const target = e.target;
        if (!target || String(target.id || '').startsWith('__kima_')) return;
        e.preventDefault();
        e.stopPropagation();
        target.contentEditable = 'true';
        target.focus();
      };

      const onKey = (e) => {
        if (!window.__kimaAnnotateActive || !window.__kimaSelectedEl) return;
        if (e.key === 'ArrowUp' && window.__kimaSelectedEl.parentElement) {
          e.preventDefault();
          capturePin(window.__kimaSelectedEl.parentElement, 'Parent container');
        } else if (e.key === 'ArrowDown' && window.__kimaSelectedEl.firstElementChild) {
          e.preventDefault();
          capturePin(window.__kimaSelectedEl.firstElementChild, 'Child element');
        }
      };

      window.__kimaAnnotateHandlers = { onMove, onClick, onDblClick, onKey };
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('click', onClick, true);
      document.addEventListener('dblclick', onDblClick, true);
      document.addEventListener('keydown', onKey, true);
    })()`;

    const disableScript = `(() => {
      window.__kimaAnnotateActive = false;
      const h = window.__kimaAnnotateHandlers;
      if (h) {
        document.removeEventListener('mousemove', h.onMove, true);
        document.removeEventListener('click', h.onClick, true);
        document.removeEventListener('dblclick', h.onDblClick, true);
        document.removeEventListener('keydown', h.onKey, true);
      }
      document.getElementById('__kima_ann_hover')?.remove();
      document.getElementById('__kima_ann_badge')?.remove();
      document.querySelectorAll('.__kima_pin_badge').forEach(p => p.remove());
      window.__kimaPins = [];
    })()`;

    if (annotateMode) {
      void wv.executeJavaScript(enableScript).catch(() => {});
      const poll = window.setInterval(() => {
        void wv
          .executeJavaScript(`JSON.stringify(window.__kimaPins || [])`)
          .then((jsonStr) => {
            if (typeof jsonStr === 'string') {
              const parsed = JSON.parse(jsonStr) as typeof annotatedPins;
              setAnnotatedPins(parsed);
            }
          })
          .catch(() => {});
      }, 350);
      return () => {
        window.clearInterval(poll);
      };
    } else {
      void wv.executeJavaScript(disableScript).catch(() => {});
      setAnnotatedPins([]);
    }
  }, [annotateMode, loadStatus, activeTab.id]);

  // Poll text selection inside active webview to power Highlight-to-Ask floating bar cleanly
  useEffect(() => {
    const id = window.setInterval(() => {
      const wv = webviewRef.current;
      if (!wv || loadStatus !== 'ready') return;
      void wv
        .executeJavaScript(`(window.getSelection()?.toString() || '').trim().slice(0, 600)`)
        .then((sel) => {
          setHighlightedText(typeof sel === 'string' ? sel : '');
        })
        .catch(() => {});
    }, 1200);
    return () => window.clearInterval(id);
  }, [loadStatus, activeTab.id]);

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const classified = classifyBrowserTarget(addressDraft);
    if (classified.kind === 'empty') {
      setExternalNotice(null);
      setIsLoading(false);
      setLoadStatus('idle');
      setLoadErrorDesc(null);
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, url: '', initialUrl: 'about:blank' } : t))
      );
      return;
    }
    if (classified.kind === 'blocked') {
      setExternalNotice('Blocked unsupported address scheme.');
      setAddressDraft(activeTab.url);
      return;
    }
    if (classified.kind === 'external') {
      void window.kimaAPI?.app.openExternal(classified.url);
      setExternalNotice(
        'External sites open in your default Windows browser. Built-in preview is restricted to localhost / 127.0.0.1.'
      );
      setAddressDraft(activeTab.url);
      return;
    }
    setExternalNotice(null);
    void probeAndLoadLocalUrl(classified.url, activeTab.id);
  };

  const handleNewTab = () => {
    const id = `btab-${Date.now().toString(36)}`;
    const next: BrowserTabItem = {
      id,
      title: 'Local Preview',
      initialUrl: 'about:blank',
      url: '',
    };
    setTabs((prev) => [...prev, next]);
    setActiveTabId(id);
    setIsLoading(false);
    setLoadStatus('idle');
    setLoadErrorDesc(null);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const filteredLogs = useMemo(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter !== 'all' && entry.stream !== logFilter) return false;
      if (!q) return true;
      return entry.text.toLowerCase().includes(q);
    });
  }, [logs, logFilter, logQuery]);

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#191918]">
      {/* Browser Tab Strip */}
      <div className="px-2.5 pt-1.5 pb-1 border-b border-white/[0.06] bg-[#161615] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1">
          {tabs.map((tab) => {
            const isCurrent = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => setActiveTabId(tab.id)}
                className={`group flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[12px] cursor-pointer shrink-0 max-w-[165px] transition-colors ${
                  isCurrent
                    ? 'bg-[#262624] text-[#F5F5F4] border border-white/[0.10]'
                    : 'text-[#9B9B96] hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Globe className="w-3 h-3 text-[#A8A29E] shrink-0" />
                <span className="truncate">{tab.title || 'New Tab'}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCloseTab(tab.id);
                    }}
                    aria-label="Close browser tab"
                    className="opacity-60 hover:opacity-100 p-0.5 rounded hover:bg-white/[0.08] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={handleNewTab}
            aria-label="New browser tab"
            title="New tab"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9B9B96] hover:text-white hover:bg-white/[0.06] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {tabs.length > 1 && (
            <button
              type="button"
              onClick={() =>
                onAskAboutPage({
                  title: `Cross-Tab Context (${tabs.length} tabs)`,
                  url: activeTab.url,
                  content: tabs
                    .map((t, i) => `Tab ${i + 1}: ${t.title} (${t.url})`)
                    .join('\n'),
                })
              }
              title="Synthesize across all open browser tabs"
              className="h-6 px-2 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-[#DEDED9] inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-3 h-3 text-[#A8A29E]" />
              <span>All Open Tabs</span>
            </button>
          )}
        </div>
      </div>

      {/* Navigation, Address Bar, Viewport & Camera */}
      <form
        onSubmit={handleNavigate}
        className="px-2 py-2 border-b border-white/[0.06] bg-[#1C1C1A] flex items-center gap-1 shrink-0 min-w-0 overflow-hidden"
      >
        <button
          type="button"
          disabled={!canBack}
          onClick={() => webviewRef.current?.goBack()}
          aria-label="Browser back"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#D4D4CE] disabled:text-[#5F5F58] hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canForward}
          onClick={() => webviewRef.current?.goForward()}
          aria-label="Browser forward"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#D4D4CE] disabled:text-[#5F5F58] hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => webviewRef.current?.reload()}
          aria-label="Reload page"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#D4D4CE] hover:bg-white/[0.08] cursor-pointer shrink-0"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
        </button>

        <input
          type="text"
          aria-label="Browser URL"
          value={addressDraft}
          onChange={(e) => setAddressDraft(e.target.value)}
          placeholder="http://127.0.0.1:5173..."
          className="flex-1 min-w-[70px] h-7 px-2.5 rounded-lg bg-[#141413] border border-white/[0.09] focus:border-white/[0.22] text-[11.5px] font-mono text-[#F5F5F4] outline-none"
        />

        {browserActions.length > 0 && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setAgentLogOpen((o) => !o)}
              data-testid="browser-agent-badge"
              className="h-7 px-2 rounded-lg bg-[#262624] border border-white/[0.08] text-[11px] text-[#E7E5E4] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Bot className="w-3 h-3 text-[#A8A29E]" />
              <span>Agent ({browserActions.length})</span>
            </button>
            {agentLogOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-72 max-h-56 overflow-y-auto rounded-xl bg-[#222220] border border-white/[0.11] shadow-[0_20px_48px_rgba(0,0,0,0.68)] p-2 z-50 space-y-1">
                <div className="text-[11px] font-medium text-[#F5F5F4] px-1">
                  Browser Agent Steps
                </div>
                {browserActions.map((act, idx) => (
                  <div
                    key={act.id || idx}
                    className="px-2 py-1 rounded-lg bg-[#191918] border border-white/[0.06] flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="truncate text-[#E7E5E4]">
                      {act.action}: {act.target || act.detail || 'page'}
                    </span>
                    <span className="text-[10px] font-mono text-[#A8A29E] shrink-0">
                      {typeof act.durationMs === 'number'
                        ? `${act.durationMs}ms`
                        : act.ok
                          ? 'ok'
                          : 'failed'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          data-testid="browser-take-control-btn"
          onClick={() => {
            const next = !humanControlActive;
            setHumanControlActive(next);
            void window.kimaAPI?.code?.takeBrowserControl?.(next);
          }}
          title="Pause Browser Agent automation and interact manually"
          className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            humanControlActive
              ? 'bg-[#F5F5F4] text-[#191918] font-medium'
              : 'bg-white/[0.05] text-[#D4D4CE] hover:bg-white/[0.10]'
          }`}
        >
          <Hand className="w-3 h-3" />
          <span className="hidden lg:inline">
            {humanControlActive ? 'Resume Agent' : 'Take Control'}
          </span>
        </button>

        <button
          type="button"
          data-testid="browser-annotate-btn"
          onClick={() => setAnnotateMode((p) => !p)}
          title="Visual Design Mode: inspect DOM, edit text live, and drop numbered pins"
          className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap ${
            annotateMode
              ? 'bg-[#F5F5F4] text-[#191918] font-medium'
              : 'bg-white/[0.05] text-[#D4D4CE] hover:bg-white/[0.10]'
          }`}
        >
          <Crosshair className="w-3 h-3" />
          <span className="hidden sm:inline">Annotate</span>
        </button>

        {/* Desktop / Mobile Responsive Toggle */}
        <div className="inline-flex items-center p-0.5 rounded-lg bg-[#141413] border border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => setViewportMode('desktop')}
            title="Desktop viewport"
            aria-label="Desktop viewport"
            className={`w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
              viewportMode === 'desktop' ? 'bg-[#32322F] text-white' : 'text-[#8E8E87]'
            }`}
          >
            <Laptop className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setViewportMode('mobile')}
            title="Mobile viewport"
            aria-label="Mobile viewport"
            className={`w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
              viewportMode === 'mobile' ? 'bg-[#32322F] text-white' : 'text-[#8E8E87]'
            }`}
          >
            <Smartphone className="w-3 h-3" />
          </button>
        </div>

        {/* Camera Capture Button */}
        {onAttachScreenshot && (
          <button
            type="button"
            onClick={onAttachScreenshot}
            title="Capture screenshot to composer"
            aria-label="Capture screenshot"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#DEDED9] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setLogsOpen((p) => !p)}
          title="Toggle server & console logs"
          aria-label="Toggle logs filter"
          className={`h-7 px-2 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0 ${
            logsOpen ? 'bg-[#32322F] text-white' : 'text-[#B5B5AE] hover:bg-white/[0.08]'
          }`}
        >
          <Terminal className="w-3 h-3" />
          <span className="hidden md:inline">Logs</span>
        </button>

        <button
          type="button"
          onClick={() => {
            void extractPageSnapshot().then((ctx) => {
              if (ctx) onAskAboutPage(ctx);
            });
          }}
          className="h-7 px-2.5 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Send className="w-3 h-3" />
          <span className="hidden sm:inline">Ask KIMA</span>
        </button>

        <button
          type="button"
          onClick={() => void window.kimaAPI?.app.openExternal(activeTab.url)}
          title="Open in default Windows browser"
          aria-label="Open in default browser"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </form>

      {externalNotice && (
        <div
          data-testid="browser-external-notice"
          className="px-3 py-1.5 bg-[#222220] border-b border-white/[0.08] flex items-center justify-between gap-2 text-[11.5px] text-[#E7E5E4] shrink-0"
        >
          <span className="truncate">{externalNotice}</span>
          <button
            type="button"
            onClick={() => setExternalNotice(null)}
            aria-label="Dismiss notice"
            className="text-[#A8A29E] hover:text-[#F5F5F4] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {annotateMode && (
        <div
          data-testid="browser-annotate-bar"
          className="px-3 py-1.5 bg-[#1C1C1A] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11.5px] shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
            {annotatedPins.length === 0 ? (
              <span className="text-[#A8A29E]">
                Click an element to inspect (Shift+Click multi-pin · Arrows up/down · Dbl-click to test text edit)
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {annotatedPins.map((p) => (
                  <span
                    key={p.pinNumber}
                    className="px-2 py-0.5 rounded-md bg-[#2A2A27] border border-white/[0.12] font-mono text-[11px] text-[#F5F5F4]"
                  >
                    #{p.pinNumber} {p.selector} ({p.width}×{p.height})
                  </span>
                ))}
              </div>
            )}
          </div>
          {annotatedPins.length > 0 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const summary = annotatedPins
                    .map(
                      (p) =>
                        `Pin #${p.pinNumber}: selector=${p.selector}${
                          p.componentName ? ` react=${p.componentName}` : ''
                        } size=${p.width}x${p.height} (${p.stylesSummary}) text="${p.textExcerpt}"`
                    )
                    .join('\n');
                  onAskAboutPage({
                    title: `Visual Selection (${annotatedPins.length} pin${annotatedPins.length > 1 ? 's' : ''})`,
                    url: activeTab.url,
                    content: summary,
                  });
                }}
                data-testid="annotate-inject-btn"
                className="h-6 px-2.5 rounded-md bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Send className="w-3 h-3" />
                <span>Send to Chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void webviewRef.current
                    ?.executeJavaScript(
                      `document.querySelectorAll('.__kima_pin_badge').forEach(p=>p.remove()); window.__kimaPins=[];`
                    )
                    .catch(() => {});
                  setAnnotatedPins([]);
                }}
                aria-label="Clear pins"
                className="w-6 h-6 rounded-md text-[#A8A29E] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Isolated Chromium WebView Surface */}
      <div
        data-browser-loaded={loadStatus}
        className="flex-1 min-h-0 min-w-0 bg-[#141413] relative flex items-center justify-center overflow-hidden"
      >
        <div
          className={`transition-all duration-200 relative ${
            viewportMode === 'mobile'
              ? 'w-[375px] max-w-full h-[calc(100%-16px)] my-2 rounded-xl overflow-hidden border border-white/[0.16] shadow-2xl bg-[#191918]'
              : 'w-full h-full'
          }`}
        >
          {activeTab.url &&
            loadStatus !== 'idle' &&
            loadStatus !== 'starting' &&
            loadStatus !== 'error' &&
            React.createElement('webview', {
              ref: (el: unknown) => {
                webviewRef.current = el as WebviewElementLike | null;
              },
              key: activeTab.id,
              src: activeTab.initialUrl,
              partition: 'persist:kima-browser',
              allowpopups: 'false',
              style: { width: '100%', height: '100%', backgroundColor: '#191918' },
            })}
        </div>

        {/* Empty Idle State when no dev server is running */}
        {loadStatus === 'idle' && (
          <div
            data-browser-empty="true"
            className="absolute inset-0 bg-[#191918] flex flex-col items-center justify-center gap-2.5 px-6 text-center"
          >
            <div className="w-10 h-10 rounded-xl bg-[#222220] border border-white/[0.08] flex items-center justify-center text-[#F5F5F4]">
              <Globe className="w-5 h-5 text-[#A8A29E]" />
            </div>
            <div className="text-[13.5px] font-medium text-[#F5F5F4]">
              No local dev server running
            </div>
            <p className="text-[12px] text-[#A8A29E] max-w-[320px] leading-relaxed">
              Ask KIMA to start a dev server or enter a local address above (for example{' '}
              <span className="font-mono text-[#F5F5F4]">http://127.0.0.1:5173</span>) to preview here.
            </p>
          </div>
        )}

        {/* Highlight-to-Ask Floating Action Bar */}
        {highlightedText && (
          <div
            data-testid="highlight-to-ask-bar"
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[#222220] border border-white/[0.16] px-3.5 py-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.65)] flex items-center gap-2.5 max-w-[90%]"
          >
            <span className="text-[11.5px] text-[#F5F5F4] truncate max-w-[220px]">
              &ldquo;{highlightedText}&rdquo;
            </span>
            <button
              type="button"
              onClick={() => {
                onAskAboutPage({
                  title: `${activeTab.title} (Selection)`,
                  url: activeTab.url,
                  content: `Highlighted excerpt: ${highlightedText}`,
                });
                setHighlightedText('');
              }}
              className="h-6 px-2.5 rounded-full bg-[#F5F5F4] text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Send className="w-3 h-3" />
              <span>Ask KIMA</span>
            </button>
          </div>
        )}

        {loadStatus === 'starting' && (
          <div
            data-testid="browser-starting-banner"
            className="pointer-events-none absolute inset-0 bg-[#191918]/92 flex flex-col items-center justify-center gap-2 text-[#A8A29E]"
          >
            <RotateCw className="w-5 h-5 animate-spin text-[#F5F5F4]" />
            <span className="text-[12.5px] font-medium text-[#F5F5F4]">
              Starting local server...
            </span>
            <span className="text-[11px] font-mono text-[#8E8E87]">
              {activeTab.url}
            </span>
          </div>
        )}

        {isLoading && loadStatus !== 'starting' && (
          <div className="pointer-events-none absolute inset-0 bg-[#191918]/90 flex flex-col items-center justify-center gap-2 text-[#A8A29E]">
            <RotateCw className="w-5 h-5 animate-spin text-[#F5F5F4]" />
            <span className="text-[12.5px] font-medium">
              Loading {activeTab.url}...
            </span>
          </div>
        )}

        {loadStatus === 'error' && !isLoading && (
          <div className="absolute inset-0 bg-[#191918] flex flex-col items-center justify-center p-6 text-center space-y-3">
            <Globe className="w-7 h-7 text-[#A8A29E]" />
            <div className="text-[14px] font-medium text-[#F5F5F4]">
              Unable to reach {activeTab.url}
            </div>
            <p className="text-[12px] text-[#8E8E87] max-w-[320px]">
              {loadErrorDesc || 'Check your network connection or try a local URL like http://localhost:5173.'}
            </p>
            <button
              type="button"
              onClick={() => {
                void probeAndLoadLocalUrl(activeTab.url, activeTab.id);
              }}
              className="h-8 px-3.5 rounded-lg bg-[#F5F5F4] text-[#191918] text-[12px] font-medium cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Searchable all / stdout / stderr Log Filter Bar */}
      {logsOpen && (
        <div
          data-testid="browser-logs-drawer"
          className="h-[155px] border-t border-white/[0.08] bg-[#141413] flex flex-col shrink-0"
        >
          <div className="px-3 py-1.5 bg-[#191918] border-b border-white/[0.06] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {(['all', 'stdout', 'stderr'] as const).map((stream) => (
                <button
                  key={stream}
                  type="button"
                  onClick={() => setLogFilter(stream)}
                  className={`h-6 px-2 rounded-md text-[11px] font-mono cursor-pointer ${
                    logFilter === stream
                      ? 'bg-[#32322F] text-[#F5F5F4]'
                      : 'text-[#8E8E87] hover:text-white'
                  }`}
                >
                  {stream}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
              placeholder="Filter logs..."
              className="h-6 px-2 rounded bg-[#141413] border border-white/[0.08] text-[11px] font-mono text-[#F5F5F4] outline-none w-44"
            />
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 font-mono text-[11px] space-y-1">
            {filteredLogs.length === 0 ? (
              <div className="text-[#787872]">No matching log lines yet.</div>
            ) : (
              filteredLogs.slice(-60).map((item) => (
                <div
                  key={item.id}
                  className={
                    item.stream === 'stderr' ? 'text-red-300' : 'text-[#C8C8C2]'
                  }
                >
                  <span className="text-[#787872] mr-2">[{item.stream}]</span>
                  <span>{item.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
