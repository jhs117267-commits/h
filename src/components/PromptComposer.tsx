import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUp,
  AtSign,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  FileCheck2,
  FileCode2,
  FileText,
  FolderSearch,
  GitBranch,
  GitPullRequest,
  Globe,
  HelpCircle,
  Lock,
  Mic,
  Monitor,
  Paperclip,
  Pen,
  Plug,
  Plus,
  Presentation,
  Send,
  Square,
  Table,
  Target,
  Users,
  Video,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import {
  EFFORT_LEVELS,
  KIMA_MODELS,
  MORE_KIMA_MODELS,
  PRIMARY_KIMA_MODELS,
} from '../config/models';
import { inspectAttachedFileSmart } from '../services/videoFrameExtractor';
import type {
  AttachmentItem,
  AutonomyLevel,
  BrowserPageContext,
  EffortLevel,
  EffortOption,
  GitWorkspaceStatus,
  LensMode,
  McpServerState,
  ModelOption,
  QueueItem,
  StudioArtifactKind,
  WorkspaceFileEntry,
  WorkspaceMode,
} from '../types/app';
import { AttachmentCards } from './AttachmentCards';

export type ComposerModeHint = 'research' | 'code' | 'workspace' | null;

interface PromptComposerProps {
  workspaceMode?: WorkspaceMode;
  lensMode?: LensMode;
  autonomyLevel?: AutonomyLevel;
  onChangeAutonomyLevel?: (level: AutonomyLevel) => void;
  selectedModelId: string;
  effortLevel: EffortLevel;
  isStreaming?: boolean;
  activeModeHint?: ComposerModeHint;
  statusNotice?: string | null;
  focusComposerSignal?: number;
  externalAttachments?: AttachmentItem[];
  servers?: McpServerState[];
  activeFolder?: string | null;
  gitStatus?: GitWorkspaceStatus | null;
  coworkPermission?: 'ask' | 'auto';
  autoAcceptEdits?: boolean;
  browserContext?: BrowserPageContext | null;
  goalMode?: boolean;
  interviewFirst?: boolean;
  deepResearch?: boolean;
  strictSourcesOnly?: boolean;
  reviewOutlineFirst?: boolean;
  contextPct?: number;
  sessionTelemetry?: string | null;
  isTemporaryChat?: boolean;
  onToggleTemporaryChat?: () => void;
  onCreateWorktree?: (branchName: string) => Promise<void>;
  onCreateStudioArtifact?: (kind: StudioArtifactKind) => void;
  queuedItems?: QueueItem[];
  liveVoiceActive?: boolean;
  teamMode?: boolean;
  onToggleTeamMode?: () => void;
  onToggleGoalMode?: () => void;
  onToggleInterviewFirst?: () => void;
  onToggleDeepResearch?: () => void;
  onToggleStrictSourcesOnly?: () => void;
  onToggleReviewOutlineFirst?: () => void;
  onQueueMessage?: (text: string, attachments: AttachmentItem[]) => void;
  onSteerQueuedItem?: (item: QueueItem) => void;
  onRemoveQueuedItem?: (id: string) => void;
  onOpenSketch?: () => void;
  onOpenRecordSkill?: () => void;
  onToggleLiveVoice?: () => void;
  onChangeFolder?: () => Promise<void>;
  onChangeCoworkPermission?: (perm: 'ask' | 'auto') => void;
  onToggleAutoAcceptEdits?: () => void;
  onOpenGitDiffPanel?: () => void;
  onCommitGit?: (message: string) => Promise<{ ok: boolean; output: string }>;
  onOpenBrowserTab?: () => void;
  onPreviewMedia?: (att: AttachmentItem, startSec?: number) => void;
  onConsumeExternalAttachment?: (id: string) => void;
  onSelectModel: (modelId: string) => void;
  onSelectEffort: (effort: EffortLevel) => void;
  onModeHintChange?: (mode: ComposerModeHint) => void;
  onSubmit: (
    text: string,
    attachments: AttachmentItem[],
    modeHint?: ComposerModeHint
  ) => void;
  onCancelStream?: () => void;
  onFocusChange?: (focused: boolean) => void;
  onTypingSignal?: () => void;
  isCenteredMode?: boolean;
  hasMessages?: boolean;
}

type FlyoutKind = 'effort' | 'more-models' | null;

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((evt: {
        resultIndex?: number;
        results: ArrayLike<{
          isFinal?: boolean;
          0?: { transcript: string };
        }>;
      }) => void)
    | null;
  onerror: ((evt?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface MentionOption {
  id: string;
  token: string;
  label: string;
  sub: string;
  kind: 'browser' | 'connector' | 'file';
}

export const PromptComposer: React.FC<PromptComposerProps> = ({
  lensMode = 'developer',
  autonomyLevel: _autonomyLevel = 'default',
  onChangeAutonomyLevel: _onChangeAutonomyLevel,
  selectedModelId,
  effortLevel,
  isStreaming = false,
  activeModeHint = null,
  statusNotice = null,
  focusComposerSignal = 0,
  externalAttachments = [],
  servers = [],
  activeFolder = null,
  gitStatus = null,
  browserContext = null,
  goalMode = false,
  interviewFirst = false,
  deepResearch = false,
  strictSourcesOnly = false,
  reviewOutlineFirst = false,
  sessionTelemetry = null,
  onCreateWorktree,
  onCreateStudioArtifact,
  queuedItems = [],
  liveVoiceActive = false,
  teamMode = false,
  onToggleTeamMode,
  onToggleGoalMode,
  onToggleInterviewFirst,
  onToggleDeepResearch,
  onToggleStrictSourcesOnly,
  onToggleReviewOutlineFirst,
  onQueueMessage,
  onSteerQueuedItem,
  onRemoveQueuedItem,
  onOpenSketch,
  onOpenRecordSkill,
  onToggleLiveVoice,
  onChangeFolder,
  onOpenGitDiffPanel,
  onCommitGit,
  onOpenBrowserTab,
  onPreviewMedia,
  onConsumeExternalAttachment,
  onSelectModel,
  onSelectEffort,
  onModeHintChange,
  onSubmit,
  onCancelStream,
  onFocusChange,
  onTypingSignal,
  isCenteredMode = false,
  hasMessages = false,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false);
  const [activeFlyout, setActiveFlyout] = useState<FlyoutKind>(null);
  const [effortSide, setEffortSide] = useState<'left' | 'right'>('left');
  const [moreSide, setMoreSide] = useState<'right' | 'left'>('right');
  const [flyoutVAlign, setFlyoutVAlign] = useState<'top' | 'bottom'>('top');
  const [popoverPlacement, setPopoverPlacement] = useState<'up' | 'down'>('up');
  const [menuCoords, setMenuCoords] = useState<{
    left: number;
    top?: number;
    bottom?: number;
  }>({ left: 16, bottom: 80 });
  const [isFocused, setIsFocused] = useState(false);

  // + Action Menu, Permissions & Worktree Popovers
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [plusCoords, setPlusCoords] = useState<{
    left: number;
    top?: number;
    bottom?: number;
  }>({ left: 16, bottom: 80 });
  const [worktreeMenuOpen, setWorktreeMenuOpen] = useState(false);
  const [newWorktreeBranch, setNewWorktreeBranch] = useState('');
  const [worktrees, setWorktrees] = useState<Array<{ path: string; branch: string }>>([]);
  const [isCapturingScreen, setIsCapturingScreen] = useState(false);
  const [isCapturingAppshot, setIsCapturingAppshot] = useState(false);
  const [youtubeOpen, setYoutubeOpen] = useState(false);
  const [youtubeUrlDraft, setYoutubeUrlDraft] = useState('');
  const [isFetchingYoutube, setIsFetchingYoutube] = useState(false);

  // @ Smart Mention Menu
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFileEntry[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  // Code Commit Modal
  const [commitModalOpen, setCommitModalOpen] = useState(false);
  const [commitMsg, setCommitMsg] = useState('');
  const [commitFeedback, setCommitFeedback] = useState<string | null>(null);

  // Real Bilingual Voice Dictation State + Waveform Levels
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'en-US' | 'ar-SA'>('en-US');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [waveLevels, setWaveLevels] = useState<number[]>([0.28, 0.55, 0.85, 0.48, 0.32]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerBoxRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const plusBtnRef = useRef<HTMLButtonElement | null>(null);
  const plusPortalRef = useRef<HTMLDivElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const effortRowRef = useRef<HTMLDivElement | null>(null);
  const moreRowRef = useRef<HTMLDivElement | null>(null);
  const flyoutCloseTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecLike | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const waveRafRef = useRef<number>(0);
  const hadTextRef = useRef(false);

  const selectedModel: ModelOption =
    KIMA_MODELS.find((m) => m.id === selectedModelId) ?? PRIMARY_KIMA_MODELS[1];
  const selectedEffort: EffortOption =
    EFFORT_LEVELS.find((e) => e.id === effortLevel) ?? EFFORT_LEVELS[1];

  // Detect active `@query` mention token
  useEffect(() => {
    const match = input.match(/(?:^|\s)@([^\s]*)$/);
    if (match) {
      const q = match[1];
      setPlusMenuOpen(false);
      setMentionQuery(q);
      void window.kimaAPI?.workspace
        .searchFiles(q, 8)
        .then((files) => setWorkspaceFiles(files || []))
        .catch(() => setWorkspaceFiles([]));
    } else {
      setMentionQuery(null);
    }
  }, [input]);

  const mentionOptions = useMemo<MentionOption[]>(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const list: MentionOption[] = [
      {
        id: 'browser',
        token: '@Browser',
        label: 'Browser',
        sub: browserContext?.title
          ? `Active: ${browserContext.title.slice(0, 36)}`
          : 'Open & read active browser page',
        kind: 'browser',
      },
      ...['Gmail', 'Calendar', 'Drive', 'Notion', 'GitHub', 'Slack', 'Figma'].map(
        (name) => {
          const matchedSrv = servers.find((s) =>
            s.name.toLowerCase().includes(name.toLowerCase())
          );
          return {
            id: `srv-${name}`,
            token: `@${name}`,
            label: name,
            sub:
              matchedSrv?.status === 'connected'
                ? 'Connected app'
                : 'Workspace integration',
            kind: 'connector' as const,
          };
        }
      ),
      ...workspaceFiles.map((wf) => ({
        id: `wf-${wf.id}`,
        token: `@${wf.relativePath}`,
        label: wf.relativePath.split(/[/\\]/).pop() || wf.relativePath,
        sub: wf.relativePath,
        kind: 'file' as const,
      })),
    ];

    if (!q) return list.slice(0, 10);
    return list
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.token.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [mentionQuery, browserContext, servers, workspaceFiles]);

  useEffect(() => {
    if (focusComposerSignal > 0) {
      textareaRef.current?.focus();
    }
  }, [focusComposerSignal]);

  useEffect(() => {
    if (externalAttachments.length === 0) return;
    setAttachments((prev) => {
      const existingIds = new Set(prev.map((a) => a.id));
      const additions = externalAttachments.filter((a) => !existingIds.has(a.id));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
    for (const att of externalAttachments) {
      onConsumeExternalAttachment?.(att.id);
    }
    textareaRef.current?.focus();
  }, [externalAttachments, onConsumeExternalAttachment]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 176);
    el.style.height = `${Math.max(nextHeight, 36)}px`;
  }, [input]);

  useEffect(() => {
    const hasText = input.trim().length > 0;
    if (hasText && !hadTextRef.current) {
      onTypingSignal?.();
    }
    hadTextRef.current = hasText;
  }, [input, onTypingSignal]);

  const stopVoiceCapture = () => {
    try {
      recognitionRef.current?.stop();
    } catch (err) {
      console.debug('[PromptComposer] voice capture stop notice:', err);
    }
    recognitionRef.current = null;
    if (waveRafRef.current) {
      window.cancelAnimationFrame(waveRafRef.current);
      waveRafRef.current = 0;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) track.stop();
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setInterimTranscript('');
    setIsVoiceActive(false);
  };

  useEffect(() => {
    return () => stopVoiceCapture();
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      const inMenuContainer = menuContainerRef.current?.contains(target) ?? false;
      const inPortalPopover = popoverRef.current?.contains(target) ?? false;
      if (!inMenuContainer && !inPortalPopover) {
        setIsModelMenuOpen(false);
        setActiveFlyout(null);
      }
      const inPlusContainer = plusMenuRef.current?.contains(target) ?? false;
      const inPlusPortal = plusPortalRef.current?.contains(target) ?? false;
      if (!inPlusContainer && !inPlusPortal) {
        setPlusMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsModelMenuOpen(false);
        setActiveFlyout(null);
        setPlusMenuOpen(false);
        setWorktreeMenuOpen(false);
        setMentionQuery(null);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useLayoutEffect(() => {
    if (!plusMenuOpen || !plusBtnRef.current) return;
    const updatePlusPos = () => {
      if (!plusBtnRef.current) return;
      const rect = plusBtnRef.current.getBoundingClientRect();
      const popWidth = 256;
      const estimatedH = plusPortalRef.current?.offsetHeight || 420;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
      const spaceAbove = rect.top - 48;
      const spaceBelow = window.innerHeight - rect.bottom - 16;

      if (spaceAbove >= estimatedH + 8 || spaceAbove >= spaceBelow) {
        const desiredBottom = Math.max(12, window.innerHeight - rect.top + 8);
        const clampedTop = window.innerHeight - desiredBottom - estimatedH;
        if (clampedTop < 48) {
          setPlusCoords({ left, top: 48 });
        } else {
          setPlusCoords({ left, bottom: desiredBottom });
        }
      } else {
        setPlusCoords({
          left,
          top: Math.max(48, Math.min(rect.bottom + 8, window.innerHeight - 160)),
        });
      }
    };
    updatePlusPos();
    window.addEventListener('resize', updatePlusPos);
    window.addEventListener('scroll', updatePlusPos, true);
    return () => {
      window.removeEventListener('resize', updatePlusPos);
      window.removeEventListener('scroll', updatePlusPos, true);
    };
  }, [plusMenuOpen]);

  const handleCaptureAppshot = async () => {
    if (isCapturingAppshot) return;
    setIsCapturingAppshot(true);
    setPlusMenuOpen(false);
    try {
      const att = await window.kimaAPI?.files.captureAppshot();
      if (att) setAttachments((prev) => [...prev, att]);
    } catch (err) {
      console.debug('[PromptComposer] appshot capture error:', err);
    } finally {
      setIsCapturingAppshot(false);
    }
  };

  useLayoutEffect(() => {
    if (!isModelMenuOpen || !triggerBtnRef.current) return;
    const updatePosition = () => {
      if (!triggerBtnRef.current) return;
      const rect = triggerBtnRef.current.getBoundingClientRect();
      const boxRect = composerBoxRef.current?.getBoundingClientRect();
      const popWidth = 330;
      const actualHeight = popoverRef.current?.offsetHeight || 296;
      const left = Math.max(
        12,
        Math.min(rect.right - popWidth, window.innerWidth - popWidth - 12)
      );
      const anchorTop = boxRect ? boxRect.top : rect.top;
      const anchorBottom = boxRect ? boxRect.bottom : rect.bottom;
      const spaceAbove = anchorTop - 48;
      const spaceBelow = window.innerHeight - anchorBottom - 16;

      if (spaceAbove >= actualHeight + 8 || spaceAbove >= spaceBelow) {
        setPopoverPlacement('up');
        const desiredBottom = Math.max(12, window.innerHeight - anchorTop + 8);
        const clampedTop = window.innerHeight - desiredBottom - actualHeight;
        if (clampedTop < 48) {
          setMenuCoords({
            left,
            top: 48,
          });
        } else {
          setMenuCoords({
            left,
            bottom: desiredBottom,
          });
        }
      } else {
        setPopoverPlacement('down');
        setMenuCoords({
          left,
          top: Math.max(48, Math.min(anchorBottom + 8, window.innerHeight - 160)),
        });
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isModelMenuOpen]);

  useLayoutEffect(() => {
    if (!activeFlyout || !popoverRef.current) return;
    const popRect = popoverRef.current.getBoundingClientRect();
    const effortFlyoutW = 296;
    const moreFlyoutW = 280;
    const spaceLeft = popRect.left - 12;
    const spaceRight = window.innerWidth - popRect.right - 12;

    if (activeFlyout === 'effort') {
      setEffortSide(
        spaceRight >= effortFlyoutW ? 'right' : spaceLeft >= effortFlyoutW ? 'left' : 'right'
      );
      const rowRect = effortRowRef.current?.getBoundingClientRect();
      const estimatedH = 248;
      if (popoverPlacement === 'up') {
        setFlyoutVAlign('bottom');
      } else if (rowRect && rowRect.top + estimatedH <= window.innerHeight - 12) {
        setFlyoutVAlign('top');
      } else {
        setFlyoutVAlign('bottom');
      }
    } else {
      setMoreSide(
        spaceRight >= moreFlyoutW || spaceRight >= spaceLeft ? 'right' : 'left'
      );
      const rowRect = moreRowRef.current?.getBoundingClientRect();
      const estimatedH = 236;
      if (popoverPlacement === 'up') {
        setFlyoutVAlign('bottom');
      } else if (rowRect && rowRect.top + estimatedH <= window.innerHeight - 12) {
        setFlyoutVAlign('top');
      } else {
        setFlyoutVAlign('bottom');
      }
    }
  }, [activeFlyout, popoverPlacement]);

  const cancelFlyoutClose = () => {
    if (flyoutCloseTimerRef.current !== null) {
      window.clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  };

  const scheduleFlyoutClose = () => {
    cancelFlyoutClose();
    flyoutCloseTimerRef.current = window.setTimeout(() => {
      setActiveFlyout(null);
    }, 150);
  };

  const openFlyout = (kind: FlyoutKind) => {
    cancelFlyoutClose();
    setActiveFlyout(kind);
  };

  const canSend = input.trim().length > 0 || attachments.length > 0;

  const handleActionClick = () => {
    const trimmed = input.trim();
    if (isStreaming) {
      if ((trimmed || attachments.length > 0) && onQueueMessage) {
        if (isVoiceActive) stopVoiceCapture();
        onQueueMessage(trimmed, attachments);
        setInput('');
        setAttachments([]);
        setMentionQuery(null);
        if (textareaRef.current) textareaRef.current.style.height = '36px';
        return;
      }
      onCancelStream?.();
      return;
    }

    if (!trimmed && attachments.length === 0) {
      onToggleLiveVoice?.();
      return;
    }

    if (isVoiceActive) stopVoiceCapture();
    const activeAttachments = attachments.filter((a) => a.checked !== false);
    onSubmit(trimmed, activeAttachments, activeModeHint);
    setInput('');
    setAttachments([]);
    setMentionQuery(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = '36px';
    }
  };

  const handleAttachYoutube = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!youtubeUrlDraft.trim() || isFetchingYoutube) return;
    setIsFetchingYoutube(true);
    try {
      const yt = await window.kimaAPI?.files.inspectYoutube({
        url: youtubeUrlDraft.trim(),
      });
      if (yt) {
        setAttachments((prev) => [...prev, yt]);
        setYoutubeUrlDraft('');
        setYoutubeOpen(false);
      }
    } finally {
      setIsFetchingYoutube(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const trimmed = input.trim();
      if ((trimmed || attachments.length > 0) && onQueueMessage) {
        onQueueMessage(trimmed, attachments);
        setInput('');
        setAttachments([]);
        setMentionQuery(null);
        if (textareaRef.current) textareaRef.current.style.height = '36px';
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleActionClick();
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPlusMenuOpen(false);
    for (const file of files) {
      const inspected = await inspectAttachedFileSmart(file, null);
      setAttachments((prev) => [...prev, inspected]);
    }
    e.target.value = '';
    textareaRef.current?.focus();
  };

  const handleCaptureScreen = async () => {
    if (isCapturingScreen) return;
    setPlusMenuOpen(false);
    setIsCapturingScreen(true);
    try {
      const captured = await window.kimaAPI?.files.captureScreen();
      if (captured) {
        setAttachments((prev) => [...prev, captured]);
        textareaRef.current?.focus();
      }
    } finally {
      setIsCapturingScreen(false);
    }
  };

  const handleInsertMention = (opt: MentionOption) => {
    const replaced = input.replace(/(?:^|\s)@([^\s]*)$/, (m) => {
      const prefix = m.startsWith(' ') || m.startsWith('\n') ? m[0] : '';
      return `${prefix}${opt.token} `;
    });
    setInput(replaced);
    setMentionQuery(null);
    if (opt.id === 'browser') {
      onOpenBrowserTab?.();
    }
    textareaRef.current?.focus();
  };

  const startWaveVisualizer = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bars = [1, 3, 5, 7, 9].map((i) =>
          Math.max(0.2, Math.min(1, (data[i] || 18) / 170))
        );
        setWaveLevels(bars);
        waveRafRef.current = window.requestAnimationFrame(tick);
      };
      waveRafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Fall back to gentle animated wave meter cleanly if mic permission denied
    }
  };

  const handleToggleVoice = () => {
    setVoiceNotice(null);
    if (isVoiceActive) {
      stopVoiceCapture();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecLike;
      webkitSpeechRecognition?: new () => SpeechRecLike;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;

    setIsVoiceActive(true);
    void startWaveVisualizer();

    if (!SpeechRec) {
      setVoiceNotice('Voice wave active — browser speech recognizer unavailable in offline sandbox.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang;
      rec.interimResults = true;
      rec.continuous = true;
      rec.onresult = (evt) => {
        let interim = '';
        const finals: string[] = [];
        for (let i = evt.resultIndex ?? 0; i < evt.results.length; i++) {
          const r = evt.results[i];
          const text = r?.[0]?.transcript?.trim() ?? '';
          if (!text) continue;
          if (r.isFinal) finals.push(text);
          else interim += `${text} `;
        }
        setInterimTranscript(interim.trim());
        if (finals.length > 0) {
          const joined = finals.join(' ');
          setInput((prev) => (prev ? `${prev.trimEnd()} ${joined}` : joined));
          setInterimTranscript('');
        }
      };
      rec.onerror = (err) => {
        if (err?.error === 'network') {
          setVoiceNotice('Offline speech engine unavailable; audio meter active.');
        } else {
          stopVoiceCapture();
        }
      };
      rec.onend = () => {
        stopVoiceCapture();
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setVoiceNotice('Could not start microphone dictation.');
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const toggleAttachmentChecked = (id: string) => {
    setAttachments((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, checked: item.checked === false } : item
      )
    );
  };

  const folderLabel = activeFolder
    ? activeFolder.split(/[/\\]/).filter(Boolean).pop() || activeFolder
    : 'Select folder';
  const flyoutVClass = flyoutVAlign === 'top' ? 'top-0' : 'bottom-0';

  return (
    <div
      className={`w-full max-w-[720px] mx-auto shrink-0 relative ${
        isCenteredMode ? 'px-0' : 'px-4 pb-4'
      }`}
    >
      {/* Commit / PR Quick Modal */}
      {commitModalOpen && (
        <div
          role="dialog"
          aria-label="Commit changes"
          className="mb-2 rounded-2xl bg-[#222220] border border-white/[0.12] p-3.5 space-y-2.5 shadow-[0_18px_45px_rgba(0,0,0,0.62)]"
        >
          <div className="flex items-center justify-between text-[12.5px] font-medium text-[#F5F5F4]">
            <span>Commit workspace changes ({gitStatus?.branch})</span>
            <button
              type="button"
              onClick={() => setCommitModalOpen(false)}
              className="text-[#8E8E87] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              placeholder="Commit message (e.g., feat: refine Code panel)"
              className="flex-1 h-8 px-3 rounded-lg bg-[#191918] border border-white/[0.10] text-[12.5px] text-[#F5F5F4] outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                if (!onCommitGit || !commitMsg.trim()) return;
                const res = await onCommitGit(commitMsg.trim());
                setCommitFeedback(res.ok ? 'Committed cleanly!' : res.output);
                if (res.ok) setCommitMsg('');
              }}
              className="h-8 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium cursor-pointer"
            >
              Commit
            </button>
          </div>
          {commitFeedback && (
            <p className="text-[11.5px] text-[#E7E5E4]">{commitFeedback}</p>
          )}
        </div>
      )}

      {/* Smart Grouped @ Mention Popover (Browse / Plugins / Files) */}
      {mentionQuery !== null && mentionOptions.length > 0 && (
        <div
          role="listbox"
          aria-label="Context mentions"
          data-testid="grouped-mention-popover"
          className={`absolute left-0 right-0 z-35 ${
            isCenteredMode ? 'top-full mt-2 max-h-[245px]' : 'bottom-full mb-2 mx-4 max-h-[260px]'
          } bg-[#222220] border border-white/[0.10] rounded-[14px] px-[6px] pt-[6px] pb-2 shadow-[0_20px_50px_rgba(0,0,0,0.62)] overflow-y-auto space-y-1.5`}
        >
          {(
            [
              ['browser', 'Browse'],
              ['connector', 'Plugins'],
              ['file', 'Files'],
            ] as const
          ).map(([groupKind, groupTitle]) => {
            const items = mentionOptions.filter((opt) => opt.kind === groupKind);
            if (items.length === 0) return null;
            return (
              <div key={groupKind} className="space-y-0.5">
                <div className="px-3 py-0.5 text-[10px] uppercase tracking-[0.06em] text-[#787872] flex items-center gap-1.5">
                  <AtSign className="w-2.5 h-2.5" />
                  <span>{groupTitle}</span>
                </div>
                {items.map((opt) => {
                  const Icon =
                    opt.kind === 'browser'
                      ? Globe
                      : opt.kind === 'connector'
                        ? Plug
                        : FileCode2;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleInsertMention(opt)}
                      className="w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] text-left hover:bg-[#353532] transition-colors cursor-pointer gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 text-[#A8A29E] shrink-0" />
                        <span className="text-[13px] font-medium text-[#F5F5F4] truncate">
                          {opt.token}
                        </span>
                      </span>
                      <span className="text-[11.5px] text-[#8E8E87] truncate max-w-[48%] shrink-0">
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {/* Queue & Steer Bar when user sends during active run */}
      {queuedItems.length > 0 && (
        <div
          data-testid="queue-steer-bar"
          className="mb-2 rounded-2xl bg-[#222220] border border-white/[0.11] px-3 py-2 space-y-1.5 shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
        >
          <div className="text-[10.5px] uppercase tracking-[0.06em] text-[#8E8E87] font-medium">
            Queued ({queuedItems.length})
          </div>
          {queuedItems.map((qItem) => (
            <div
              key={qItem.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-[#191918] border border-white/[0.07] px-2.5 py-1.5"
            >
              <span className="text-[12.5px] text-[#E6E6E1] truncate">
                {qItem.text}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onSteerQueuedItem?.(qItem)}
                  className="h-6 px-2.5 rounded-md bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Zap className="w-3 h-3" />
                  <span>Steer</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveQueuedItem?.(qItem.id)}
                  aria-label="Remove queued item"
                  className="w-6 h-6 rounded-md text-[#8E8E87] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Compact YouTube URL Popover */}
      {youtubeOpen && (
        <form
          onSubmit={(e) => void handleAttachYoutube(e)}
          className="mb-2 rounded-2xl bg-[#222220] border border-white/[0.12] p-2.5 flex items-center gap-2 shadow-[0_14px_38px_rgba(0,0,0,0.5)]"
        >
          <Youtube className="w-4 h-4 text-[#E14D6A] shrink-0 ml-1" />
          <input
            autoFocus
            type="url"
            value={youtubeUrlDraft}
            onChange={(e) => setYoutubeUrlDraft(e.target.value)}
            placeholder="Paste YouTube URL (e.g. https://www.youtube.com/watch?v=...)"
            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#191918] border border-white/[0.09] text-[12.5px] text-[#F5F5F4] outline-none"
          />
          <button
            type="submit"
            disabled={isFetchingYoutube || !youtubeUrlDraft.trim()}
            className="h-8 px-3 rounded-lg bg-[#F5F5F4] hover:bg-white text-[#191918] text-[12px] font-medium cursor-pointer shrink-0"
          >
            {isFetchingYoutube ? 'Loading...' : 'Add Video'}
          </button>
          <button
            type="button"
            onClick={() => setYoutubeOpen(false)}
            className="w-7 h-7 rounded-lg text-[#9B9B96] hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Composer Card (Unified Monolith with Integrated Workspace Header) */}
      <div
        ref={composerBoxRef}
        className={`rounded-[20px] bg-[#242422] transition-all duration-200 ${
          isFocused
            ? 'border border-white/[0.20] shadow-[0_0_0_1px_rgba(255,255,255,0.05),0_16px_42px_rgba(0,0,0,0.36)]'
            : 'border border-white/[0.10] hover:border-white/[0.15] shadow-[0_12px_32px_rgba(0,0,0,0.28)]'
        }`}
      >
        {!hasMessages && (lensMode === 'developer' || activeFolder || sessionTelemetry) && (
          <div
            data-testid="composer-folder-bar"
            className="px-4 py-2 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#A8A29E]"
          >
            <div className="flex items-center gap-1.5 min-w-0 relative">
              <button
                type="button"
                onClick={() => void onChangeFolder?.()}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-white/[0.06] text-[#F5F5F4] cursor-pointer truncate max-w-[200px]"
                title={activeFolder || 'Select project folder'}
              >
                <Monitor className="w-3.5 h-3.5 text-[#F5F5F4] shrink-0" />
                <span className="truncate font-mono text-[11.5px]">{folderLabel}</span>
              </button>

              {gitStatus?.isRepo && (
                <div className="relative">
                  <button
                    type="button"
                    data-testid="git-branch-pill"
                    onClick={() => {
                      const next = !worktreeMenuOpen;
                      setWorktreeMenuOpen(next);
                      if (next && activeFolder && window.kimaAPI?.code) {
                        void window.kimaAPI.code.listWorktrees(activeFolder).then(setWorktrees);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md hover:bg-white/[0.06] text-[#A8A29E] hover:text-[#F5F5F4] font-mono text-[11.5px] shrink-0 cursor-pointer"
                  >
                    <GitBranch className="w-3 h-3 text-[#A8A29E]" />
                    <span>{gitStatus.branch}</span>
                    <ChevronDown className="w-3 h-3 text-[#A8A29E]" />
                  </button>

                  {worktreeMenuOpen && (
                    <div
                      role="dialog"
                      aria-label="Git branch and worktree selector"
                      className="absolute bottom-full left-0 mb-1.5 w-64 rounded-xl bg-[#222220] border border-white/[0.11] p-2 shadow-[0_18px_45px_rgba(0,0,0,0.65)] z-50 space-y-2"
                    >
                      <div className="text-[11px] uppercase tracking-[0.06em] text-[#A8A29E] px-1">
                        Branches &amp; Worktrees
                      </div>
                      {worktrees.length > 0 && (
                        <div className="max-h-28 overflow-y-auto space-y-0.5">
                          {worktrees.map((wt, idx) => (
                            <div
                              key={idx}
                              className="px-2 py-1 rounded-lg bg-[#191918] text-[11px] font-mono text-[#F5F5F4] flex items-center justify-between gap-2"
                            >
                              <span className="truncate">{wt.branch}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {onCreateWorktree && (
                        <div className="space-y-1.5 pt-1 border-t border-white/[0.08]">
                          <button
                            type="button"
                            onClick={async () => {
                              const autoBranch = `kima-wt-${Date.now().toString(36).slice(-4)}`;
                              await onCreateWorktree(newWorktreeBranch.trim() || autoBranch);
                              setNewWorktreeBranch('');
                              setWorktreeMenuOpen(false);
                            }}
                            className="w-full h-7 px-2 rounded-lg bg-[#2A2A27] hover:bg-[#353532] border border-white/[0.08] text-[11.5px] text-[#F5F5F4] flex items-center gap-1.5 cursor-pointer"
                          >
                            <GitBranch className="w-3 h-3 text-[#A8A29E]" />
                            <span>Work in a New Worktree</span>
                          </button>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!newWorktreeBranch.trim()) return;
                              await onCreateWorktree(newWorktreeBranch.trim());
                              setNewWorktreeBranch('');
                              setWorktreeMenuOpen(false);
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={newWorktreeBranch}
                              onChange={(e) => setNewWorktreeBranch(e.target.value)}
                              placeholder="branch name..."
                              className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[#191918] border border-white/[0.09] text-[11.5px] text-[#F5F5F4] outline-none"
                            />
                            <button
                              type="submit"
                              className="h-7 px-2 rounded-lg bg-[#F5F5F4] text-[#191918] text-[11px] font-medium cursor-pointer shrink-0"
                            >
                              + Add
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {sessionTelemetry && (
                <span className="text-[11px] font-mono text-[#A8A29E] hidden sm:inline">
                  {sessionTelemetry}
                </span>
              )}
              {hasMessages &&
                gitStatus?.isRepo &&
                (gitStatus.dirtyCount > 0 ||
                  gitStatus.totalAdditions > 0 ||
                  gitStatus.totalDeletions > 0) && (
                <>
                  <button
                    type="button"
                    onClick={onOpenGitDiffPanel}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md hover:bg-white/[0.06] font-mono text-[11.5px] cursor-pointer"
                  >
                    <span className="text-emerald-400">+{gitStatus.totalAdditions}</span>
                    <span className="text-red-400">-{gitStatus.totalDeletions}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCommitFeedback(null);
                      setCommitModalOpen(true);
                    }}
                    className="h-6 px-2 rounded-md hover:bg-white/[0.06] text-[11.5px] text-[#F5F5F4] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <GitPullRequest className="w-3 h-3 text-[#A8A29E]" />
                    <span>Create PR</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {/* Active mode badge / voice meter / attachment chips */}
        {(activeModeHint ||
          goalMode ||
          interviewFirst ||
          deepResearch ||
          strictSourcesOnly ||
          reviewOutlineFirst ||
          statusNotice ||
          browserContext ||
          isVoiceActive ||
          attachments.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3">
            {strictSourcesOnly && (
              <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4]">
                <Lock className="w-3 h-3 text-[#A8A29E]" />
                <span>Strict Sources Only</span>
                <button
                  type="button"
                  onClick={onToggleStrictSourcesOnly}
                  aria-label="Disable Strict Sources Only"
                  className="p-0.5 text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {reviewOutlineFirst && (
              <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4]">
                <FileCheck2 className="w-3 h-3 text-[#A8A29E]" />
                <span>Review Outline</span>
                <button
                  type="button"
                  onClick={onToggleReviewOutlineFirst}
                  aria-label="Disable Review Outline"
                  className="p-0.5 text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {goalMode && (
              <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4]">
                <Target className="w-3 h-3 text-[#A8A29E]" />
                <span>Goal Mode</span>
                <button
                  type="button"
                  onClick={onToggleGoalMode}
                  aria-label="Disable Goal Mode"
                  className="p-0.5 text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {interviewFirst && (
              <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4]">
                <HelpCircle className="w-3 h-3 text-[#A8A29E]" />
                <span>Interview Me First</span>
                <button
                  type="button"
                  onClick={onToggleInterviewFirst}
                  aria-label="Disable Interview Me First"
                  className="p-0.5 text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {deepResearch && (
              <span className="inline-flex items-center gap-1 pl-2 pr-1.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4]">
                <Compass className="w-3 h-3 text-[#A8A29E]" />
                <span>Deep Research</span>
                <button
                  type="button"
                  onClick={onToggleDeepResearch}
                  aria-label="Disable Deep Research"
                  className="p-0.5 text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {activeModeHint && (
              <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-white/[0.08] border border-white/[0.12] text-[12px] text-[#F5F5F4]">
                {activeModeHint === 'research' ? (
                  <Globe className="w-3 h-3 text-[#A8A29E]" />
                ) : activeModeHint === 'code' ? (
                  <Code2 className="w-3 h-3 text-[#A8A29E]" />
                ) : (
                  <FolderSearch className="w-3 h-3 text-[#A8A29E]" />
                )}
                <span>
                  {activeModeHint === 'research'
                    ? 'Research'
                    : activeModeHint === 'code'
                      ? 'Code & Debug'
                      : 'Workspace'}
                </span>
                <button
                  type="button"
                  onClick={() => onModeHintChange?.(null)}
                  aria-label="Clear active mode"
                  className="p-0.5 rounded hover:bg-[#353532] text-[#A8A29E] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {browserContext && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-[#2E2E2B] border border-white/[0.10] text-[11.5px] text-[#F5F5F4] max-w-[220px]">
                <Globe className="w-3 h-3 text-[#A8A29E] shrink-0" />
                <span className="truncate">@Browser: {browserContext.title}</span>
              </span>
            )}
            {statusNotice && (
              <span className="text-[11.5px] text-[#A8A29E] px-2 py-0.5 rounded-md bg-white/[0.04]">
                {statusNotice}
              </span>
            )}
            {isVoiceActive && (
              <div
                data-testid="voice-waveform"
                className="w-full flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl bg-[#1D1D1B] border border-white/[0.12] text-[12px] text-[#F5F5F4]"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="flex items-center gap-[2.5px] h-4 shrink-0">
                    {waveLevels.map((lvl, idx) => (
                      <span
                        key={idx}
                        style={{ height: `${Math.round(lvl * 15)}px` }}
                        className="w-[2.5px] rounded-full bg-[#F5F5F4] transition-[height] duration-100"
                      />
                    ))}
                  </div>
                  <span className="truncate text-[#DEDED9]">
                    {interimTranscript || voiceNotice || 'Listening... speak naturally'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setVoiceLang((l) => (l === 'en-US' ? 'ar-SA' : 'en-US'))
                    }
                    className="h-6 px-2 rounded-md bg-white/[0.08] text-[10.5px] font-mono cursor-pointer"
                    title="Switch dictation language (EN / AR)"
                  >
                    {voiceLang === 'ar-SA' ? 'AR' : 'EN'}
                  </button>
                  <button
                    type="button"
                    onClick={stopVoiceCapture}
                    aria-label="Stop dictation"
                    className="h-6 px-2 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-[11px] text-[#E6E6E1] cursor-pointer"
                  >
                    Stop
                  </button>
                  <button
                    type="button"
                    onClick={handleActionClick}
                    aria-label="Send dictated prompt"
                    className="h-6 px-2.5 rounded-md bg-[#F5F5F4] hover:bg-white text-[#191918] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-2.5 h-2.5" />
                    <span>Send</span>
                  </button>
                </div>
              </div>
            )}
            <AttachmentCards
              attachments={attachments}
              onRemove={removeAttachment}
              onToggleChecked={toggleAttachmentChecked}
              onPreviewMedia={onPreviewMedia}
              compact
            />
          </div>
        )}

        {/* Textarea */}
        <div className="px-4 pt-3.5 pb-1.5">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              setIsFocused(true);
              onFocusChange?.(true);
            }}
            onBlur={() => {
              setIsFocused(false);
              onFocusChange?.(false);
            }}
            placeholder={
              lensMode === 'developer'
                ? 'Ask anything, @ to mention project files or apps...'
                : 'How can I help you today? (@ to mention files or apps)'
            }
            className="w-full bg-transparent text-[15px] leading-[1.45] text-[#F5F5F4] placeholder:text-[#9B9B96] resize-none outline-none overflow-y-auto max-h-[176px]"
          />
        </div>

        {/* Bottom Action Bar */}
        <div className="px-3 pb-2.5 pt-0.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0">
          {/* Bottom-left: + Action Menu only */}
          <div className="flex items-center gap-2 shrink-0">
            <div ref={plusMenuRef} className="relative">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleFilesSelected}
              />
              <button
                ref={plusBtnRef}
                type="button"
                onClick={() => {
                  setMentionQuery(null);
                  setPlusMenuOpen((p) => !p);
                }}
                title="Attach files, capture screen, or open browser"
                aria-label="Add context or attachments"
                aria-expanded={plusMenuOpen}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[#F5F5F4] hover:text-white hover:bg-[#32322F] transition-colors cursor-pointer"
              >
                <Plus className="w-[18px] h-[18px] stroke-[2]" />
              </button>

              {plusMenuOpen &&
                createPortal(
                  <div
                    ref={plusPortalRef}
                    role="menu"
                    aria-label="Attachment actions"
                    data-testid="plus-action-popover"
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                      position: 'fixed',
                      left: `${plusCoords.left}px`,
                      maxHeight: 'calc(100vh - 68px)',
                      ...(plusCoords.bottom !== undefined
                        ? { bottom: `${plusCoords.bottom}px` }
                        : { top: `${Math.max(48, plusCoords.top ?? 48)}px` }),
                    }}
                    className="w-[256px] rounded-[14px] bg-[#222220] border border-white/[0.11] p-1.5 shadow-[0_22px_55px_rgba(0,0,0,0.68)] z-[9999] space-y-0.5 overflow-y-auto"
                  >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Paperclip className="w-4 h-4 text-[#A8A29E]" />
                    <span>Attach Files / Videos</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      setYoutubeOpen(true);
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Youtube className="w-4 h-4 text-[#A8A29E]" />
                    <span>YouTube URL</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleCaptureScreen()}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-[#A8A29E]" />
                    <span>
                      {isCapturingScreen ? 'Capturing...' : 'Capture Screen'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleCaptureAppshot()}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Monitor className="w-4 h-4 text-[#A8A29E]" />
                    <span>
                      {isCapturingAppshot ? 'Capturing Window...' : 'Appshot Active Window'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onOpenSketch?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Pen className="w-4 h-4 text-[#A8A29E]" />
                    <span>Sketch</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onOpenRecordSkill?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Video className="w-4 h-4 text-[#A8A29E]" />
                    <span>Record a Skill</span>
                  </button>

                  <div className="my-1 border-t border-white/[0.08]" />

                  {onToggleTeamMode && (
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={teamMode}
                      onClick={() => {
                        setPlusMenuOpen(false);
                        onToggleTeamMode();
                      }}
                      className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users className="w-4 h-4 text-[#A8A29E]" />
                        <span>Parallel Team Mode</span>
                      </span>
                      {teamMode && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={goalMode}
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onToggleGoalMode?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Target className="w-4 h-4 text-[#A8A29E]" />
                      <span>Goal Mode</span>
                    </span>
                    {goalMode && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={interviewFirst}
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onToggleInterviewFirst?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <HelpCircle className="w-4 h-4 text-[#A8A29E]" />
                      <span>Interview Me First</span>
                    </span>
                    {interviewFirst && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={deepResearch}
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onToggleDeepResearch?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Compass className="w-4 h-4 text-[#A8A29E]" />
                      <span>Deep Research</span>
                    </span>
                    {deepResearch && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={strictSourcesOnly}
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onToggleStrictSourcesOnly?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-[#A8A29E]" />
                      <span>Strict Sources Only</span>
                    </span>
                    {strictSourcesOnly && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={reviewOutlineFirst}
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onToggleReviewOutlineFirst?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center justify-between text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <FileCheck2 className="w-4 h-4 text-[#A8A29E]" />
                      <span>Review Outline First</span>
                    </span>
                    {reviewOutlineFirst && <Check className="w-3.5 h-3.5 text-[#F5F5F4]" />}
                  </button>
                  {onChangeFolder && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setPlusMenuOpen(false);
                        void onChangeFolder();
                      }}
                      className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                    >
                      <FolderSearch className="w-4 h-4 text-[#A8A29E]" />
                      <span className="truncate">
                        {activeFolder ? `Folder: ${folderLabel}` : 'Select Project Folder'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setPlusMenuOpen(false);
                      onOpenBrowserTab?.();
                    }}
                    className="w-full px-3 h-8 rounded-[9px] flex items-center gap-2.5 text-[12.5px] text-[#F5F5F4] hover:bg-[#353532] cursor-pointer"
                  >
                    <Globe className="w-4 h-4 text-[#A8A29E]" />
                    <span>Open Built-in Browser</span>
                  </button>

                  {onCreateStudioArtifact && (
                    <>
                      <div className="my-1 border-t border-white/[0.08]" />
                      <div className="px-3 py-1 text-[10px] uppercase tracking-[0.06em] text-[#A8A29E]">
                        Quick Create Studio
                      </div>
                      <div className="grid grid-cols-2 gap-1 px-1 pb-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onCreateStudioArtifact('doc');
                          }}
                          className="px-2 py-1.5 rounded-lg bg-[#191918] hover:bg-[#353532] text-[11.5px] text-[#F5F5F4] flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3 h-3 text-[#A8A29E]" />
                          <span>KIMA Doc</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onCreateStudioArtifact('slides');
                          }}
                          className="px-2 py-1.5 rounded-lg bg-[#191918] hover:bg-[#353532] text-[11.5px] text-[#F5F5F4] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Presentation className="w-3 h-3 text-[#A8A29E]" />
                          <span>Slides</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onCreateStudioArtifact('sheet');
                          }}
                          className="px-2 py-1.5 rounded-lg bg-[#191918] hover:bg-[#353532] text-[11.5px] text-[#F5F5F4] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Table className="w-3 h-3 text-[#A8A29E]" />
                          <span>Excel Sheet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onCreateStudioArtifact('preview');
                          }}
                          className="px-2 py-1.5 rounded-lg bg-[#191918] hover:bg-[#353532] text-[11.5px] text-[#F5F5F4] flex items-center gap-1.5 cursor-pointer"
                        >
                          <Code2 className="w-3 h-3 text-[#A8A29E]" />
                          <span>Site / Canvas</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>,
                document.body
              )}
            </div>
          </div>

          {/* Bottom-right: Unified Model+Effort button, Mic, Waveform/Send/Stop */}
          <div className="flex flex-wrap items-center justify-end gap-1 min-w-0 max-w-full ml-auto">

            <div ref={menuContainerRef} className="relative shrink-0">
              <button
                ref={triggerBtnRef}
                type="button"
                onClick={() => {
                  setIsModelMenuOpen((prev) => {
                    const next = !prev;
                    if (!next) setActiveFlyout(null);
                    return next;
                  });
                }}
                aria-haspopup="menu"
                aria-expanded={isModelMenuOpen}
                aria-label="Select model and effort"
                className={`h-8 px-2.5 rounded-[8px] flex items-center gap-2 text-[13.5px] transition-colors cursor-pointer whitespace-nowrap min-w-0 max-w-full ${
                  isModelMenuOpen ? 'bg-[#32322F]' : 'hover:bg-[#32322F]'
                }`}
              >
                <span className="font-medium text-[#F5F5F4] truncate">
                  {selectedModel.name}
                </span>
                <span className="text-[#9B9B96]">{selectedEffort.label}</span>
              </button>

              {isModelMenuOpen &&
                createPortal(
                  <div
                    ref={popoverRef}
                    role="menu"
                    aria-label="KIMA model and effort selector"
                    data-testid="model-selector-popover"
                    onMouseDown={(e) => e.stopPropagation()}
                    onMouseLeave={scheduleFlyoutClose}
                    style={{
                      position: 'fixed',
                      left: `${menuCoords.left}px`,
                      maxHeight: 'calc(100vh - 68px)',
                      ...(menuCoords.bottom !== undefined
                        ? { bottom: `${menuCoords.bottom}px` }
                        : { top: `${Math.max(48, menuCoords.top ?? 48)}px` }),
                    }}
                    className="w-[330px] bg-[#222220] border border-white/[0.10] rounded-[14px] p-[6px] shadow-[0_22px_55px_rgba(0,0,0,0.68)] z-[9999] overflow-y-auto"
                  >
                  <div className="space-y-0.5">
                    {PRIMARY_KIMA_MODELS.map((model) => {
                      const isSelected = model.id === selectedModel.id;
                      return (
                        <button
                          key={model.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          onMouseEnter={() => {
                            cancelFlyoutClose();
                            setActiveFlyout(null);
                          }}
                          onClick={() => {
                            onSelectModel(model.id);
                            setIsModelMenuOpen(false);
                            setActiveFlyout(null);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] text-left transition-colors cursor-pointer border ${
                            isSelected
                              ? 'bg-[#353532] border-white/[0.07]'
                              : 'border-transparent hover:bg-[#353532] hover:border-white/[0.05]'
                          }`}
                        >
                          <div className="min-w-0 pr-3">
                            <div className="text-[14px] font-medium text-[#F5F5F4] leading-tight">
                              {model.name}
                            </div>
                            <div className="text-[12px] text-[#9B9B96] truncate mt-0.5 leading-tight">
                              {model.description}
                            </div>
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#F5F5F4] shrink-0 stroke-[2.3]" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="my-1 border-t border-white/[0.08]" />

                  {/* Effort Flyout */}
                  <div
                    ref={effortRowRef}
                    className="relative"
                    onMouseEnter={() => openFlyout('effort')}
                  >
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={activeFlyout === 'effort'}
                      onClick={() => openFlyout('effort')}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] text-left transition-colors cursor-pointer border ${
                        activeFlyout === 'effort'
                          ? 'bg-[#353532] border-white/[0.06]'
                          : 'border-transparent hover:bg-[#353532]'
                      }`}
                    >
                      <span className="text-[14px] font-medium text-[#F5F5F4]">
                        Effort
                      </span>
                      <span className="flex items-center gap-1.5 text-[12.5px] text-[#9B9B96]">
                        <span>{selectedEffort.label}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#9B9B96]" />
                      </span>
                    </button>

                    {activeFlyout === 'effort' && (
                      <div
                        role="menu"
                        onMouseEnter={cancelFlyoutClose}
                        onMouseLeave={scheduleFlyoutClose}
                        className={`absolute ${
                          effortSide === 'left'
                            ? 'right-[calc(100%+15px)]'
                            : 'left-[calc(100%+15px)]'
                        } ${flyoutVClass} w-[280px] max-h-[calc(100vh-88px)] overflow-y-auto bg-[#222220] border border-white/[0.10] rounded-[14px] p-[6px] shadow-[0_22px_55px_rgba(0,0,0,0.68)] z-50`}
                      >
                        <div
                          aria-hidden="true"
                          className={`absolute top-0 bottom-0 w-5 ${
                            effortSide === 'left' ? '-right-5' : '-left-5'
                          }`}
                        />

                        <div className="px-2.5 py-2 mb-1 border-b border-white/[0.08] text-[12px] leading-[1.4] text-[#9B9B96]">
                          Higher effort means more thorough verification &amp; tool depth
                        </div>
                        <div className="space-y-0.5">
                          {EFFORT_LEVELS.map((option) => {
                            const isSelected = option.id === selectedEffort.id;
                            const depthTag =
                              option.id === 'low'
                                ? 'Fast'
                                : option.id === 'medium'
                                  ? 'Balanced'
                                  : option.id === 'high'
                                    ? 'Deep Think'
                                    : option.id === 'extra'
                                      ? 'Deep Audit'
                                      : 'Max Verification';
                            return (
                              <button
                                key={option.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isSelected}
                                onClick={() => {
                                  onSelectEffort(option.id);
                                  setActiveFlyout(null);
                                  setIsModelMenuOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-left transition-colors cursor-pointer border ${
                                  isSelected
                                    ? 'bg-[#353532] border-white/[0.07]'
                                    : 'border-transparent hover:bg-[#353532]'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-[13.5px] font-medium text-[#F5F5F4]">
                                    {option.label}
                                  </span>
                                  <span className="text-[11px] text-[#8E8E87]">
                                    {depthTag}
                                  </span>
                                  {option.recommended && (
                                    <span className="text-[10.5px] px-1.5 py-0.5 rounded-md bg-white/[0.09] text-[#E5E5E0] font-medium">
                                      Recommended
                                    </span>
                                  )}
                                </div>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-[#F5F5F4] shrink-0 stroke-[2.3]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* More models Flyout */}
                  <div
                    ref={moreRowRef}
                    className="relative"
                    onMouseEnter={() => openFlyout('more-models')}
                  >
                    <button
                      type="button"
                      aria-haspopup="menu"
                      aria-expanded={activeFlyout === 'more-models'}
                      onClick={() => openFlyout('more-models')}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-[8px] text-left transition-colors cursor-pointer border ${
                        activeFlyout === 'more-models'
                          ? 'bg-[#353532] border-white/[0.06]'
                          : 'border-transparent hover:bg-[#353532]'
                      }`}
                    >
                      <span className="text-[14px] font-medium text-[#F5F5F4]">
                        More models
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#9B9B96]" />
                    </button>

                    {activeFlyout === 'more-models' && (
                      <div
                        role="menu"
                        onMouseEnter={cancelFlyoutClose}
                        onMouseLeave={scheduleFlyoutClose}
                        className={`absolute ${
                          moreSide === 'right'
                            ? 'left-[calc(100%+15px)]'
                            : 'right-[calc(100%+15px)]'
                        } ${flyoutVAlign === 'bottom' ? 'bottom-0' : 'top-0'} w-[264px] max-h-[calc(100vh-88px)] overflow-y-auto bg-[#222220] border border-white/[0.10] rounded-[14px] p-[6px] shadow-[0_22px_55px_rgba(0,0,0,0.68)] z-50`}
                      >
                        <div
                          aria-hidden="true"
                          className={`absolute top-0 bottom-0 w-5 ${
                            moreSide === 'right' ? '-left-5' : '-right-5'
                          }`}
                        />

                        <div className="space-y-0.5">
                          {MORE_KIMA_MODELS.map((model) => {
                            const isSelected = model.id === selectedModel.id;
                            return (
                              <button
                                key={model.id}
                                type="button"
                                role="menuitemradio"
                                aria-checked={isSelected}
                                onClick={() => {
                                  onSelectModel(model.id);
                                  setActiveFlyout(null);
                                  setIsModelMenuOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-left transition-colors cursor-pointer border ${
                                  isSelected
                                    ? 'bg-[#353532] border-white/[0.07]'
                                    : 'border-transparent hover:bg-[#353532]'
                                }`}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="text-[14px] font-medium text-[#F5F5F4] leading-tight">
                                    {model.name}
                                  </div>
                                  <div className="text-[12px] text-[#9B9B96] truncate mt-0.5 leading-tight">
                                    {model.description}
                                  </div>
                                </div>
                                {isSelected && (
                                  <Check className="w-4 h-4 text-[#F5F5F4] shrink-0 stroke-[2.3]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>,
                  document.body
                )}
            </div>

            <button
              type="button"
              onClick={handleToggleVoice}
              aria-label="Voice dictation"
              title="Voice dictation"
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isVoiceActive
                  ? 'bg-[#2E2E2B] text-[#F5F5F4] ring-1 ring-white/[0.22]'
                  : 'text-[#F5F5F4] hover:text-white hover:bg-[#32322F]'
              }`}
            >
              <Mic className="w-4 h-4 stroke-[1.9]" />
            </button>

            <button
              type="button"
              onClick={handleActionClick}
              aria-label={
                isStreaming && canSend
                  ? 'Queue message'
                  : isStreaming
                    ? 'Stop generation'
                    : canSend
                      ? 'Send message'
                      : liveVoiceActive
                        ? 'Close Live Voice Orb'
                        : 'Open Live Voice Orb'
              }
              title={
                isStreaming && canSend
                  ? 'Queue message'
                  : isStreaming
                    ? 'Stop generation'
                    : canSend
                      ? 'Send message'
                      : 'Live Voice Orb'
              }
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 whitespace-nowrap ${
                isStreaming || canSend
                  ? 'bg-[#FFFFFF] hover:bg-[#F5F5F4] text-[#191918] shadow-[0_2px_10px_rgba(0,0,0,0.28)]'
                  : liveVoiceActive
                    ? 'bg-[#2E2E2B] text-[#F5F5F4] ring-1 ring-white/[0.22]'
                    : 'text-[#F5F5F4] hover:text-white hover:bg-[#32322F]'
              }`}
            >
              {isStreaming && canSend ? (
                <ArrowUp className="w-4 h-4 stroke-[2.3]" />
              ) : isStreaming ? (
                <Square className="w-3.5 h-3.5 fill-current" />
              ) : canSend ? (
                <ArrowUp className="w-4 h-4 stroke-[2.3]" />
              ) : (
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 20 20"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect x="3" y="8" width="1.7" height="4" rx="0.85" fill="currentColor" />
                  <rect x="6.3" y="5" width="1.7" height="10" rx="0.85" fill="currentColor" />
                  <rect x="9.6" y="3.5" width="1.7" height="13" rx="0.85" fill="currentColor" />
                  <rect x="12.9" y="6" width="1.7" height="8" rx="0.85" fill="currentColor" />
                  <rect x="16.2" y="8" width="1.7" height="4" rx="0.85" fill="currentColor" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
