import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns2,
  ExternalLink,
  PanelRight,
} from 'lucide-react';
import type { LensMode } from '../types/app';

interface TitleBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  lensMode: LensMode;
  projectBreadcrumb?: string | null;
  conversationBreadcrumb?: string | null;
  hasActiveFolder?: boolean;
  onOpenInIde?: () => void;
  isSplitViewOpen?: boolean;
  onToggleSplitView?: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  rightPaneToggleAvailable?: boolean;
  isRightPaneOpen?: boolean;
  rightPaneLabel?: string;
  onToggleRightPane?: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  isSidebarOpen,
  onToggleSidebar,
  lensMode,
  projectBreadcrumb = null,
  conversationBreadcrumb = null,
  hasActiveFolder = false,
  onOpenInIde,
  isSplitViewOpen = false,
  onToggleSplitView,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  rightPaneToggleAvailable = false,
  isRightPaneOpen = false,
  rightPaneLabel = 'Toggle workspace pane',
  onToggleRightPane,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const api = window.kimaAPI;
    if (!api) return;

    void api.windowControls.isMaximized().then(setIsMaximized);
    const unsubscribe = api.windowControls.onMaximizedChange(setIsMaximized);
    return unsubscribe;
  }, []);

  const navButtons = (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={onGoBack}
        disabled={!canGoBack}
        aria-label="Previous conversation"
        title="Previous conversation"
        className={`app-no-drag w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
          canGoBack
            ? 'text-[#F5F5F4] hover:text-white hover:bg-[#32322F] cursor-pointer'
            : 'text-[#F5F5F4]/35 cursor-default'
        }`}
      >
        <ChevronLeft className="w-4 h-4 stroke-[1.5]" />
      </button>
      <button
        type="button"
        onClick={onGoForward}
        disabled={!canGoForward}
        aria-label="Next conversation"
        title="Next conversation"
        className={`app-no-drag w-7 h-7 rounded-lg flex items-center justify-center transition-colors ${
          canGoForward
            ? 'text-[#F5F5F4] hover:text-white hover:bg-[#32322F] cursor-pointer'
            : 'text-[#F5F5F4]/35 cursor-default'
        }`}
      >
        <ChevronRight className="w-4 h-4 stroke-[1.5]" />
      </button>
    </div>
  );

  return (
    <header className="h-[40px] w-full flex items-center justify-between select-none shrink-0 app-drag bg-transparent">
      {/* Left side: sidebar toggle + history navigation + active breadcrumb */}
      <div className="h-full flex items-center min-w-0">
        <div
          className={`h-full flex items-center justify-between gap-2 px-3 transition-[width,background-color,border-color] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 ${
            isSidebarOpen
              ? 'w-[252px] bg-[#141413] border-r border-white/[0.06]'
              : 'w-auto bg-transparent border-r border-transparent'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
              title={isSidebarOpen ? 'Close sidebar' : 'Open sidebar'}
              className={`app-no-drag w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isSidebarOpen
                  ? 'text-[#FFFFFF] bg-[#32322F]'
                  : 'text-[#F5F5F4] bg-white/[0.04] border border-white/[0.08] hover:text-white hover:bg-[#32322F]'
              }`}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <rect
                  x="1.75"
                  y="2.5"
                  width="12.5"
                  height="11"
                  rx="2"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <line
                  x1="5.75"
                  y1="2.75"
                  x2="5.75"
                  y2="13.25"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
              </svg>
            </button>

            {!isSidebarOpen && <div className="ml-0.5">{navButtons}</div>}
          </div>
        </div>

        <div className="flex items-center gap-2 pl-2.5 min-w-0">
          {isSidebarOpen && navButtons}

          {(projectBreadcrumb || conversationBreadcrumb) && (
            <div
              data-testid="workspace-breadcrumb"
              className="hidden sm:flex items-center gap-1.5 text-[12px] text-[#9B9B96] min-w-0"
            >
              {projectBreadcrumb && (
                <>
                  <span className="text-[#C8C8C2] font-medium truncate max-w-[140px]">
                    {projectBreadcrumb}
                  </span>
                  {conversationBreadcrumb && <span className="text-[#5C5C57]">/</span>}
                </>
              )}
              {conversationBreadcrumb && (
                <span className="text-[#F5F5F4] font-medium truncate max-w-[240px]">
                  {conversationBreadcrumb}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Right side: Open in IDE, Split View, Right Pane Toggle, Window Controls */}
      <div className="flex items-center gap-1 px-2.5 app-no-drag shrink-0">
        {lensMode === 'developer' &&
          Boolean(conversationBreadcrumb) &&
          hasActiveFolder &&
          onOpenInIde && (
          <button
            type="button"
            onClick={onOpenInIde}
            aria-label="Open in IDE"
            title="Open active workspace folder in local IDE"
            className="app-no-drag h-7 px-2.5 rounded-lg bg-[#222220] hover:bg-[#32322F] border border-white/[0.08] text-[11.5px] text-[#F5F5F4] inline-flex items-center gap-1.5 transition-colors cursor-pointer mr-0.5 whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5 text-[#F5F5F4]" />
            <span className="hidden md:inline">Open in IDE</span>
            <ExternalLink className="w-3 h-3 text-[#A8A29E]" />
          </button>
        )}

        {onToggleSplitView && (
          <button
            type="button"
            onClick={onToggleSplitView}
            aria-pressed={isSplitViewOpen}
            aria-label="Split View"
            title="Side-by-side Split View"
            className={`app-no-drag h-7 px-2 rounded-lg flex items-center gap-1 text-[11.5px] transition-colors cursor-pointer ${
              isSplitViewOpen
                ? 'bg-[#32322F] text-[#F5F5F4] ring-1 ring-white/[0.16]'
                : 'text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-[#32322F]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5 stroke-[1.6]" />
            <span className="hidden lg:inline">Split</span>
          </button>
        )}

        {rightPaneToggleAvailable && onToggleRightPane && (
          <button
            type="button"
            onClick={onToggleRightPane}
            aria-pressed={isRightPaneOpen}
            aria-label={rightPaneLabel}
            title={rightPaneLabel}
            className={`app-no-drag h-7 px-2 rounded-lg flex items-center gap-1.5 text-[11.5px] transition-colors cursor-pointer mr-1 ${
              isRightPaneOpen
                ? 'bg-[#32322F] text-[#F5F5F4] ring-1 ring-white/[0.16]'
                : 'text-[#A8A29E] hover:text-[#F5F5F4] hover:bg-[#32322F]'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5 stroke-[1.6]" />
            <span className="hidden sm:inline">
              {lensMode === 'developer' ? 'Panels' : 'Overview'}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => window.kimaAPI?.windowControls.minimize()}
          aria-label="Minimize"
          title="Minimize"
          className="app-no-drag w-9 h-7 rounded-md flex items-center justify-center text-[#F5F5F4] hover:text-white hover:bg-[#32322F] transition-colors cursor-pointer"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <line
              x1="2"
              y1="6"
              x2="10"
              y2="6"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => window.kimaAPI?.windowControls.toggleMaximize()}
          aria-label={isMaximized ? 'Restore' : 'Maximize'}
          title={isMaximized ? 'Restore' : 'Maximize'}
          className="app-no-drag w-9 h-7 rounded-md flex items-center justify-center text-[#F5F5F4] hover:text-white hover:bg-[#32322F] transition-colors cursor-pointer"
        >
          {isMaximized ? (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <rect
                x="2"
                y="3.5"
                width="6.5"
                height="6.5"
                rx="1"
                stroke="currentColor"
                strokeWidth="1.25"
              />
              <path
                d="M4 3.5V2.7C4 2.3134 4.3134 2 4.7 2H9.3C9.6866 2 10 2.3134 10 2.7V7.3C10 7.6866 9.6866 8 9.3 8H8.5"
                stroke="currentColor"
                strokeWidth="1.25"
              />
            </svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <rect
                x="2"
                y="2"
                width="8"
                height="8"
                rx="1.1"
                stroke="currentColor"
                strokeWidth="1.3"
              />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={() => window.kimaAPI?.windowControls.close()}
          aria-label="Close"
          title="Close"
          className="app-no-drag w-9 h-7 rounded-md flex items-center justify-center text-[#F5F5F4] hover:text-white hover:bg-[#c42b1c]/85 transition-colors cursor-pointer"
        >
          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
            <path
              d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
              stroke="currentColor"
              strokeWidth="1.35"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
    </header>
  );
};
