import React, { useState, useRef, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import {
  Plus,
  Mic,
  Square,
  Paperclip,
  Image as ImageIcon,
  ArrowDown,
  CheckCircle2,
  Settings,
  Download,
  Upload,
  Trash2,
  Search,
  Hash,
  X,
  Play,
  Pause,
  Video,
  ListPlus,
  Eye,
  PanelRightClose,
  PanelRightOpen,
  Link2Off,
  Link2,
  Pencil,
  List,
  FileText,
  Volume2,
  Link,
  Filter,
  HardDrive,
  LayoutGrid,
  Cloud,
  CloudOff,
  RefreshCw,
  LogOut,
  Pin,
  PinOff,
  Hourglass,
  Target,
  Circle,
  GitMerge,
  ChevronLeft,
  ListTodo,
  Repeat,
  FolderKanban,
  Clock,
  RotateCcw,
  Check,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { 
  getAllTasksFromDB, 
  saveTaskToDB, 
  deleteTaskFromDB, 
  clearAllTasksInDB,
  getAllVaultAssetsFromDB,
  saveVaultAssetToDB,
  deleteVaultAssetFromDB,
  prepareStorage,
  getBlobForUrl,
  getTaskFromDB,
  getVaultAssetFromDB,
  onOtherTabChange,
  forgetStoredBlobs,
  clearAllLocalData
} from './db.js';
import { calculateRelevanceScore, calculateTopFocusCount } from './formula.js';
// Cloud sync goes through a light facade that loads Supabase in the background
import {
  isSupabaseConfigured,
  signInWithGoogle,
  signOut,
  onAuthStateChange,
  syncAllData,
  subscribeToCloudChanges,
  syncSingleTaskUpsert,
  syncSingleTaskDelete,
  syncSingleVaultUpsert,
  syncSingleVaultDelete,
  cancelPendingDeletes,
  onSyncEvent,
  getPendingChangeCount,
  downloadVaultAsset,
  getDriveUsage,
  deleteDriveFiles,
  deleteAllCloudData,
  renewGoogleDriveAccess,
  ensureDriveToken
} from './lib/cloud.js';
import { rememberProviderToken, isDriveTokenUsable, hasDriveRenewal, driveNeedsReconnect as needsDriveReconnect, onDriveTokenChange } from './lib/driveToken.js';
import { getKeepFilesOffline, setKeepFilesOffline, getShrinkPhotos, setShrinkPhotos } from './lib/settings.js';
import { getStorageStatus, requestPersistentStorage, requestPersistenceQuietly, formatStorage } from './lib/storageStatus.js';
import { DriveAuthError } from './lib/googleDrive.js';
import { GoogleIcon } from './components/GoogleIcon.jsx';
import { readFilesAsAssets } from './lib/media.js';
import { newId } from './lib/ids.js';
import { importWithReload, setBeforeReload } from './lib/appUpdate.js';
import { CloudFilePlaceholder } from './components/CloudFilePlaceholder.jsx';
import { SnoozeMenu, formatSnoozeUntil } from './components/SnoozeMenu.jsx';
import { SwipeableCard } from './components/SwipeableCard.jsx';
import { AudioPlayer } from './components/AudioPlayer.jsx';
import { ConfirmDeleteButton } from './components/ConfirmDeleteButton.jsx';
import MicHelpDialog from './components/MicHelpDialog.jsx';
import { LinkForm, LinkRow, LinkChip, LinkDialog, LinkFavicon } from './components/Links.jsx';
import { makeLink, linkToVaultAsset, isLinkAsset, looksLikeLink, linkHost } from './lib/links.js';
import { classifyMicError, getMicPermissionState } from './lib/micPermission.js';
import { NotesPreview } from './components/NotesPreview.jsx';
import { AutoGrowTextarea } from './components/AutoGrowTextarea.jsx';
import { YouTubeEmbed } from './components/YouTubeEmbed.jsx';
import { safeHref } from './lib/inlineMarkdown.jsx';

// Loaded on demand (code-split) so the first open only downloads what the feed needs
// (importWithReload: after a deploy, reload once instead of crashing on a missing file)
const ObsidianLiveEditor = lazy(importWithReload(() => import('./components/ObsidianLiveEditor.jsx').then(m => ({ default: m.ObsidianLiveEditor }))));
const FloatingStudioWindow = lazy(importWithReload(() => import('./components/FloatingStudioWindow.jsx').then(m => ({ default: m.FloatingStudioWindow }))));
const VaultAssetCard = lazy(importWithReload(() => import('./components/VaultAssetCards.jsx').then(m => ({ default: m.VaultAssetCard }))));
const VaultAssetRow = lazy(importWithReload(() => import('./components/VaultAssetCards.jsx').then(m => ({ default: m.VaultAssetRow }))));
const ProjectsView = lazy(importWithReload(() => import('./components/ProjectsView.jsx')));

const PanelFallback = ({ className = 'h-40' }) => (
  <div className={`${className} rounded-xl border border-neutral-800 bg-neutral-950 animate-pulse`} aria-busy="true" />
);
import { matchesTask, captureSteps, appendNotes } from './lib/capture.js';
import { formatTimeAgo } from './lib/format.js';
import { buildBackupBlob, downloadBlob, parseBackup, BackupError } from './lib/backup.js';
import { startHorizontalResize } from './lib/drag.js';
import { toast, dismissToast } from './lib/toast.js';
import { Toaster } from './components/Toaster.jsx';
import { useAudioRecorder } from './hooks/useAudioRecorder.js';
import { useFocusTrap } from './hooks/useFocusTrap.js';
import {
  getTaskPhases,
  hasRealPhases,
  withPhases,
  toggleStep,
  getFeedSteps,
  isTaskWaiting,
  isPinned,
  TASK_STATES,
  getTaskMedia,
  stripTaskMedia,
  mergeTasks,
  REPEAT_PRESETS,
  repeatKey,
  repeatLabel,
  repeatBadge,
  nextDueFrom,
  isRepeatDue,
  reopenRepeatingTask,
  normalizeTag,
  extractHashtags,
  stripTrailingHashtags,
  resumeIfDue,
  snoozeOptions,
  snoozeTask,
  relinkAttachmentIds,
} from './lib/taskModel.js';

// Completing a task with at least this much local media offers to remove it
const MEDIA_CLEANUP_MIN_BYTES = 2 * 1024 * 1024;
// Deleted tasks stay in "Recently deleted" this long
const TRASH_RETENTION_DAYS = 30;

// Text of the capture box, kept across restarts
const CAPTURE_DRAFT_KEY = 'manager_capture_draft';
function readCaptureDraft() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CAPTURE_DRAFT_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}
function writeCaptureDraft(draft) {
  try {
    const empty = !draft.inputText && !draft.descriptionText && !draft.subtasksDraft?.length &&
      !draft.newSubtaskInput && !draft.videoLinkDraft && !draft.linksDraft?.length;
    if (empty) localStorage.removeItem(CAPTURE_DRAFT_KEY);
    else localStorage.setItem(CAPTURE_DRAFT_KEY, JSON.stringify(draft));
  } catch { /* storage unavailable: nothing to restore later */ }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('feed'); // 'feed' | 'workstation' | 'vault'
  // Every task in storage, including ones in "Recently deleted" (deletedAt set).
  // `tasks` (below) is the live list used everywhere else.
  const [allTasks, setTasks] = useState([]);
  const tasks = useMemo(() => allTasks.filter(t => !t.deletedAt), [allTasks]);
  const deletedTasks = useMemo(
    () => allTasks.filter(t => t.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt),
    [allTasks]
  );
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false); // Toggleable directory

  // Settings menu state
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  // Input states. The text part of the capture draft is restored after the
  // app is closed (phones often close it in the background); files and voice
  // memos in the draft aren't.
  const [savedDraft] = useState(readCaptureDraft);
  const [inputText, setInputText] = useState(savedDraft.inputText || '');
  const [descriptionText, setDescriptionText] = useState(savedDraft.descriptionText || '');
  const [subtasksDraft, setSubtasksDraft] = useState(savedDraft.subtasksDraft || []);
  const [newSubtaskInput, setNewSubtaskInput] = useState(savedDraft.newSubtaskInput || '');
  const [imagesDraft, setImagesDraft] = useState([]);
  const [docsDraft, setDocsDraft] = useState([]);
  const [videoLinkDraft, setVideoLinkDraft] = useState(savedDraft.videoLinkDraft || '');
  const [linksDraft, setLinksDraft] = useState(Array.isArray(savedDraft.linksDraft) ? savedDraft.linksDraft : []);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [captureBusy, setCaptureBusy] = useState(false);
  const busyRef = useRef(false);
  const captureError = useRef(null);
  const [moreTools, setMoreTools] = useState(Boolean(savedDraft.descriptionText || savedDraft.subtasksDraft?.length || savedDraft.newSubtaskInput || savedDraft.videoLinkDraft || savedDraft.linksDraft?.length));
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(
    Boolean(savedDraft.descriptionText || savedDraft.subtasksDraft?.length || savedDraft.newSubtaskInput || savedDraft.videoLinkDraft)
  );
  useEffect(() => {
    writeCaptureDraft({ inputText, descriptionText, subtasksDraft, newSubtaskInput, videoLinkDraft, linksDraft });
  }, [inputText, descriptionText, subtasksDraft, newSubtaskInput, videoLinkDraft, linksDraft]);
  /** Adds a link to the capture draft; false if the address isn't usable. */
  const addDraftLink = (input) => {
    const link = makeLink(input, () => newId('link'));
    if (!link) return false;
    setLinksDraft(prev => (prev.some(l => l.url === link.url) ? prev : [...prev, link]));
    return true;
  };

  // Append mode state
  const [appendTaskId, setAppendTaskId] = useState('');
  const [showAppendPicker, setShowAppendPicker] = useState(false);

  // Audio Recording State (capture bar + workstation voice notes)
  const [audioDraft, setAudioDraft] = useState(null); // { url, duration }
  const canvasRef = useRef(null);
  const recordTargetRef = useRef(null); // task id when recording from the Workstation
  const {
    isRecording,
    seconds: recordingSeconds,
    start: startRecording,
    stop: stopRecording,
    cancel: cancelRecording,
  } = useAudioRecorder({
    canvasRef,
    onRecorded: (url, duration) => {
      // Started from a task in the Workstation: attach it there
      const target = recordTargetRef.current;
      recordTargetRef.current = null;
      if (target) attachVoiceMemo(target, url, duration);
      else setAudioDraft({ url, duration });
    },
    onError: (err) => {
      const target = recordTargetRef.current;
      recordTargetRef.current = null;
      setMicProblem({
        kind: classifyMicError(err),
        retry: () => {
          recordTargetRef.current = target;
          startRecording();
        },
      });
    },
  });
  // Why recording couldn't start (blocked / no mic / in use), with fix-it steps
  const [micProblem, setMicProblem] = useState(null);
  const closeMicHelp = useCallback(() => setMicProblem(null), []);

  // Directory Search and Filter state
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState('active'); // 'all' | 'active' | 'completed'

  // Playing audio in feed

  // Lightbox modal for image preview
  const [lightboxImageUrl, setLightboxImageUrl] = useState(null);

  // Selected task for Workstation inspection
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const selectedTaskIdRef = useRef(null);
  selectedTaskIdRef.current = selectedTaskId;

  // Workstation specific states
  const [isWorkstationSidebarOpen, setIsWorkstationSidebarOpen] = useState(true);
  const [isAddingPhase, setIsAddingPhase] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [isVaultPickerOpen, setIsVaultPickerOpen] = useState(false);
  const [showTaskLinkForm, setShowTaskLinkForm] = useState(false); // Workstation "Add link" form
  useEffect(() => setShowTaskLinkForm(false), [selectedTaskId]);
  const [vaultLinkDialog, setVaultLinkDialog] = useState(null); // null | { mode: 'add' } | { mode: 'edit', item }
  const closeVaultLinkDialog = useCallback(() => setVaultLinkDialog(null), []);
  const [viewerDoc, setViewerDoc] = useState(null);

  // Dynamic Floating Studio Window item (PDFs, docs, images, videos)
  const [studioItem, setStudioItem] = useState(null);

  // Column Resizing state
  const [workstationSidebarWidth, setWorkstationSidebarWidth] = useState(290);
  const [feedDirectoryWidth, setFeedDirectoryWidth] = useState(380);

  // Vault Assets state (IndexedDB persistent vault store)
  const [vaultAssets, setVaultAssets] = useState([]);
  const vaultAssetsRef = useRef(vaultAssets);
  vaultAssetsRef.current = vaultAssets;

  // Vault specific filter, search and action states
  const [vaultSearchQuery, setVaultSearchQuery] = useState('');
  const [vaultCategoryFilter, setVaultCategoryFilter] = useState('all'); // 'all' | 'documents' | 'audio' | 'images' | 'videos' | 'unlinked'
  const [vaultSortBy, setVaultSortBy] = useState('newest'); // 'newest' | 'oldest' | 'name'
  const [vaultViewMode, setVaultViewMode] = useState('grid'); // 'grid' | 'list'
  const [linkingAsset, setLinkingAsset] = useState(null);
  const [linkingTaskSearch, setLinkingTaskSearch] = useState('');
  // Direct audio memo recording into Vault
  const {
    isRecording: isVaultRecording,
    seconds: vaultRecordSeconds,
    start: startVaultAudioRecord,
    stop: stopVaultAudioRecord,
  } = useAudioRecorder({
    onRecorded: (url, duration) => registerAssetToVault({
      id: newId('vault-audio'),
      name: `Vault Memo ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      url,
      duration,
      type: 'audio',
      isAudio: true,
      createdAt: Date.now()
    }, 'Vault Direct'),
    onError: (err) => setMicProblem({ kind: classifyMicError(err), retry: () => startVaultAudioRecord() }),
  });
  const vaultDirectUploadInputRef = useRef(null);

  // Hidden file inputs
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);

  // User Authentication & Cloud Sync State
  const [user, setUser] = useState(null);
  const [syncStatus, setSyncStatus] = useState('local'); // 'local' | 'syncing' | 'synced' | 'error'
  const [isAuthMenuOpen, setIsAuthMenuOpen] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const userRef = useRef(null);

  // Settings: photo shrinking, Drive usage, destructive actions
  const [shrinkPhotos, setShrinkPhotosState] = useState(() => getShrinkPhotos());
  const [driveUsage, setDriveUsage] = useState(null); // null | 'loading' | { totalBytes, fileCount, orphans, orphanBytes }
  const [isDeleteEverythingOpen, setIsDeleteEverythingOpen] = useState(false);
  const [deleteEverythingText, setDeleteEverythingText] = useState('');
  const [isDeletingEverything, setIsDeletingEverything] = useState(false);

  // Storage on this device (shown in Settings)
  const [storageStatus, setStorageStatus] = useState(null);
  const refreshStorageStatus = () => getStorageStatus().then(setStorageStatus).catch(() => {});

  // Load tasks & vault assets on mount from IndexedDB
  useEffect(() => {
    async function loadData() {
      // Ask the browser not to clear our data under storage pressure / inactivity
      requestPersistenceQuietly().then(refreshStorageStatus);
      // Moves legacy base64 media into the blob store and drops unused files
      await prepareStorage();
      const data = await getAllTasksFromDB();
      setTasks(data);
      const vaultData = await getAllVaultAssetsFromDB();
      setVaultAssets(vaultData);
    }
    loadData();
  }, []);

  // Single-flight full sync: concurrent callers share one run so the same
  // asset is never uploaded to Drive twice.
  const syncInFlightRef = useRef(null);
  const runFullSync = (activeUser) => {
    if (!activeUser) return Promise.resolve();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      refreshPendingCount();
      return Promise.resolve(); // resumes automatically on the 'online' event
    }
    if (syncInFlightRef.current) return syncInFlightRef.current;
    setSyncStatus('syncing');
    const run = (async () => {
      try {
        await flushPendingSaves(); // typing that hasn't been saved yet goes up too
        const result = await syncAllData(activeUser);
        applyLoadedTasks(await getAllTasksFromDB());
        setVaultAssets(await getAllVaultAssetsFromDB());
        setSyncStatus(result?.success ? 'synced' : 'error');
        if (!result?.success) console.warn('Sync finished with errors:', result?.error);
      } catch (err) {
        console.warn('Sync error:', err);
        setSyncStatus('error');
      } finally {
        syncInFlightRef.current = null;
        refreshPendingCount();
      }
    })();
    syncInFlightRef.current = run;
    return run;
  };

  // ── Connectivity & sync health ──
  const [keepFilesOffline, setKeepFilesOfflineState] = useState(() => getKeepFilesOffline());
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const refreshPendingCount = async () => {
    if (!userRef.current) return setPendingCount(0);
    try {
      setPendingCount(await getPendingChangeCount());
    } catch { /* non-critical */ }
  };

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      if (userRef.current && isMainTabRef.current) runFullSync(userRef.current);
    };
    const goOffline = () => {
      setIsOnline(false);
      refreshPendingCount();
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Coming back to the app: phones pause live updates while it's in the
  // background, so catch up on changes made elsewhere (only fetches what changed).
  useEffect(() => {
    const RESUME_SYNC_AFTER_MS = 30 * 1000;
    let hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = null;
      if (away >= RESUME_SYNC_AFTER_MS && userRef.current && isMainTabRef.current) {
        runFullSync(userRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // While offline (or after a failed sync) keep the "N changes waiting" count fresh
  useEffect(() => {
    if (!user || (isOnline && syncStatus !== 'error')) return;
    refreshPendingCount();
    const interval = setInterval(refreshPendingCount, 5000);
    return () => clearInterval(interval);
  }, [user, isOnline, syncStatus]);

  // Sync activity + backup problems reported by lib/sync.js
  useEffect(() => {
    let failedNames = [];
    let failTimer = null;
    return onSyncEvent(event => {
      if (event.kind === 'synced') {
        setLastSyncedAt(event.at);
        return;
      }
      if (event.kind === 'upload-failed') {
        // Batch failures from one sync into a single notice
        failedNames.push(event.name);
        clearTimeout(failTimer);
        failTimer = setTimeout(() => {
          const names = failedNames;
          failedNames = [];
          toast.error(names.length === 1
            ? `"${names[0]}" isn't backed up to Google Drive yet. It's safe on this device; Manager will retry on the next sync.`
            : `${names.length} files aren't backed up to Google Drive yet. They're safe on this device; Manager will retry on the next sync.`);
        }, 1000);
      }
    });
  }, []);

  // ── One "main" tab per device ──
  // When the app is open more than once (installed app + browser tab), only
  // one copy runs automatic work: full syncs, bringing repeating tasks back,
  // repairs. Others still save and sync their own edits. Uses the Web Locks
  // API; the lock passes to another copy when the main one closes.
  const hasLocks = typeof navigator !== 'undefined' && !!navigator.locks?.request;
  const [isMainTab, setIsMainTab] = useState(!hasLocks);
  const isMainTabRef = useRef(!hasLocks);
  useEffect(() => {
    if (!hasLocks) return;
    let release;
    const controller = new AbortController(); // cancels a still-waiting request on cleanup
    navigator.locks.request('manager-main-tab', { signal: controller.signal }, () => {
      isMainTabRef.current = true;
      setIsMainTab(true);
      if (userRef.current) runFullSync(userRef.current);
      return new Promise(resolve => { release = resolve; }); // held while this copy is open
    }).catch(() => { /* aborted on cleanup */ });
    return () => {
      controller.abort();
      release?.();
    };
  }, []);

  // Apply writes made by other copies of the app on this device
  useEffect(() => onOtherTabChange(async ({ store, op, id }) => {
    if (store === 'tasks') {
      if (op === 'clear') {
        forgetStoredBlobs();
        applyLoadedTasks(await getAllTasksFromDB());
        return;
      }
      if (pendingSavesRef.current.has(id)) return; // keep what's being typed here
      const fresh = op === 'put' ? await getTaskFromDB(id) : null;
      const current = tasksRef.current;
      const next = fresh
        ? (current.some(t => t.id === id) ? current.map(t => (t.id === id ? fresh : t)) : [fresh, ...current])
        : current.filter(t => t.id !== id);
      tasksRef.current = next;
      setTasks(next);
    } else if (store === 'vault') {
      if (op === 'clear') {
        forgetStoredBlobs();
        setVaultAssets(await getAllVaultAssetsFromDB());
        return;
      }
      const fresh = op === 'put' ? await getVaultAssetFromDB(id) : null;
      setVaultAssets(prev => (fresh
        ? (prev.some(v => v.id === id) ? prev.map(v => (v.id === id ? fresh : v)) : [...prev, fresh])
        : prev.filter(v => v.id !== id)));
    }
  }), []);

  // Initialize Auth listener and Supabase sync.
  // supabase-js v2 emits INITIAL_SESSION on subscribe, which covers app start.
  useEffect(() => {
    const { data: { subscription } } = onAuthStateChange((event, session) => {
      if (session?.user) {
        rememberProviderToken(session);
        const activeUser = session.user;
        const isNewUser = userRef.current?.id !== activeUser.id;
        setUser(activeUser);
        userRef.current = activeUser;
        // Token refreshes don't need a full re-sync; realtime keeps us current.
        // Only the main tab syncs automatically (it also syncs once it becomes main).
        if ((event !== 'TOKEN_REFRESHED' || isNewUser) && isMainTabRef.current) {
          runFullSync(activeUser);
        }
      } else if (event === 'SIGNED_OUT') {
        setUser(null);
        userRef.current = null;
        setSyncStatus('local');
      }
    });

    return () => {
      if (subscription?.unsubscribe) subscription.unsubscribe();
    };
  }, []);

  // Google Drive token health: Google access tokens expire after ~1h. They're
  // renewed in the background (/api/google-refresh); "Reconnect Drive" only
  // shows when that renewal is missing or failing.
  const [driveNeedsReconnect, setDriveNeedsReconnect] = useState(false);
  useEffect(() => {
    if (!user) {
      setDriveNeedsReconnect(false);
      return;
    }
    const check = () => {
      if (!isDriveTokenUsable() && hasDriveRenewal()) ensureDriveToken().catch(() => {});
      setDriveNeedsReconnect(needsDriveReconnect());
    };
    check();
    const unsubscribe = onDriveTokenChange(() => setDriveNeedsReconnect(needsDriveReconnect()));
    const interval = setInterval(check, 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user]);

  const reconnectGoogleDrive = async () => {
    try {
      // A stored refresh token can restore access without leaving the app.
      if (await renewGoogleDriveAccess()) {
        toast.success('Google Drive reconnected.');
        if (userRef.current && isMainTabRef.current) runFullSync(userRef.current);
        return;
      }
      // Otherwise re-run Google OAuth: it issues fresh tokens and SIGNED_IN
      // triggers a full sync that uploads/deletes anything that was deferred.
      await signInWithGoogle();
    } catch (err) {
      console.error('Drive reconnect error:', err);
      toast.error(err.message);
    }
  };

  // ── Settings actions ──
  const driveErrorToast = (err, what) => {
    if (err instanceof DriveAuthError || err?.name === 'DriveAuthError') {
      toast.error(`Google Drive access expired. Reconnect Drive to ${what}.`, {
        action: { label: 'Reconnect', onClick: reconnectGoogleDrive },
      });
    } else {
      toast.error(`Couldn't ${what}: ${err?.message || 'unknown error'}`);
    }
  };

  const handleCheckDriveUsage = async () => {
    setDriveUsage('loading');
    try {
      setDriveUsage(await getDriveUsage(userRef.current));
    } catch (err) {
      setDriveUsage(null);
      driveErrorToast(err, 'check Drive usage');
    }
  };

  const handleCleanDriveOrphans = async () => {
    if (!driveUsage?.orphans?.length) return;
    const { orphans, orphanBytes } = driveUsage;
    setDriveUsage('loading');
    try {
      const removed = await deleteDriveFiles(orphans.map(f => f.id));
      toast.success(`Removed ${removed} unused file${removed === 1 ? '' : 's'} from Google Drive (${formatStorage(orphanBytes)}).`);
      setDriveUsage(await getDriveUsage(userRef.current));
    } catch (err) {
      setDriveUsage(null);
      driveErrorToast(err, 'clean up Drive');
    }
  };

  const resetLocalState = () => {
    pendingSavesRef.current.forEach(timer => clearTimeout(timer));
    pendingSavesRef.current.clear();
    tasksRef.current = [];
    setTasks([]);
    setVaultAssets([]);
    setSelectedTaskId(null);
  };

  // Clears this device only. Signed in: unsynced changes go up first, then
  // everything downloads again from the account.
  const handleClearThisDevice = async () => {
    setIsSettingsOpen(false);
    const activeUser = userRef.current;
    if (activeUser) {
      if (navigator.onLine === false) {
        toast.error("You're offline. Connect first so unsynced changes aren't lost, then try again.");
        return;
      }
      await runFullSync(activeUser);
      if ((await getPendingChangeCount()) > 0) {
        toast.error("Some changes haven't synced yet, so this device wasn't cleared. Try again in a moment.");
        return;
      }
    }
    await clearAllLocalData();
    resetLocalState();
    if (activeUser) {
      toast.success('This device was cleared. Downloading your tasks from your account…');
      runFullSync(activeUser);
    } else {
      toast.success('All tasks and files were removed from this device.');
    }
  };

  const handleDeleteEverything = async () => {
    if (deleteEverythingText.trim().toUpperCase() !== 'DELETE') return;
    setIsDeletingEverything(true);
    try {
      await deleteAllCloudData(userRef.current);
      await clearAllLocalData();
      resetLocalState();
      setIsDeleteEverythingOpen(false);
      toast.success('Everything was deleted: your account data, your Drive files and this device.');
    } catch (err) {
      driveErrorToast(err, 'delete everything');
    } finally {
      setIsDeletingEverything(false);
    }
  };

  // Realtime updates subscription
  useEffect(() => {
    if (!user) return;
    const sub = subscribeToCloudChanges(user, {
      onTasksChange: (freshTasks) => applyLoadedTasks(freshTasks),
      onVaultChange: (freshVault) => setVaultAssets(freshVault),
    });
    return () => {
      if (sub?.unsubscribe) sub.unsubscribe();
    };
  }, [user]);

  // Every local save stamps `updatedAt`; sync uses it to decide which side is newer.
  const saveTask = async (stamped, { strict = false } = {}) => {
    await saveTaskToDB(stamped, { strict });
    if (userRef.current) {
      syncSingleTaskUpsert(stamped, userRef.current);
    }
    return stamped;
  };

  // ── Task mutations ──
  // Side effects (IndexedDB + cloud writes) must not run inside setState
  // updaters: React may call updaters twice (always in StrictMode), which
  // doubled every write. Instead, changes are computed from `tasksRef` (the
  // latest task list, updated synchronously here), committed to state as a
  // plain value, and saved once.
  const tasksRef = useRef(allTasks);
  tasksRef.current = allTasks; // includes deleted tasks; commitTasks skips them unless asked

  // ── Debounced saving for typing ──
  // Text fields (title, notes, "waiting on") update the screen on every
  // keystroke but are saved (locally and to the cloud) once typing pauses,
  // and always when you switch task/tab or leave the app.
  const SAVE_DEBOUNCE_MS = 700;
  const pendingSavesRef = useRef(new Map()); // taskId → timeout id

  const flushPendingSave = (id) => {
    const timer = pendingSavesRef.current.get(id);
    if (timer === undefined) return Promise.resolve();
    clearTimeout(timer);
    pendingSavesRef.current.delete(id);
    const task = tasksRef.current.find(t => t.id === id);
    return task ? saveTask(task) : Promise.resolve();
  };
  const flushPendingSaves = () => Promise.all([...pendingSavesRef.current.keys()].map(flushPendingSave));
  // An automatic reload for a new version saves typing first
  useEffect(() => { setBeforeReload(() => flushPendingSaves()); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Replaces state with tasks loaded from storage, keeping unsaved local edits. */
  const applyLoadedTasks = (fresh) => {
    const pending = pendingSavesRef.current;
    const next = pending.size === 0
      ? fresh
      : fresh.map(t => (pending.has(t.id) ? (tasksRef.current.find(x => x.id === t.id) || t) : t));
    tasksRef.current = next;
    setTasks(next);
  };

  /**
   * Applies `mapper` to every task; saves and returns the ones it changed.
   * `{ debounce: true }` delays the save while the user is typing.
   * Tasks in "Recently deleted" are left alone unless `{ includeDeleted: true }`.
   */
  const commitTasks = (mapper, { debounce = false, includeDeleted = false } = {}) => {
    const now = Date.now();
    const changed = [];
    const next = tasksRef.current.map(t => {
      if (t.deletedAt && !includeDeleted) return t;
      const u = mapper(t);
      if (!u || u === t) return t;
      const stamped = { ...u, updatedAt: now };
      changed.push(stamped);
      return stamped;
    });
    if (changed.length === 0) return [];
    tasksRef.current = next;
    setTasks(next);
    changed.forEach(t => {
      const timers = pendingSavesRef.current;
      if (timers.has(t.id)) clearTimeout(timers.get(t.id));
      if (debounce) {
        timers.set(t.id, setTimeout(() => flushPendingSave(t.id), SAVE_DEBOUNCE_MS));
      } else {
        timers.delete(t.id);
        saveTask(t); // includes any pending typed changes
      }
    });
    return changed;
  };

  /** Updates one task. `update` is a patch object or `(task) => newTask`. */
  const commitTask = (id, update, opts) => {
    const [changed] = commitTasks(t => {
      if (t.id !== id) return t;
      return typeof update === 'function' ? update(t) : { ...t, ...update };
    }, opts);
    return changed;
  };

  // Switching task or tab saves any typing straight away
  useEffect(() => {
    flushPendingSaves();
  }, [selectedTaskId, activeTab]);

  // Never lose typing: save immediately when the app is hidden or closed
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushPendingSaves();
    };
    const onPageHide = () => flushPendingSaves();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  /** Inserts or replaces tasks (by id) and saves them. */
  const upsertTasks = async (list, { persistFirst = false } = {}) => {
    const now = Date.now();
    const stampedList = list.map(t => ({ ...t, updatedAt: now }));
    if (persistFirst) await Promise.all(stampedList.map(t => saveTask(t, { strict: true })));
    const byId = new Map(tasksRef.current.map(t => [t.id, t]));
    const fresh = stampedList.filter(t => !byId.has(t.id));
    stampedList.forEach(t => byId.set(t.id, t));
    // New tasks go first (newest-first, like before); replaced ones keep their position
    const next = [...fresh, ...tasksRef.current.map(t => byId.get(t.id))];
    tasksRef.current = next;
    setTasks(next);
    if (!persistFirst) await Promise.all(stampedList.map(t => saveTask(t)));
    return stampedList;
  };

  /** Brings back a deleted task (Undo). Its attachments were never removed from the Vault. */
  const restoreTask = async (snapshot) => {
    cancelPendingDeletes({ taskIds: [snapshot.id] });
    await upsertTasks([snapshot]);
  };

  /** Removes a task for good, on every device. Its attachments stay in the Vault. */
  const deleteTaskForever = async (id) => {
    const timers = pendingSavesRef.current;
    if (timers.has(id)) {
      clearTimeout(timers.get(id));
      timers.delete(id);
    }
    await deleteTaskFromDB(id);
    tasksRef.current = tasksRef.current.filter(t => t.id !== id);
    setTasks(tasksRef.current);
    if (selectedTaskIdRef.current === id) setSelectedTaskId(null);
    // Queued even when signed out, so the cloud copy can't resurrect it later
    syncSingleTaskDelete(id, userRef.current);
  };

  /** Brings a task back from "Recently deleted". */
  const restoreDeletedTask = (id) => {
    commitTask(id, t => ({ ...t, deletedAt: null, lastInteractedAt: Date.now() }), { includeDeleted: true });
  };

  /**
   * Deleting moves a task to "Recently deleted" (kept 30 days, synced like any
   * other change). `permanent` skips that (used by merge, which has its own Undo).
   */
  const removeTask = async (id, { silent = false, permanent = false } = {}) => {
    const snapshot = tasksRef.current.find(t => t.id === id);
    if (!snapshot) return;
    if (permanent || snapshot.deletedAt) {
      await deleteTaskForever(id);
      return;
    }
    if (selectedTaskIdRef.current === id) setSelectedTaskId(null);
    commitTask(id, t => ({ ...t, deletedAt: Date.now(), pinnedAt: null }));
    if (!silent) {
      toast.info(`Moved "${snapshot.title || 'task'}" to Recently deleted`, {
        duration: 7000,
        action: { label: 'Undo', onClick: () => restoreDeletedTask(id) },
      });
    }
  };

  const registerAssetToVault = async (asset, taskTitle = '', strict = false) => {
    const vaultItem = {
      ...asset,
      sourceTask: taskTitle || 'Quick Capture',
      registeredAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveVaultAssetToDB(vaultItem, { strict });
    setVaultAssets(prev => {
      const filtered = prev.filter(v => (v.id ? v.id !== asset.id : v.url !== asset.url));
      return [...filtered, vaultItem];
    });
    if (userRef.current) {
      syncSingleVaultUpsert(vaultItem, userRef.current);
    }
  };

  /** Adds a finished recording to a task (and the Vault). */
  const attachVoiceMemo = async (taskId, url, duration) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) return;
    const existing = task.audios?.length
      ? task.audios
      : (task.audioUrl ? [{ id: 'audio-legacy-' + task.id, name: 'Voice Memo', url: task.audioUrl, duration: task.audioDuration || 1, createdAt: task.createdAt || Date.now() }] : []);
    const memo = { id: newId('audio'), name: `Voice Memo ${existing.length + 1}`, url, duration, createdAt: Date.now() };
    const list = [...existing, memo];
    commitTask(taskId, t => ({ ...t, audios: list, audioUrl: list[0].url, audioDuration: list[0].duration || 0, lastInteractedAt: Date.now() }));
    await registerAssetToVault(memo, task.title);
    toast.success(`Voice memo added to "${task.title}"`);
  };

  // ── Web links (task.links + Vault entries with the same id) ──
  /** Adds a link to a task and the Vault. Returns the link, or null if the URL is unusable. */
  const addLinkToTask = async (taskId, input) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    const link = task && makeLink(input, () => newId('link'));
    if (!link) return null;
    if ((task.links || []).some(l => l.url === link.url)) {
      toast.info(`"${task.title}" already has that link.`);
      return null;
    }
    commitTask(taskId, t => ({ ...t, links: [...(t.links || []), link], lastInteractedAt: Date.now() }));
    await registerAssetToVault(linkToVaultAsset(link), task.title);
    return link;
  };

  /** Saves a link straight into the Vault (not attached to any task). */
  const addLinkToVault = async (input) => {
    const link = makeLink(input, () => newId('link'));
    if (!link) return null;
    const existing = vaultAssetsRef.current.find(v => isLinkAsset(v) && v.url === link.url);
    if (existing) {
      toast.info(`"${existing.name}" is already in the Vault.`);
      return null;
    }
    await registerAssetToVault(linkToVaultAsset(link), 'Vault Direct');
    return link;
  };

  /** Renames / re-points a link in the Vault and on every task that has it. */
  const updateLinkEverywhere = async (linkId, { url, name }) => {
    const clean = makeLink({ url, name, id: linkId }, () => linkId);
    if (!clean) return;
    const patch = { name: clean.name, url: clean.url };
    commitTasks(t => (
      (t.links || []).some(l => l.id === linkId)
        ? { ...t, links: t.links.map(l => (l.id === linkId ? { ...l, ...patch } : l)), lastInteractedAt: Date.now() }
        : t
    ));
    const vaultItem = vaultAssetsRef.current.find(v => v.id === linkId);
    if (vaultItem) {
      const updated = { ...vaultItem, ...patch, updatedAt: Date.now() };
      await saveVaultAssetToDB(updated);
      setVaultAssets(prev => prev.map(v => (v.id === linkId ? updated : v)));
      if (userRef.current) syncSingleVaultUpsert(updated, userRef.current);
    }
  };

  /** Takes a link off a task; it stays in the Vault. */
  const removeLinkFromTask = (taskId, linkId) => {
    commitTask(taskId, t => ({ ...t, links: (t.links || []).filter(l => l.id !== linkId), lastInteractedAt: Date.now() }));
  };

  // ── Attachments that live in Google Drive until opened ──
  // Task attachments and Vault entries share ids, so a file downloaded once
  // (into the Vault record) serves every place it's attached.
  const vaultById = useMemo(() => new Map((vaultAssets || []).map(v => [v.id, v])), [vaultAssets]);

  /** Local URL for an attachment, or '' when it's only in Google Drive. */
  const assetUrl = (item) => item?.url || (item?.id && vaultById.get(item.id)?.url) || '';

  const downloadsInFlight = useRef(new Map());
  /** Returns a usable URL, downloading from Drive if needed ('' if unavailable). */
  const ensureAssetUrl = async (item) => {
    const existing = assetUrl(item);
    if (existing) return existing;
    const vaultItem = (item?.id && vaultById.get(item.id)) ||
      (item?.driveFileId && vaultAssets.find(v => v.driveFileId === item.driveFileId)) ||
      (item?.driveFileId ? item : null);
    if (!vaultItem?.driveFileId) {
      toast.error(`"${item?.name || 'This file'}" isn't on this device and has no Google Drive copy yet. Open it on the device you added it from.`);
      return '';
    }
    const key = vaultItem.driveFileId;
    if (!downloadsInFlight.current.has(key)) {
      const loadingId = toast.info(`Downloading "${vaultItem.name || 'file'}" from Google Drive…`, { duration: 0 });
      downloadsInFlight.current.set(key, downloadVaultAsset(vaultItem)
        .then(url => {
          setVaultAssets(prev => prev.map(v => (v.id === vaultItem.id ? { ...v, url } : v)));
          return url;
        })
        .catch(err => {
          if (err instanceof DriveAuthError) {
            toast.error('Google Drive access expired. Reconnect Drive to download this file.', {
              action: { label: 'Reconnect', onClick: reconnectGoogleDrive },
            });
          } else {
            toast.error(`Couldn't download "${vaultItem.name || 'file'}": ${err.message}`);
          }
          return '';
        })
        .finally(() => {
          dismissToast(loadingId);
          downloadsInFlight.current.delete(key);
        }));
    }
    return downloadsInFlight.current.get(key);
  };

  /** Opens an attachment in the floating viewer, downloading it first if needed. */
  const openInStudio = async (item) => {
    // Web links open in the browser (a new tab, or the browser app when installed)
    if (isLinkAsset(item)) {
      if (item.url) window.open(item.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const url = await ensureAssetUrl(item);
    if (url) setStudioItem({ ...item, url });
  };

  // ── Backup export / import (format + validation live in lib/backup.js) ──
  const handleExportBackup = async () => {
    try {
      const [allTasks, allVault] = await Promise.all([getAllTasksFromDB(), getAllVaultAssetsFromDB()]);
      const blob = await buildBackupBlob(allTasks, allVault);
      downloadBlob(blob, `manager-backup-${new Date().toISOString().split('T')[0]}.json`);
    } catch (err) {
      console.error('Export failed:', err);
      toast.error('Export failed: ' + (err?.message || 'unknown error'));
    }
  };

  const handleImportBackup = async (file) => {
    let backup;
    try {
      backup = parseBackup(await file.text());
    } catch (err) {
      toast.error(err instanceof BackupError ? err.message : 'Import failed: could not read the file.');
      return;
    }
    const { tasks: validTasks, vault: validVault, skipped } = backup;

    cancelPendingDeletes({
      taskIds: validTasks.map(t => t.id),
      vaultIds: validVault.map(v => v.id),
    });

    // upsertTasks stamps updatedAt = now, so restored data wins over older cloud copies
    const savedTasks = await upsertTasks(validTasks);

    const savedVault = [];
    for (const asset of validVault) {
      const stamped = { ...asset, updatedAt: Date.now() };
      await saveVaultAssetToDB(stamped);
      savedVault.push(stamped);
      if (userRef.current) syncSingleVaultUpsert(stamped, userRef.current);
    }

    // Merge into existing vault state instead of replacing it (tasks merged by upsertTasks)
    if (savedVault.length) {
      setVaultAssets(prev => {
        const map = new Map(prev.map(item => [item.id, item]));
        savedVault.forEach(item => map.set(item.id, item));
        return [...map.values()];
      });
    }

    toast.success(
      `Imported ${savedTasks.length} task(s)` +
      (savedVault.length ? ` and ${savedVault.length} vault item(s)` : '') +
      (skipped ? `. Skipped ${skipped} invalid entr${skipped === 1 ? 'y' : 'ies'}.` : '.')
    );
  };

  // Helper to determine which tasks currently reference a given asset
  // (Empty URLs never match: files that are only in Google Drive have none.)
  const getAssetLinkedTasks = (asset, list = tasks) => {
    const targetId = asset.id;
    const targetUrl = asset.url;
    const linkOnly = isLinkAsset(asset); // a saved link only counts where it's attached as a link
    return list.filter(t => {
      const hasLink = (t.links || []).some(l => (targetId && l.id === targetId) || (targetUrl && l.url === targetUrl));
      if (linkOnly) return hasLink;
      const hasDoc = (t.documents || []).some(d => (targetId && d.id === targetId) || (targetUrl && d.url === targetUrl));
      const hasImg = (t.images || []).some(im => (targetId && im.id === targetId) || (targetUrl && im.url === targetUrl));
      const hasAud = (t.audios || []).some(a => (targetId && a.id === targetId) || (targetUrl && a.url === targetUrl)) || (targetUrl && t.audioUrl === targetUrl);
      const hasVid = (targetUrl && t.videoLink === targetUrl) || (t.videos || []).some(v => (targetId && v.id === targetId) || (targetUrl && v.url === targetUrl));
      return hasDoc || hasImg || hasAud || hasVid;
    });
  };

  // Unified Vault asset collections combining persistent vaultAssets with any task references.
  // Saved web links are their own category and never count as files.
  const mediaVaultAssets = useMemo(() => (vaultAssets || []).filter(v => !isLinkAsset(v)), [vaultAssets]);

  const allVaultLinks = useMemo(() => {
    const linkMap = new Map();
    (vaultAssets || []).filter(isLinkAsset).forEach(l => {
      linkMap.set(l.id || l.url, { ...l, category: 'link', isLink: true });
    });
    tasks.forEach(t => {
      (t.links || []).forEach(l => {
        const key = l.id || l.url;
        if (!linkMap.has(key)) linkMap.set(key, { ...l, category: 'link', isLink: true, sourceTask: t.title, taskId: t.id });
      });
    });
    return Array.from(linkMap.values());
  }, [vaultAssets, tasks]);

  const allVaultAudios = useMemo(() => {
    const audioMap = new Map();
    mediaVaultAssets.filter(v =>
      v.category === 'audio' || 
      v.type === 'audio' || 
      v.type?.includes('audio') || 
      v.isAudio || 
      v.duration !== undefined || 
      v.name?.includes('Voice Memo') || 
      /\.(mp3|wav|ogg|m4a|weba|aac|flac)$/i.test(v.name || '')
    ).forEach(a => {
      audioMap.set(a.id || a.url, { ...a, category: 'audio', isAudio: true });
    });
    tasks.forEach(t => {
      const list = (t.audios && t.audios.length > 0) ? t.audios : (t.audioUrl ? [{ id: t.id + '-audio', name: 'Voice Memo', url: t.audioUrl, duration: t.audioDuration }] : []);
      list.forEach(a => {
        const key = a.id || a.url;
        if (!audioMap.has(key)) {
          audioMap.set(key, { ...a, category: 'audio', isAudio: true, sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(audioMap.values());
  }, [mediaVaultAssets, tasks]);

  const allVaultImages = useMemo(() => {
    const imgMap = new Map();
    mediaVaultAssets.filter(v =>
      v.category === 'image' || 
      v.type === 'image' || 
      v.type?.includes('image') || 
      /\.(png|jpe?g|webp|gif|svg|bmp|ico|tiff)$/i.test(v.name || '') || 
      v.url?.startsWith('data:image/')
    ).forEach(img => {
      imgMap.set(img.id || img.url, { ...img, category: 'image' });
    });
    tasks.forEach(t => {
      (t.images || []).forEach(img => {
        const key = img.id || img.url;
        if (!imgMap.has(key)) {
          imgMap.set(key, { ...img, category: 'image', sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(imgMap.values());
  }, [mediaVaultAssets, tasks]);

  const allVaultVideos = useMemo(() => {
    const videoMap = new Map();
    mediaVaultAssets.filter(v =>
      v.category === 'video' || 
      v.type === 'video' || 
      v.type?.includes('video') || 
      v.isVideo || 
      /\.(mp4|mov|avi|mkv)$/i.test(v.name || '') || 
      (v.name?.endsWith('.webm') && !v.duration && !v.isAudio)
    ).forEach(v => {
      videoMap.set(v.id || v.url, { ...v, category: 'video', isVideo: true });
    });
    tasks.forEach(t => {
      if (t.videoLink) {
        const id = 'video-link-' + t.id;
        if (!videoMap.has(t.videoLink)) {
          videoMap.set(t.videoLink, {
            id,
            name: t.title ? `Video: ${t.title}` : 'Video Link',
            url: t.videoLink,
            isVideo: true,
            category: 'video',
            sourceTask: t.title,
            taskId: t.id
          });
        }
      }
      (t.videos || []).forEach(v => {
        const key = v.id || v.url;
        if (!videoMap.has(key)) {
          videoMap.set(key, { ...v, category: 'video', isVideo: true, sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(videoMap.values());
  }, [mediaVaultAssets, tasks]);

  const allVaultDocs = useMemo(() => {
    const docMap = new Map();
    mediaVaultAssets.filter(v => {
      const isAudio = v.category === 'audio' || v.type === 'audio' || v.type?.includes('audio') || v.isAudio || v.duration !== undefined || v.name?.includes('Voice Memo') || /\.(mp3|wav|ogg|m4a|weba|aac|flac)$/i.test(v.name || '');
      const isImage = v.category === 'image' || v.type === 'image' || v.type?.includes('image') || /\.(png|jpe?g|webp|gif|svg|bmp|ico|tiff)$/i.test(v.name || '') || v.url?.startsWith('data:image/');
      const isVideo = v.category === 'video' || v.type === 'video' || v.type?.includes('video') || v.isVideo || /\.(mp4|mov|avi|mkv)$/i.test(v.name || '');
      return !isAudio && !isImage && !isVideo;
    }).forEach(d => {
      docMap.set(d.id || d.url, { ...d, category: 'document' });
    });
    tasks.forEach(t => {
      (t.documents || []).forEach(d => {
        const key = d.id || d.url;
        if (!docMap.has(key)) {
          docMap.set(key, { ...d, category: 'document', sourceTask: t.title, taskId: t.id });
        }
      });
    });
    return Array.from(docMap.values());
  }, [mediaVaultAssets, tasks]);

  // Unified list of all assets across all categories with linked task metadata
  const allVaultUnified = useMemo(() => {
    const all = [
      ...allVaultDocs,
      ...allVaultAudios,
      ...allVaultImages,
      ...allVaultVideos,
      ...allVaultLinks
    ];
    return all.map(item => {
      const linked = getAssetLinkedTasks(item);
      return {
        ...item,
        linkedTasks: linked,
        // Files of tasks in "Recently deleted" still count as used, so a restore gets them back.
        // Saved links are bookmarks that take no space: never "clutter" to clean up.
        isUnlinked: item.category !== 'link' && linked.length === 0 && getAssetLinkedTasks(item, deletedTasks).length === 0
      };
    });
  }, [allVaultDocs, allVaultAudios, allVaultImages, allVaultVideos, allVaultLinks, tasks, deletedTasks]);

  // Filtered & Sorted Vault Items based on user selections
  const filteredAndSortedVaultItems = useMemo(() => {
    let result = [...allVaultUnified];

    if (vaultCategoryFilter === 'documents') {
      result = result.filter(item => item.category === 'document');
    } else if (vaultCategoryFilter === 'audio') {
      result = result.filter(item => item.category === 'audio');
    } else if (vaultCategoryFilter === 'images') {
      result = result.filter(item => item.category === 'image');
    } else if (vaultCategoryFilter === 'videos') {
      result = result.filter(item => item.category === 'video');
    } else if (vaultCategoryFilter === 'links') {
      result = result.filter(item => item.category === 'link');
    } else if (vaultCategoryFilter === 'unlinked') {
      result = result.filter(item => item.isUnlinked);
    }

    if (vaultSearchQuery.trim()) {
      const q = vaultSearchQuery.toLowerCase();
      result = result.filter(item =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.category === 'link' && (item.url || '').toLowerCase().includes(q)) ||
        (item.sourceTask || '').toLowerCase().includes(q) ||
        item.linkedTasks?.some(t => t.title.toLowerCase().includes(q))
      );
    }

    result.sort((a, b) => {
      if (vaultSortBy === 'name') {
        return (a.name || '').localeCompare(b.name || '');
      } else if (vaultSortBy === 'oldest') {
        return (a.createdAt || a.registeredAt || 0) - (b.createdAt || b.registeredAt || 0);
      }
      return (b.createdAt || b.registeredAt || 0) - (a.createdAt || a.registeredAt || 0);
    });

    return result;
  }, [allVaultUnified, vaultCategoryFilter, vaultSearchQuery, vaultSortBy]);

  const unlinkedVaultCount = useMemo(() => {
    return allVaultUnified.filter(item => item.isUnlinked).length;
  }, [allVaultUnified]);

  // Link any Vault asset to an active task
  const handleLinkAssetToTask = (asset, targetTaskId) => {
    const targetTask = tasksRef.current.find(t => t.id === targetTaskId);
    if (!targetTask) return;

    let updated = { ...targetTask, lastInteractedAt: Date.now() };
    const cat = isLinkAsset(asset) ? 'link' : asset.category || (asset.isAudio ? 'audio' : asset.type?.includes('image') ? 'image' : asset.type?.includes('video') ? 'video' : 'document');

    if (cat === 'link') {
      if ((targetTask.links || []).some(l => l.id === asset.id || l.url === asset.url)) {
        toast.info(`"${targetTask.title}" already has that link.`);
        setLinkingAsset(null);
        return;
      }
      updated.links = [...(targetTask.links || []), { id: asset.id || newId('link'), name: asset.name, url: asset.url, createdAt: Date.now() }];
    } else if (cat === 'audio' || asset.isAudio || asset.duration !== undefined) {
      const curAudios = (targetTask.audios && targetTask.audios.length > 0)
        ? targetTask.audios
        : (targetTask.audioUrl ? [{ id: 'audio-legacy-' + targetTask.id, name: 'Voice Memo', url: targetTask.audioUrl, duration: targetTask.audioDuration || 1, createdAt: Date.now() }] : []);
      const newAudios = [
        ...curAudios,
        {
          id: asset.id || newId('audio-vault'),
          name: asset.name || `Voice Memo`,
          url: asset.url,
          duration: asset.duration || 1,
          createdAt: Date.now()
        }
      ];
      updated.audios = newAudios;
      updated.audioUrl = newAudios[0]?.url || null;
      updated.audioDuration = newAudios[0]?.duration || 0;
    } else if (cat === 'image') {
      const curImages = targetTask.images || [];
      updated.images = [...curImages, { id: asset.id || newId('img'), name: asset.name, url: asset.url, size: asset.size }];
    } else if (cat === 'video') {
      if (!targetTask.videoLink) {
        updated.videoLink = asset.url;
      }
      const curVideos = targetTask.videos || [];
      updated.videos = [...curVideos, { id: asset.id || newId('vid'), name: asset.name, url: asset.url }];
    } else {
      // Document
      const curDocs = targetTask.documents || [];
      updated.documents = [...curDocs, { id: asset.id || newId('doc'), name: asset.name, url: asset.url, size: asset.size, type: asset.type }];
    }

    commitTask(targetTaskId, () => updated);
    setLinkingAsset(null);
  };

  // Jump from Vault item directly to Workstation with task selected
  const handleJumpToTask = (taskId) => {
    setSelectedTaskId(taskId);
    setActiveTab('workstation');
  };

  // Direct file upload to Vault
  const handleDirectVaultUpload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    const parsedFiles = await readFilesAsAssets(fileList);
    for (const file of parsedFiles) {
      await registerAssetToVault(file, 'Vault Direct');
    }
  };

  // Purge all unlinked assets from Vault
  const handlePurgeUnlinkedAssets = async () => {
    const unlinked = allVaultUnified.filter(i => i.isUnlinked);
    if (unlinked.length === 0) {
      return;
    }

    for (const item of unlinked) {
      if (item.id) {
        await deleteVaultAssetFromDB(item.id);
        syncSingleVaultDelete(item, userRef.current);
      }
    }
    const unlinkedIds = new Set(unlinked.map(u => u.id).filter(Boolean));
    const unlinkedUrls = new Set(unlinked.map(u => u.url).filter(Boolean));
    setVaultAssets(prev => prev.filter(v => !unlinkedIds.has(v.id) && !unlinkedUrls.has(v.url)));
  };

  // Permanent Delete asset from Vault & any task referencing it
  const handleDeleteVaultAsset = async (asset, category = 'any') => {
    const targetId = asset.id;
    const targetUrl = asset.url;
    if (targetId) {
      await deleteVaultAssetFromDB(targetId);
      setVaultAssets(prev => prev.filter(v => v.id !== targetId));
      syncSingleVaultDelete(asset, userRef.current);
    } else {
      setVaultAssets(prev => prev.filter(v => v.url !== targetUrl));
    }
    // Remove reference from all tasks
    commitTasks(t => {
      let changed = false;
      let updatedTask = { ...t };
      
      const filteredAudios = (t.audios || []).filter(a => (targetId ? a.id !== targetId : a.url !== targetUrl));
      if (filteredAudios.length !== (t.audios || []).length || t.audioUrl === targetUrl) {
        changed = true;
        updatedTask.audios = filteredAudios;
        updatedTask.audioUrl = filteredAudios[0]?.url || null;
        updatedTask.audioDuration = filteredAudios[0]?.duration || 0;
      }
      
      const filteredDocs = (t.documents || []).filter(d => (targetId ? d.id !== targetId : (d.url !== targetUrl && d.name !== asset.name)));
      if (filteredDocs.length !== (t.documents || []).length) {
        changed = true;
        updatedTask.documents = filteredDocs;
      }
      
      const filteredImgs = (t.images || []).filter(im => (targetId ? im.id !== targetId : im.url !== targetUrl));
      if (filteredImgs.length !== (t.images || []).length) {
        changed = true;
        updatedTask.images = filteredImgs;
      }

      // A saved link only removes itself from tasks' links (not a video with the same address)
      if (isLinkAsset(asset)) {
        const filteredLinks = (t.links || []).filter(l => (targetId ? l.id !== targetId : l.url !== targetUrl));
        return filteredLinks.length !== (t.links || []).length ? { ...t, links: filteredLinks } : t;
      }

      const filteredVideos = (t.videos || []).filter(v => (targetId ? v.id !== targetId : v.url !== targetUrl));
      if (filteredVideos.length !== (t.videos || []).length || t.videoLink === targetUrl) {
        changed = true;
        updatedTask.videos = filteredVideos;
        if (t.videoLink === targetUrl) updatedTask.videoLink = '';
      }

      return changed ? updatedTask : t;
    });
  };

  const handleSidebarResizeStart = (e) => startHorizontalResize(e, {
    startValue: workstationSidebarWidth, min: 200, max: 520, direction: 1, onChange: setWorkstationSidebarWidth,
  });

  // Directory panel sits on the right, so dragging left makes it wider
  const handleFeedDirectoryResizeStart = (e) => startHorizontalResize(e, {
    startValue: feedDirectoryWidth, min: 280, max: 650, direction: -1, onChange: setFeedDirectoryWidth,
  });

  // Close settings on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (settingsRef.current && !settingsRef.current.contains(event.target)) {
        setIsSettingsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Paste screenshots / copied files anywhere; they go to the same place as a drop
  useEffect(() => {
    const handlePaste = (e) => {
      if (e.defaultPrevented) return;
      const data = e.clipboardData;
      if (!data) return;
      const files = Array.from(data.items || [])
        .filter(item => item.kind === 'file')
        .map(item => item.getAsFile())
        .filter(Boolean);
      const el = e.target;
      const inField = el?.closest?.('input, textarea, [contenteditable="true"]');
      if (!files.length) {
        // A copied web address pasted outside a text field becomes a link
        const text = data.getData('text/plain');
        if (!inField && looksLikeLink(text)) {
          e.preventDefault();
          dropHandlersRef.current.handleLink?.(text.trim());
        }
        return;
      }
      // Pasting text into a field (e.g. from Word, which also puts an image on the clipboard) stays text
      if (inField && data.types?.includes('text/plain')) return;
      e.preventDefault();
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}.${pad(d.getSeconds())}`;
      const named = files.map((f, i) => {
        // Screenshots arrive as "image.png": give them a useful name
        if (!/^image\.\w+$/i.test(f.name || '') && f.name) return f;
        const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
        return new File([f], `Screenshot ${stamp}${files.length > 1 ? `-${i + 1}` : ''}.${ext}`, { type: f.type || 'image/png' });
      });
      dropHandlersRef.current.handle?.(named);
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  // Ctrl+K / Cmd+K: jump to the capture box from anywhere
  const captureInputRef = useRef(null);
  const focusCapture = () => {
    setActiveTab('feed');
    // Wait for the feed tab to render before focusing
    setTimeout(() => captureInputRef.current?.focus(), 0);
  };
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        focusCapture();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Home-screen shortcuts / links: /?action=new focuses capture, /?action=voice starts recording
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    if (!action) return;
    params.delete('action');
    const rest = params.toString();
    // Clean the URL so a reload doesn't repeat the action
    window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash);
    if (action === 'new') {
      focusCapture();
    } else if (action === 'voice') {
      setActiveTab('feed');
      // Only start straight away when the mic is already allowed: a pop-up the
      // app opens by itself at launch is easy to dismiss, and after a few
      // dismissals Chrome stops showing it. Otherwise wait for a tap.
      getMicPermissionState().then(state => {
        if (state === 'granted') startRecording();
        else toast.info('Ready to record a voice note.', {
          action: { label: 'Record', onClick: () => startRecording() },
          duration: 10000,
        });
      });
    }
  }, []);

  // Drag files anywhere: attaches to the capture draft (or uploads straight to the Vault on that tab)
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dropTargetRef = useRef({ activeTab });
  dropTargetRef.current.activeTab = activeTab;
  const dropHandlersRef = useRef({});
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    const onEnter = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setIsDraggingFiles(true);
    };
    const onOver = (e) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onLeave = (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setIsDraggingFiles(false);
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setIsDraggingFiles(false);
      const files = e.dataTransfer.files;
      if (files?.length) dropHandlersRef.current.handle?.(files);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  // Dropped / pasted files go where you're looking: the Vault on its tab, the
  // open task in the Workstation, otherwise the capture box on the feed.
  dropHandlersRef.current.handle = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const tab = dropTargetRef.current.activeTab;
    if (tab === 'vault') {
      await handleDirectVaultUpload(files);
      toast.success(files.length === 1 ? `Added "${files[0].name}" to the Vault` : `Added ${files.length} files to the Vault`);
      return;
    }
    const parsed = await readFilesAsAssets(files);
    const images = parsed.filter(f => f.type?.startsWith('image/'));
    const docs = parsed.filter(f => !f.type?.startsWith('image/'));
    const openTask = tab === 'workstation' && tasksRef.current.find(t => t.id === selectedTaskIdRef.current && !t.deletedAt);
    if (openTask) {
      commitTask(openTask.id, t => ({
        ...t,
        images: [...(t.images || []), ...images],
        documents: [...(t.documents || []), ...docs],
        lastInteractedAt: Date.now(),
      }));
      for (const asset of [...images, ...docs]) await registerAssetToVault(asset, openTask.title);
      toast.success(parsed.length === 1 ? `Attached "${parsed[0].name}" to "${openTask.title}"` : `Attached ${parsed.length} files to "${openTask.title}"`);
      return;
    }
    if (images.length) setImagesDraft(prev => [...prev, ...images]);
    if (docs.length) setDocsDraft(prev => [...prev, ...docs]);
    if (tab !== 'feed') toast.info(parsed.length === 1 ? 'Added to a new task in the capture box' : `Added ${parsed.length} files to a new task in the capture box`);
    focusCapture();
  };
  // A pasted web address: same destinations as files (open task / Vault / capture box)
  dropHandlersRef.current.handleLink = async (url) => {
    const tab = dropTargetRef.current.activeTab;
    if (tab === 'vault') {
      const link = await addLinkToVault({ url });
      if (link) toast.success(`Saved "${link.name}" in the Vault`);
      return;
    }
    const openTask = tab === 'workstation' && tasksRef.current.find(t => t.id === selectedTaskIdRef.current && !t.deletedAt);
    if (openTask) {
      const link = await addLinkToTask(openTask.id, { url });
      if (link) toast.success(`Added "${link.name}" to "${openTask.title}". Use the pencil to rename it.`);
      return;
    }
    if (addDraftLink({ url })) {
      if (tab !== 'feed') toast.info('Link added to a new task in the capture box');
      focusCapture();
    }
  };

  // Image Upload handler (supports Ctrl+LMB multiple files)
  const handleImageUpload = async (e) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      const parsed = await readFilesAsAssets(fileList);
      setImagesDraft(prev => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  // Document Upload handler (supports Ctrl+LMB multiple files)
  const handleDocUpload = async (e) => {
    const fileList = e.target.files;
    if (fileList && fileList.length > 0) {
      const parsed = await readFilesAsAssets(fileList);
      setDocsDraft(prev => [...prev, ...parsed]);
    }
    e.target.value = '';
  };

  // Add draft subtask
  const handleAddDraftSubtask = () => {
    if (!newSubtaskInput.trim()) return;
    setSubtasksDraft(prev => [...prev, {
      id: newId(),
      title: newSubtaskInput.trim(),
      done: false
    }]);
    setNewSubtaskInput('');
  };

  const hasDraft = Boolean(inputText.trim() || descriptionText.trim() || newSubtaskInput.trim() ||
    subtasksDraft.length || audioDraft || imagesDraft.length || docsDraft.length ||
    videoLinkDraft.trim() || linksDraft.length);

  // Keep the draft and the feed intact if IndexedDB rejects a capture.
  const saveCapture = async (task) => {
    await upsertTasks([task], { persistFirst: true });
    resetInputs();
    setMoreTools(false);
    setFeedQuery('');
    setSearching(false);
    toast.success(appendTaskId ? 'Added to task' : 'Task added', { duration: 2000 });
  };

  const handleCreateTask = async () => {
    if (!hasDraft || busyRef.current || isRecording) return;
    busyRef.current = true;
    dismissToast(captureError.current);
    setCaptureBusy(true);
    try {
      await submitCapture();
    } catch {
      captureError.current = toast.error('Couldn’t save locally. Your draft is still here. Check available space and try again.');
    } finally {
      setCaptureBusy(false);
      busyRef.current = false;
    }
  };

  const submitCapture = async () => {
    // Called after the task commits. A Vault failure should never
    // prompt a duplicate capture or claim that a cleared draft is recoverable.
    const registerCaptureAsset = async (asset, title) => {
      try {
        await registerAssetToVault(asset, title, true);
      } catch {
        toast.error('Task saved. An attachment could not be indexed in the Vault.');
      }
    };
    const steps = captureSteps(subtasksDraft, newSubtaskInput, newId);
    // Append to existing task mode
    if (appendTaskId) {
      await flushPendingSave(appendTaskId);
      const target = tasksRef.current.find(t => t.id === appendTaskId && !t.deletedAt);
      if (!target) {
        toast.error('This task is no longer available. Choose another task or remove the append target.');
        return;
      }
      const existingAudios = (target.audios && target.audios.length > 0)
        ? target.audios
        : (target.audioUrl ? [{ id: 'audio-legacy-' + target.id, name: 'Voice Memo', url: target.audioUrl, duration: target.audioDuration || 1, createdAt: target.createdAt || Date.now() }] : []);

      // One memo object for both the task and the Vault, so they share an id
      // (they used to get two different ids, which broke linking and backup).
      const newMemo = audioDraft ? {
        id: newId('audio'),
        name: `Voice Memo ${existingAudios.length + 1}`,
        url: audioDraft.url,
        duration: audioDraft.duration,
        createdAt: Date.now()
      } : null;
      const appendedAudios = newMemo ? [...existingAudios, newMemo] : existingAudios;

      let updated = {
        ...target,
        lastInteractedAt: Date.now(),
        description: appendNotes(target.description, inputText, descriptionText),
        images: [...(target.images || []), ...imagesDraft],
        documents: [...(target.documents || []), ...docsDraft],
        videoLink: videoLinkDraft.trim() || target.videoLink,
        links: [...(target.links || []), ...linksDraft.filter(l => !(target.links || []).some(x => x.url === l.url))],
        audios: appendedAudios,
        audioUrl: appendedAudios[0]?.url || null,
        audioDuration: appendedAudios[0]?.duration || 0
      };
      // New steps: into the last phase for phased tasks (flat list otherwise)
      if (steps.length) {
        const phases = getTaskPhases(target);
        updated = phases.length > 0 && target.phases?.length
          ? withPhases(updated, phases.map((p, i) => (i === phases.length - 1 ? { ...p, subtasks: [...(p.subtasks || []), ...steps] } : p)))
          : { ...updated, subtasks: [...(target.subtasks || []), ...steps] };
      }
      await saveCapture(updated);

      // Register to Vault
      for (const doc of docsDraft) await registerCaptureAsset(doc, target.title);
      for (const img of imagesDraft) await registerCaptureAsset(img, target.title);
      if (newMemo) await registerCaptureAsset(newMemo, target.title);
      for (const link of updated.links.filter(l => linksDraft.some(d => d.id === l.id))) {
        await registerCaptureAsset(linkToVaultAsset(link), target.title);
      }

      return;
    }

    // New task creation
    const newAudios = audioDraft ? [{
      id: newId('audio'),
      name: 'Voice Memo 1',
      url: audioDraft.url,
      duration: audioDraft.duration,
      createdAt: Date.now()
    }] : [];

    const newTask = {
      id: newId('task'),
      // "#tags" typed at the end become tags instead of staying in the title
      title: stripTrailingHashtags(inputText.trim()) || descriptionText.trim().split('\n')[0].slice(0, 80) || steps[0]?.title || 'Quick Capture',
      description: descriptionText.trim(),
      createdAt: Date.now(),
      lastInteractedAt: Date.now(),
      completed: false,
      completedAt: null,
      downvotes: 0,
      subtasks: steps,
      images: imagesDraft,
      documents: docsDraft,
      videoLink: videoLinkDraft.trim(),
      links: linksDraft,
      audioUrl: audioDraft ? audioDraft.url : null,
      audioDuration: audioDraft ? audioDraft.duration : 0,
      audios: newAudios,
      tags: extractHashtags(inputText + '\n' + descriptionText)
    };

    await saveCapture(newTask);

    // Register to Vault
    for (const doc of docsDraft) await registerCaptureAsset(doc, newTask.title);
    for (const img of imagesDraft) await registerCaptureAsset(img, newTask.title);
    for (const aud of newAudios) await registerCaptureAsset(aud, newTask.title);
    for (const link of linksDraft) await registerCaptureAsset(linkToVaultAsset(link), newTask.title);
  };

  const resetInputs = () => {
    setInputText('');
    setDescriptionText('');
    setSubtasksDraft([]);
    setNewSubtaskInput('');
    setImagesDraft([]);
    setDocsDraft([]);
    setVideoLinkDraft('');
    setLinksDraft([]);
    setShowLinkForm(false);
    setAudioDraft(null);
    setAppendTaskId('');
    setShowAppendPicker(false);
    setShowAdvancedInputs(false);
  };

  // Downvote / Demote Task (undoable)
  const handleDownvote = (taskId) => {
    const before = tasksRef.current.find(t => t.id === taskId);
    if (!before) return;
    commitTask(taskId, t => ({
      ...t,
      downvotes: (t.downvotes || 0) + 1,
      lastInteractedAt: Date.now()
    }));
    toast.info(`Demoted "${before.title}"`, {
      action: {
        label: 'Undo',
        onClick: () => commitTask(taskId, t => ({ ...t, downvotes: before.downvotes || 0, lastInteractedAt: before.lastInteractedAt })),
      },
    });
  };

  // Snooze: hide from the feed until a time, then it comes back as Active (undoable)
  const [snoozeMenu, setSnoozeMenu] = useState(null); // { taskId, anchorEl }
  const handleSnooze = (taskId, until) => {
    const before = tasksRef.current.find(t => t.id === taskId);
    if (!before) return;
    setSnoozeMenu(null);
    commitTask(taskId, t => snoozeTask(t, until));
    toast.info(`Snoozed "${before.title}" until ${formatSnoozeUntil(until)}`, {
      action: {
        label: 'Undo',
        onClick: () => commitTask(taskId, t => ({
          ...t,
          state: before.state,
          resumeAt: before.resumeAt || null,
          snoozed: before.snoozed || false,
        })),
      },
    });
  };

  // Pin keeps a task at the top of the feed regardless of score (no score change)
  const handleTogglePin = (taskId) => {
    commitTask(taskId, t => ({ ...t, pinnedAt: t.pinnedAt ? null : Date.now() }));
  };

  // Active / Waiting / Milestone (+ optional "waiting on" note and resume date)
  const handleSetTaskState = (taskId, patch, opts) => {
    commitTask(taskId, t => ({ ...t, ...patch, lastInteractedAt: Date.now() }), opts);
  };

  // ── Completion: animation → commit → Undo toast → optional media clean-up ──
  const [completingIds, setCompletingIds] = useState(() => new Set());
  const mediaToastRef = useRef(new Map()); // taskId → toast id of the "remove media" offer

  const formatBytes = (bytes) => (bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  // Removes a completed task's local media; Vault copies still used by other tasks are kept.
  const purgeTaskMedia = async (taskId) => {
    const task = tasksRef.current.find(t => t.id === taskId);
    if (!task) return;
    const media = getTaskMedia(task);
    const urls = new Set(media.map(m => m.url));
    const ids = new Set(media.map(m => m.id).filter(Boolean));
    const usedElsewhere = (asset) => tasksRef.current.some(t => t.id !== taskId &&
      getTaskMedia(t).some(m => (asset.id && m.id === asset.id) || m.url === asset.url));

    commitTask(taskId, t => stripTaskMedia(t));

    const removable = vaultAssets.filter(v => (ids.has(v.id) || urls.has(v.url)) && !usedElsewhere(v));
    for (const asset of removable) {
      await deleteVaultAssetFromDB(asset.id);
      syncSingleVaultDelete(asset, userRef.current);
    }
    const removedIds = new Set(removable.map(a => a.id));
    setVaultAssets(prev => prev.filter(v => !removedIds.has(v.id)));
    toast.success(`Removed media from "${task.title}". Notes and steps were kept.`);
  };

  const offerMediaCleanup = async (task) => {
    const media = getTaskMedia(task);
    if (media.length === 0) return;
    const sizes = await Promise.all(media.map(async m => (await getBlobForUrl(m.url))?.size || 0));
    const total = sizes.reduce((a, b) => a + b, 0);
    if (total < MEDIA_CLEANUP_MIN_BYTES) return;
    // Still completed? (the user may have pressed Undo meanwhile)
    if (!tasksRef.current.find(t => t.id === task.id)?.completed) return;
    const id = toast.info(`Keep notes, remove ${formatBytes(total)} of media from "${task.title}"?`, {
      duration: 12000,
      action: { label: 'Remove media', onClick: () => purgeTaskMedia(task.id) },
    });
    mediaToastRef.current.set(task.id, id);
  };

  const setTaskCompleted = (taskId, done) => {
    const now = Date.now();
    commitTask(taskId, t => ({
      ...t,
      completed: done,
      completedAt: done ? now : null,
      pinnedAt: done ? null : t.pinnedAt, // finishing a task releases its pin
      nextDueAt: done && t.repeat ? nextDueFrom(now, t.repeat) : null,
      lastInteractedAt: now
    }));
  };


  const handleToggleComplete = (taskId, { animate = false } = {}) => {
    const before = tasksRef.current.find(t => t.id === taskId);
    if (!before) return;

    if (before.completed) {
      setTaskCompleted(taskId, false);
      return;
    }

    const finish = () => {
      setCompletingIds(prev => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      setTaskCompleted(taskId, true);
      const comesBack = before.repeat
        ? ` · back ${new Date(nextDueFrom(Date.now(), before.repeat)).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`
        : '';
      toast.success(`Completed "${before.title}"${comesBack}`, {
        duration: 6000,
        action: {
          label: 'Undo',
          onClick: () => {
            dismissToast(mediaToastRef.current.get(taskId));
            commitTask(taskId, t => ({ ...t, completed: false, completedAt: null, nextDueAt: null, pinnedAt: before.pinnedAt || null }));
          },
        },
      });
      // Repeating tasks keep their attachments for the next round
      if (!before.repeat) offerMediaCleanup(before);
    };

    if (animate) {
      setCompletingIds(prev => new Set(prev).add(taskId));
      setTimeout(finish, 300);
    } else {
      finish();
    }
  };

  // Toggle a step from the feed: updates the step inside its phase when the task has phases
  const handleToggleSubtask = (taskId, subtaskId) => {
    commitTask(taskId, t => ({ ...toggleStep(t, subtaskId), lastInteractedAt: Date.now() }));
  };

  // ── Merge: fold the open task into another one (undoable) ──
  const [mergeSourceId, setMergeSourceId] = useState(null);
  const [mergeSearch, setMergeSearch] = useState('');

  const handleMergeInto = async (sourceId, targetId) => {
    const source = tasksRef.current.find(t => t.id === sourceId);
    const target = tasksRef.current.find(t => t.id === targetId);
    if (!source || !target || sourceId === targetId) return;

    commitTask(targetId, () => mergeTasks(target, source));
    await removeTask(sourceId, { silent: true, permanent: true });
    setMergeSourceId(null);
    setMergeSearch('');
    setSelectedTaskId(targetId);
    toast.success(`Merged "${source.title}" into "${target.title}"`, {
      duration: 8000,
      action: {
        label: 'Undo',
        onClick: async () => {
          commitTask(targetId, () => target);
          await restoreTask(source);
        },
      },
    });
  };

  // Helper for YouTube embed
  const getYouTubeId = (url) => {
    if (!url) return null;
    const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    return match ? match[1] : null;
  };

  // ══════════════ FORMULA CALCULATIONS & DISPLAY SLICE ══════════════
  const activeTasks = useMemo(() => {
    return tasks.filter(t => !t.completed);
  }, [tasks]);

  // Time decay depends on "now", so re-score periodically and whenever the tab
  // becomes visible again — otherwise the feed order freezes while the app stays open.
  const [scoringNow, setScoringNow] = useState(() => Date.now());
  useEffect(() => {
    const refresh = () => setScoringNow(Date.now());
    const interval = setInterval(refresh, 5 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Repeating tasks come back once their next round is due (checked on load,
  // every 5 minutes and whenever the tab becomes visible, via scoringNow)
  useEffect(() => {
    if (!isMainTab) return; // other copies get the result via cross-tab updates
    const now = Date.now();
    if (tasks.some(t => isRepeatDue(t, now))) {
      const reopened = commitTasks(t => (isRepeatDue(t, now) ? reopenRepeatingTask(t, now) : t));
      if (reopened.length === 1) toast.info(`"${reopened[0].title}" is back for its next round`);
      else if (reopened.length > 1) toast.info(`${reopened.length} repeating tasks are back in your feed`);
    }
    // Waiting / snoozed tasks whose date has passed become Active again
    if (tasks.some(t => resumeIfDue(t, now) !== t)) {
      commitTasks(t => resumeIfDue(t, now));
    }
  }, [tasks, scoringNow, isMainTab]);

  // "Recently deleted" keeps tasks for 30 days, then removes them for good
  useEffect(() => {
    if (!isMainTab) return;
    const cutoff = Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    deletedTasks.filter(t => t.deletedAt < cutoff).forEach(t => deleteTaskForever(t.id));
  }, [deletedTasks, scoringNow, isMainTab]); // eslint-disable-line react-hooks/exhaustive-deps

  // Repair attachments whose id doesn't match their Vault entry (older
  // appended voice memos), so they show as linked and load on other devices.
  useEffect(() => {
    if (!isMainTab || !tasks.length || !vaultAssets.length) return;
    const fixes = relinkAttachmentIds(tasks, vaultAssets);
    if (fixes.size) commitTasks(t => fixes.get(t.id) || t);
  }, [tasks, vaultAssets, isMainTab]);

  // Pinned tasks are always shown first (oldest pin on top) and don't use up
  // ranked slots; waiting tasks stay out of the feed until their resume date.
  const pinnedTasks = useMemo(() => {
    return activeTasks.filter(isPinned).sort((a, b) => a.pinnedAt - b.pinnedAt);
  }, [activeTasks]);

  const waitingTasks = useMemo(() => {
    return activeTasks.filter(t => !isPinned(t) && isTaskWaiting(t, scoringNow));
  }, [activeTasks, scoringNow]);

  const scoredActiveTasks = useMemo(() => {
    return activeTasks
      .filter(t => !isPinned(t) && !isTaskWaiting(t, scoringNow))
      .map(t => ({
        ...t,
        _score: calculateRelevanceScore(t, scoringNow)
      }))
      .sort((a, b) => b._score - a._score);
  }, [activeTasks, scoringNow]);

  // Feed count: Minimum 3 (if available) and Maximum 5 ranked tasks displayed
  const displayLimit = useMemo(() => {
    return calculateTopFocusCount(scoredActiveTasks.length);
  }, [scoredActiveTasks.length]);

  const [feedQuery, setFeedQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [showAllOpen, setShowAllOpen] = useState(false);
  const feedTasks = useMemo(() => {
    const query = feedQuery.trim();
    if (!query && !showAllOpen) return [...pinnedTasks, ...scoredActiveTasks.slice(0, displayLimit)];
    const open = [...pinnedTasks, ...scoredActiveTasks, ...waitingTasks];
    return query ? open.filter(task => matchesTask(task, query)) : open;
  }, [pinnedTasks, scoredActiveTasks, waitingTasks, displayLimit, feedQuery, showAllOpen]);

  // Soonest date a waiting task comes back (for the "waiting" line under the feed)
  const nextResumeAt = useMemo(() => {
    const dates = waitingTasks.map(t => t.resumeAt).filter(Boolean);
    return dates.length ? Math.min(...dates) : null;
  }, [waitingTasks]);

  // Directory Filtered Tasks
  const directoryTasks = useMemo(() => {
    return (directoryFilter === 'deleted' ? deletedTasks : tasks)
      .filter(t => {
        if (directoryFilter === 'active') return !t.completed;
        if (directoryFilter === 'completed') return t.completed;
        return true;
      })
      .filter(t => {
        if (!directorySearch.trim()) return true;
        const q = directorySearch.toLowerCase();
        return t.title.toLowerCase().includes(q) || 
               (t.description && t.description.toLowerCase().includes(q)) ||
               (t.tags && t.tags.some(tag => tag.toLowerCase().includes(q)));
      })
      .sort((a, b) => (directoryFilter === 'deleted'
        ? b.deletedAt - a.deletedAt
        : (b.lastInteractedAt || 0) - (a.lastInteractedAt || 0)));
  }, [tasks, deletedTasks, directoryFilter, directorySearch]);

  // Leave the "Deleted" view once it's empty (and outside the feed's directory,
  // e.g. the Workstation list, which can't open deleted tasks)
  useEffect(() => {
    if (directoryFilter === 'deleted' && (deletedTasks.length === 0 || activeTab !== 'feed')) setDirectoryFilter('active');
  }, [directoryFilter, deletedTasks.length, activeTab]);

  // ── Keyboard: Escape closes the topmost popup; feed shortcuts on desktop ──
  const vaultPickerRef = useRef(null);
  const linkDialogRef = useRef(null);
  const configDialogRef = useRef(null);
  const mergeDialogRef = useRef(null);
  const deleteDialogRef = useRef(null);
  const shortcutsRef = useRef(null);
  useFocusTrap(vaultPickerRef, isVaultPickerOpen);
  useFocusTrap(linkDialogRef, !!linkingAsset);
  useFocusTrap(configDialogRef, isConfigModalOpen);
  useFocusTrap(mergeDialogRef, !!mergeSourceId);
  useFocusTrap(deleteDialogRef, isDeleteEverythingOpen);

  const [feedFocus, setFeedFocus] = useState(-1);
  const [showShortcuts, setShowShortcuts] = useState(false);
  useFocusTrap(shortcutsRef, showShortcuts);
  useEffect(() => {
    if (feedFocus >= feedTasks.length) setFeedFocus(feedTasks.length - 1);
  }, [feedTasks.length, feedFocus]);

  const keyHandlerRef = useRef(null);
  keyHandlerRef.current = (e) => {
    if (e.key === 'Escape') {
      // Close the topmost thing that's open (the snooze menu handles itself)
      if (snoozeMenu) return;
      if (showShortcuts) return setShowShortcuts(false);
      if (isDeleteEverythingOpen) return !isDeletingEverything && setIsDeleteEverythingOpen(false);
      if (mergeSourceId) return setMergeSourceId(null);
      if (linkingAsset) return setLinkingAsset(null);
      if (isVaultPickerOpen) return setIsVaultPickerOpen(false);
      if (isConfigModalOpen) return setIsConfigModalOpen(false);
      if (lightboxImageUrl) return setLightboxImageUrl(null);
      if (studioItem || viewerDoc) {
        setStudioItem(null);
        setViewerDoc(null);
        return;
      }
      if (isSettingsOpen) return setIsSettingsOpen(false);
      if (isAuthMenuOpen) return setIsAuthMenuOpen(false);
      if (showAppendPicker) return setShowAppendPicker(false);
      if (feedFocus !== -1) setFeedFocus(-1);
      return;
    }

    // Feed shortcuts: not while typing, with modifiers, or with a popup open
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const el = e.target;
    const typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const popupOpen = snoozeMenu || mergeSourceId || linkingAsset || isVaultPickerOpen || isConfigModalOpen ||
      lightboxImageUrl || studioItem || viewerDoc || isDeleteEverythingOpen;
    if (typing || popupOpen || activeTab !== 'feed') return;

    if (e.key === '?') {
      e.preventDefault();
      setShowShortcuts(s => !s);
      return;
    }
    if (e.key === 'n') {
      e.preventDefault();
      focusCapture();
      return;
    }
    const count = feedTasks.length;
    if (!count) return;
    const move = (delta) => {
      e.preventDefault();
      const next = feedFocus === -1 ? (delta > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, feedFocus + delta));
      setFeedFocus(next);
      document.querySelector(`[data-feed-id="${CSS.escape(feedTasks[next].id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    if (e.key === 'j') return move(1);
    if (e.key === 'k') return move(-1);

    const task = feedTasks[feedFocus];
    if (!task) return;
    const actions = {
      x: () => handleToggleComplete(task.id, { animate: true }),
      p: () => handleTogglePin(task.id),
      d: () => handleDownvote(task.id),
      e: () => { setSelectedTaskId(task.id); setActiveTab('workstation'); },
      Enter: () => { setSelectedTaskId(task.id); setActiveTab('workstation'); },
      s: () => {
        const anchorEl = document.querySelector(`[data-feed-id="${CSS.escape(task.id)}"] button[aria-label="Snooze"]`);
        if (anchorEl) setSnoozeMenu({ taskId: task.id, anchorEl });
      },
    };
    if (actions[e.key]) {
      e.preventDefault();
      actions[e.key]();
    }
  };
  useEffect(() => {
    const onKey = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-white selection:text-black">
      
      {/* ────────────────── BALANCED CLEAN HEADER ────────────────── */}
      <header className="border-b border-neutral-800 bg-black/90 backdrop-blur sticky top-0 z-50 px-4 sm:px-6 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="relative max-w-[1440px] mx-auto flex items-center justify-between min-h-[44px]">
          
          {/* Left Brand container & Sync Status Indicator */}
          <div className="flex items-center gap-3 z-10 min-w-0">
            <button
              onClick={() => setActiveTab('feed')}
              className="flex items-center gap-2 shrink-0 rounded-lg"
              aria-label="Manager: go to the feed"
            >
              <img src="/icons/favicon.svg" alt="" className="h-7 w-7 rounded-lg" />
              <span className="hidden sm:inline text-[15px] font-bold tracking-tight text-white">Manager</span>
            </button>
            {user ? (
              <div className="flex items-center gap-1.5">
                {!isOnline ? (
                  <div
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-700 text-neutral-300 text-[11px] font-medium"
                    title="You're offline. Changes are saved on this device and will sync when you reconnect."
                  >
                    <CloudOff size={11} />
                    <span>Offline{pendingCount > 0 ? ` · ${pendingCount} waiting` : ''}</span>
                  </div>
                ) : syncStatus === 'error' ? (
                  <button
                    onClick={() => runFullSync(userRef.current)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 hover:text-red-300 text-[11px] font-medium transition"
                    title="Some changes failed to sync (see console). Click to retry."
                  >
                    <CloudOff size={11} />
                    <span>Sync error{pendingCount > 0 ? ` · ${pendingCount} waiting` : ''} · Retry</span>
                  </button>
                ) : (
                  <div
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-medium"
                    title={lastSyncedAt ? `Last synced ${formatTimeAgo(lastSyncedAt).toLowerCase()}` : 'Synced'}
                  >
                    {syncStatus === 'syncing' ? (
                      <RefreshCw size={11} className="animate-spin text-emerald-400" />
                    ) : (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                    )}
                    <span>{syncStatus === 'syncing' ? 'Syncing...' : 'Synced'}</span>
                  </div>
                )}
                {driveNeedsReconnect && (
                  <button
                    onClick={reconnectGoogleDrive}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 hover:text-amber-300 text-[11px] font-medium transition"
                    title="Google Drive access expired. New media won't back up until you reconnect."
                  >
                    <GoogleIcon size={11} />
                    <span>Reconnect Drive</span>
                  </button>
                )}
              </div>
            ) : (
              <div 
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-400 text-[11px] font-medium"
                title="Local Offline Mode (IndexedDB persistent)"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-neutral-500"></span>
                <span>Local</span>
              </div>
            )}
          </div>

          {/* Centered Segmented Navigation (desktop). Phones use the bottom tab bar. */}
          <nav className="absolute left-1/2 -translate-x-1/2 hidden lg:flex items-center gap-1 bg-neutral-950 p-1.5 rounded-xl border border-neutral-800 shadow-sm z-20">
            <button 
              onClick={() => setActiveTab('feed')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'feed' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Task Feed
            </button>

            <button 
              onClick={() => setActiveTab('workstation')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'workstation' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Workstation
            </button>

            <button
              onClick={() => setActiveTab('projects')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'projects'
                  ? 'bg-white text-black shadow'
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Projects
            </button>

            <button
              onClick={() => setActiveTab('vault')}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                activeTab === 'vault' 
                  ? 'bg-white text-black shadow' 
                  : 'text-neutral-400 hover:text-white'
              }`}
            >
              Vault
            </button>
          </nav>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 z-10">
            {/* Toggle Directory Button */}
            {activeTab === 'feed' && (
              <button 
                onClick={() => setIsDirectoryOpen(!isDirectoryOpen)}
                title={isDirectoryOpen ? "Hide Directory" : "Show Directory"}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  isDirectoryOpen 
                    ? 'bg-neutral-800 text-white border-neutral-700' 
                    : 'bg-neutral-950 hover:bg-neutral-900 text-neutral-400 hover:text-white border-neutral-800'
                }`}
              >
                {isDirectoryOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
                <span className="hidden sm:inline">Directory ({tasks.length})</span>
              </button>
            )}

            {/* Cloud Sync & Google Auth Profile */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setIsAuthMenuOpen(!isAuthMenuOpen)}
                  className="flex items-center gap-2 p-1 pl-2.5 pr-1.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 transition text-xs"
                  title={`Signed in as ${user.email}`}
                >
                  <span className="text-neutral-300 font-medium max-w-[100px] truncate hidden md:inline">
                    {user.user_metadata?.full_name || user.email?.split('@')[0]}
                  </span>
                  {user.user_metadata?.avatar_url || user.user_metadata?.picture ? (
                    <img 
                      src={user.user_metadata.avatar_url || user.user_metadata.picture} 
                      alt="Avatar" 
                      className="w-6 h-6 rounded-lg object-cover border border-neutral-700" 
                    />
                  ) : (
                    <div className="w-6 h-6 rounded-lg bg-neutral-800 flex items-center justify-center text-[11px] font-bold text-white">
                      {(user.email?.[0] || 'U').toUpperCase()}
                    </div>
                  )}
                </button>

                {isAuthMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-xs">
                    <div className="px-3 py-2 border-b border-neutral-800/80 mb-1">
                      <div className="font-semibold text-white truncate">{user.user_metadata?.full_name || 'User'}</div>
                      <div className="text-neutral-400 text-[11px] truncate">{user.email}</div>
                      <div className="text-[10px] text-neutral-500 mt-1.5">
                        {!isOnline
                          ? `Offline${pendingCount > 0 ? ` · ${pendingCount} change${pendingCount === 1 ? '' : 's'} waiting` : ''}`
                          : lastSyncedAt ? `Last synced ${formatTimeAgo(lastSyncedAt).toLowerCase()}` : 'Not synced yet this session'}
                      </div>
                      {driveNeedsReconnect ? (
                        <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-amber-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                          <span>Supabase active · Drive needs reconnect</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 mt-1.5 text-[10px] text-emerald-400">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          <span>Supabase + Drive Active</span>
                        </div>
                      )}
                    </div>

                    {driveNeedsReconnect && (
                      <button
                        onClick={() => {
                          setIsAuthMenuOpen(false);
                          reconnectGoogleDrive();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-neutral-900 text-left text-amber-300 hover:text-amber-200 transition"
                      >
                        <GoogleIcon size={14} />
                        <span>Reconnect Google Drive</span>
                      </button>
                    )}

                    <button
                      onClick={async () => {
                        setIsAuthMenuOpen(false);
                        await runFullSync(user);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                    >
                      <RefreshCw size={14} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                      <span>Sync Now</span>
                    </button>

                    <button
                      onClick={async () => {
                        await signOut();
                        setIsAuthMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={async () => {
                  if (isSupabaseConfigured) {
                    try {
                      await signInWithGoogle();
                    } catch (err) {
                      console.error('Sign in error:', err);
                      toast.error(err.message);
                    }
                  } else {
                    setIsConfigModalOpen(true);
                  }
                }}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-xs font-semibold text-white transition shadow-sm"
                title="Sign in with Google to sync across devices"
              >
                <GoogleIcon size={14} />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            {/* Settings Cog Menu */}
            <div className="relative" ref={settingsRef}>
              <button 
                onClick={() => {
                  if (!isSettingsOpen) refreshStorageStatus();
                  setIsSettingsOpen(!isSettingsOpen);
                }}
                title="Settings"
                className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white transition"
              >
                <Settings size={18} />
              </button>

              {isSettingsOpen && (
                <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-6rem)] overflow-y-auto bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-sm">
                  <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-800/80 mb-1">
                    Options & Data
                  </div>

                  {/* Storage on this device */}
                  {storageStatus?.supported && (
                    <div className="px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-neutral-200">
                      <HardDrive size={16} className="mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium">Storage on this device</div>
                        <div className="text-xs text-neutral-400">
                          {formatStorage(storageStatus.usage)} used
                          {storageStatus.persisted
                            ? <span className="text-emerald-400"> · Protected</span>
                            : <span className="text-amber-300"> · Not protected</span>}
                        </div>
                        {!storageStatus.persisted && (
                          <p className="text-[11px] text-neutral-500 mt-1 leading-snug">
                            The browser may clear unsynced data when space is low or after a long break.
                            Installing the app to your home screen also protects it.
                          </p>
                        )}
                      </div>
                      {!storageStatus.persisted && (
                        <button
                          onClick={async () => {
                            const granted = await requestPersistentStorage();
                            await refreshStorageStatus();
                            if (granted) toast.success('Storage protected: the browser will keep your data.');
                            else toast.info("The browser didn't allow it right now. Installing the app or using it more often usually changes that.");
                          }}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition"
                        >
                          Protect
                        </button>
                      )}
                    </div>
                  )}

                  {user && (
                    <button
                      role="switch"
                      aria-checked={keepFilesOffline}
                      onClick={() => {
                        const next = !keepFilesOffline;
                        setKeepFilesOffline(next);
                        setKeepFilesOfflineState(next);
                        if (next) {
                          toast.info('Downloading your Vault files to this device…');
                          runFullSync(userRef.current);
                        }
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                    >
                      <HardDrive size={16} />
                      <div className="flex-1">
                        <div className="font-medium">Keep all files offline</div>
                        <div className="text-xs text-neutral-400">
                          {keepFilesOffline ? 'Every Vault file is stored on this device' : 'Off: files download when you open them'}
                        </div>
                      </div>
                      <span className={`w-8 h-5 rounded-full p-0.5 transition shrink-0 ${keepFilesOffline ? 'bg-white' : 'bg-neutral-700'}`}>
                        <span className={`block w-4 h-4 rounded-full transition ${keepFilesOffline ? 'translate-x-3 bg-black' : 'bg-neutral-300'}`} />
                      </span>
                    </button>
                  )}

                  {deletedTasks.length > 0 && (
                    <button
                      onClick={() => {
                        setActiveTab('feed');
                        setIsDirectoryOpen(true);
                        setDirectoryFilter('deleted');
                        setIsSettingsOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                    >
                      <RotateCcw size={16} />
                      <div>
                        <div className="font-medium">Recently deleted <span className="text-neutral-500 tabular-nums">{deletedTasks.length}</span></div>
                        <div className="text-xs text-neutral-400">Restore tasks deleted in the last {TRASH_RETENTION_DAYS} days</div>
                      </div>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      handleExportBackup();
                      setIsSettingsOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                  >
                    <Download size={16} />
                    <div>
                      <div className="font-medium">Export Local Backup</div>
                      <div className="text-xs text-neutral-400">Save tasks + vault as JSON</div>
                    </div>
                  </button>

                  <label className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white cursor-pointer transition">
                    <Upload size={16} />
                    <div>
                      <div className="font-medium">Import Backup</div>
                      <div className="text-xs text-neutral-400">Restore from JSON</div>
                    </div>
                    <input 
                      type="file" 
                      accept=".json"
                      className="hidden" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        // Reset so picking the same file again still fires onChange
                        e.target.value = '';
                        if (file) handleImportBackup(file);
                        setIsSettingsOpen(false);
                      }}
                    />
                  </label>

                  {/* Photos */}
                  <button
                    role="switch"
                    aria-checked={shrinkPhotos}
                    onClick={() => {
                      setShrinkPhotos(!shrinkPhotos);
                      setShrinkPhotosState(!shrinkPhotos);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                  >
                    <ImageIcon size={16} />
                    <div className="flex-1">
                      <div className="font-medium">Shrink photos when attaching</div>
                      <div className="text-xs text-neutral-400">
                        {shrinkPhotos ? 'Camera photos resized to 2560 px (~10× smaller)' : 'Off: photos are kept at full size'}
                      </div>
                    </div>
                    <span className={`w-8 h-5 rounded-full p-0.5 transition shrink-0 ${shrinkPhotos ? 'bg-white' : 'bg-neutral-700'}`}>
                      <span className={`block w-4 h-4 rounded-full transition ${shrinkPhotos ? 'translate-x-3 bg-black' : 'bg-neutral-300'}`} />
                    </span>
                  </button>

                  {/* Google Drive usage + clean-up */}
                  {user && (
                    <div className="px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-neutral-200">
                      <GoogleIcon size={16} className="mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium">Google Drive</div>
                        {driveUsage === 'loading' ? (
                          <div className="text-xs text-neutral-400">Checking…</div>
                        ) : driveUsage ? (
                          <>
                            <div className="text-xs text-neutral-400">
                              {formatStorage(driveUsage.totalBytes)} in {driveUsage.fileCount} file{driveUsage.fileCount === 1 ? '' : 's'}
                            </div>
                            {driveUsage.orphans.length > 0 ? (
                              <button
                                onClick={handleCleanDriveOrphans}
                                className="mt-1.5 px-2.5 py-1 rounded-lg border border-neutral-700 hover:border-neutral-500 text-xs text-neutral-200 hover:text-white transition"
                              >
                                Remove {driveUsage.orphans.length} unused file{driveUsage.orphans.length === 1 ? '' : 's'} ({formatStorage(driveUsage.orphanBytes)})
                              </button>
                            ) : (
                              <div className="text-[11px] text-emerald-400 mt-0.5">No unused files</div>
                            )}
                          </>
                        ) : (
                          <button onClick={handleCheckDriveUsage} className="text-xs text-neutral-400 hover:text-white underline underline-offset-2">
                            Check space used
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="border-t border-neutral-800/80 my-1" />

                  {/* Clear this device only */}
                  <ConfirmDeleteButton
                    onConfirm={handleClearThisDevice}
                    title="Clear this device"
                    confirmTitle="Click tick to confirm"
                    confirmText="Clear this device?"
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                    confirmClassName="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-red-600 text-left text-white transition animate-pulse shadow-md shadow-red-950"
                    iconSize={16}
                  >
                    <div className="flex items-center gap-2.5">
                      <Trash2 size={16} />
                      <div>
                        <div className="font-medium">Clear this device</div>
                        <div className="text-xs text-neutral-500">
                          {user ? 'Removes local copies; they download again from your account' : 'Deletes all tasks and files stored here'}
                        </div>
                      </div>
                    </div>
                  </ConfirmDeleteButton>

                  {/* Delete everywhere (signed in) */}
                  {user && (
                    <button
                      onClick={() => {
                        setIsSettingsOpen(false);
                        setDeleteEverythingText('');
                        setIsDeleteEverythingOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                    >
                      <Trash2 size={16} />
                      <div>
                        <div className="font-medium">Delete everything everywhere</div>
                        <div className="text-xs text-neutral-500">Account data, Drive files and every device</div>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>
      </header>

      {/* ────────────────── MAIN SCREEN ────────────────── */}
      <main className={`flex-1 w-full mx-auto px-3 py-4 sm:p-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8 ${activeTab === 'workstation' ? 'max-w-[1440px]' : 'max-w-6xl'}`}>

        {/* ═══════════ TAB 1: TASK FEED ═══════════ */}
        {activeTab === 'feed' && (
          <div className={isDirectoryOpen ? "flex flex-col lg:flex-row gap-6 items-start w-full" : "max-w-2xl mx-auto flex flex-col gap-6 w-full"}>
            
            {/* Primary Column: Input Box & Feed Cards */}
            <div className="daily-feed flex-1 min-w-0 flex flex-col w-full">

              <div className="feed-heading">
                <div>
                  <h1>{feedQuery.trim() ? 'Search results' : showAllOpen ? 'All open tasks' : 'Focus'}</h1>
                  <p role="status">{feedQuery.trim()
                    ? `${feedTasks.length} ${feedTasks.length === 1 ? 'match' : 'matches'}`
                    : feedTasks.length === activeTasks.length
                    ? `${activeTasks.length} open ${activeTasks.length === 1 ? 'task' : 'tasks'}`
                    : `${feedTasks.length} of ${activeTasks.length} open`}</p>
                </div>
                <div className="flex gap-2">
                  {!searching && (showAllOpen || feedTasks.length < activeTasks.length) && <button type="button" onClick={() => { setFeedFocus(-1); setShowAllOpen(!showAllOpen); }}>
                    {showAllOpen ? 'Back to focus' : 'All open'}
                  </button>}
                  <button type="button" aria-label={searching ? 'Close search' : 'Search open tasks'} aria-expanded={searching}
                    onClick={() => { setSearching(!searching); setFeedQuery(''); setFeedFocus(-1); }}>
                    {searching ? <X size={18} /> : <Search size={18} />}
                  </button>
                </div>
              </div>
              {searching && <input autoFocus type="search" className="feed-search" aria-label="Search open tasks"
                placeholder="Search titles, notes, steps or #tags" value={feedQuery}
                onChange={e => { setFeedQuery(e.target.value); setFeedFocus(-1); }}
                onKeyDown={e => {
                  if (e.key === 'Escape') { e.preventDefault(); setSearching(false); setFeedQuery(''); }
                }} />}
              <fieldset disabled={captureBusy} className="capture-box min-w-0 flex flex-col gap-3">
                
                {/* Append Banner if active */}
                {appendTaskId && (
                  <div className="flex items-center justify-between gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-neutral-300 break-words">
                    <span>
                      Appending to: <strong className="text-white">{tasks.find(t => t.id === appendTaskId)?.title}</strong>
                    </span>
                    <button aria-label="Cancel append" onClick={() => setAppendTaskId('')} className="grid h-10 w-10 shrink-0 place-items-center text-neutral-400 hover:text-white">
                      <X size={14} />
                    </button>
                  </div>
                )}

                <div className="capture-line">
                  <button type="button" aria-expanded={moreTools} aria-label="Capture options"
                    title="Voice, attachments, details and append"
                    className="capture-options" onClick={() => {
                      setMoreTools(!moreTools);
                      setShowAppendPicker(false);
                    }}>
                    <ListPlus size={20}/><span className="hidden min-[375px]:inline">More</span>
                  </button>
                  <div className="relative flex-1 min-w-0">
                    <input
                      ref={captureInputRef}
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat && !showAdvancedInputs) {
                          handleCreateTask();
                        }
                        if (e.key === 'Escape') e.currentTarget.blur();
                      }}
                      aria-label="Task or thought"
                      placeholder={appendTaskId ? "Add a note…" : "Add a task…"}
                      className="w-full bg-black text-white placeholder-neutral-500 text-base px-4 py-3 sm:pr-16 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition peer"
                    />
                    {/* Shortcut hint (desktop only, hidden while typing) */}
                    {!inputText && (
                      <kbd className="hidden sm:block absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono text-neutral-500 border border-neutral-800 rounded-md px-1.5 py-0.5 pointer-events-none peer-focus:opacity-0 transition">
                        Ctrl K
                      </kbd>
                    )}
                  </div>

                  <button type="button" className="capture-submit" onClick={handleCreateTask}
                    disabled={!hasDraft || captureBusy || isRecording}>
                    {captureBusy ? 'Saving…' : appendTaskId ? 'Append' : 'Add'}
                  </button>
                </div>
                {/* Optional Extended Details Drawer */}
                {showAdvancedInputs && (
                  <div className="flex flex-col gap-3 pt-2 border-t border-neutral-900">
                    <textarea 
                      value={descriptionText}
                      onChange={(e) => setDescriptionText(e.target.value)}
                      placeholder="Add extended notes (optional)..."
                      rows={2}
                      className="w-full bg-black text-white placeholder-neutral-600 text-sm px-3.5 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white resize-none"
                    />

                    {/* Subtask Input */}
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input 
                          type="text"
                          value={newSubtaskInput}
                          onChange={(e) => setNewSubtaskInput(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleAddDraftSubtask()}
                          placeholder="Add checklist step..."
                          className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                        />
                        <button 
                          onClick={handleAddDraftSubtask}
                          className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold"
                        >
                          Add Step
                        </button>
                      </div>

                      {subtasksDraft.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {subtasksDraft.map((st, i) => (
                            <div key={st.id} className="flex items-center gap-1.5 bg-neutral-900 px-2.5 py-1 rounded-lg text-xs text-neutral-300 border border-neutral-800">
                              <span>• {st.title}</span>
                              <button 
                                onClick={() => setSubtasksDraft(prev => prev.filter((_, idx) => idx !== i))}
                                className="text-neutral-500 hover:text-white"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Video URL Input */}
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        value={videoLinkDraft}
                        onChange={(e) => setVideoLinkDraft(e.target.value)}
                        placeholder="Paste YouTube or Loom video URL..."
                        className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                      />
                    </div>
                  </div>
                )}

                {/* Add a link to the draft */}
                {showLinkForm && (
                  <div className="p-3 rounded-xl border border-neutral-800 bg-neutral-950/60">
                    <LinkForm
                      onSubmit={(link) => {
                        if (addDraftLink(link)) setShowLinkForm(false);
                      }}
                      onCancel={() => setShowLinkForm(false)}
                    />
                  </div>
                )}

                {/* Draft Attachments Preview */}
                {(imagesDraft.length > 0 || docsDraft.length > 0 || audioDraft || linksDraft.length > 0) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {linksDraft.map(link => (
                      <LinkChip
                        key={link.id}
                        link={link}
                        onRemove={() => setLinksDraft(prev => prev.filter(l => l.id !== link.id))}
                      />
                    ))}
                    {audioDraft && (
                      <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-white">
                        <Mic size={14} className="text-neutral-400" />
                        <span>Voice Note ({audioDraft.duration}s)</span>
                        <button onClick={() => setAudioDraft(null)} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    )}

                    {imagesDraft.map((img, i) => (
                      <div key={img.id} className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-2.5 py-1.5 rounded-xl text-xs text-white">
                        <img src={img.url} alt="" className="h-5 w-5 object-cover rounded" />
                        <span className="truncate max-w-[100px]">{img.name}</span>
                        <button onClick={() => setImagesDraft(prev => prev.filter((_, idx) => idx !== i))} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    ))}

                    {docsDraft.map((doc, i) => (
                      <div key={doc.id} className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-white">
                        <Paperclip size={14} className="text-neutral-400" />
                        <span className="truncate max-w-[100px]">{doc.name}</span>
                        <button onClick={() => setDocsDraft(prev => prev.filter((_, idx) => idx !== i))} className="text-neutral-500 hover:text-white ml-1">
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Live Audio Recording Visualizer & Status */}
                {isRecording && (
                  <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 p-3 rounded-xl">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2 text-xs text-white font-medium">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse"></span>
                        <span>{recordingSeconds}s</span>
                      </div>
                      {/* Real-time Web Audio API Canvas Visualizer */}
                      <canvas ref={canvasRef} width={140} height={24} className="rounded bg-black/40 px-1" />
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={stopRecording}
                        className="px-3 py-1 bg-white text-black text-xs font-bold rounded-lg hover:bg-neutral-200 transition"
                      >
                        Finish
                      </button>
                      <button 
                        onClick={cancelRecording}
                        className="px-2.5 py-1 text-xs text-neutral-400 hover:text-white transition"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {(moreTools || isRecording) && (
                <div className="capture-toolbar">
                  <div className="flex items-center gap-1 sm:gap-2 flex-wrap min-w-0">
                    
                    {/* Voice Memo Button */}
                    <button 
                      onClick={() => {
                        if (isRecording) stopRecording();
                        else startRecording();
                      }}
                      title="Record Voice Memo"
                      className={`h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-medium border transition ${
                        isRecording 
                          ? 'bg-red-500/20 text-red-400 border-red-500/30' 
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                      }`}
                    >
                      {isRecording ? <Square size={14} /> : <Mic size={15} />}
                      <span className="hidden sm:inline">{isRecording ? 'Stop' : 'Voice'}</span>
                    </button>

                    {/* Screenshot / Image Button */}
                    <button 
                      onClick={() => imageInputRef.current?.click()}
                      title="Attach image or paste screenshot (Ctrl+V)"
                      aria-label="Attach image"
                      className="h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
                    >
                      <ImageIcon size={15} />
                      <span className="hidden sm:inline">Image</span>
                    </button>
                    <input 
                      type="file" 
                      ref={imageInputRef} 
                      onChange={handleImageUpload} 
                      accept="image/*" 
                      multiple 
                      className="hidden" 
                    />

                    {/* Document / PDF Button */}
                    <button 
                      onClick={() => docInputRef.current?.click()}
                      title="Attach document or PDF"
                      aria-label="Attach document"
                      className="h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
                    >
                      <Paperclip size={15} />
                      <span className="hidden sm:inline">Document</span>
                    </button>
                    <input 
                      type="file" 
                      ref={docInputRef} 
                      onChange={handleDocUpload} 
                      accept=".pdf,.doc,.docx,.txt"
                      multiple
                      className="hidden"
                    />

                    {/* Web link */}
                    <button
                      onClick={() => setShowLinkForm(v => !v)}
                      title="Attach a web link"
                      aria-label="Attach link"
                      aria-pressed={showLinkForm}
                      className={`h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-medium border transition ${
                        showLinkForm
                          ? 'bg-neutral-800 text-white border-neutral-700'
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                      }`}
                    >
                      <Link2 size={15} />
                      <span className="hidden sm:inline">Link</span>
                    </button>

                    {/* Details / Subtask expander */}
                    <button 
                      onClick={() => setShowAdvancedInputs(!showAdvancedInputs)}
                      title="Add details or checklist"
                      aria-label="Details"
                      aria-pressed={showAdvancedInputs}
                      className={`h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-medium border transition ${
                        showAdvancedInputs 
                          ? 'bg-neutral-800 text-white border-neutral-700' 
                          : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                      }`}
                    >
                      <ListPlus size={15} />
                      <span className="hidden sm:inline">Details</span>
                    </button>

                    {/* Append Shortcut Button */}
                    <div className="relative">
                      <button 
                        onClick={() => setShowAppendPicker(!showAppendPicker)}
                        title="Append note to an existing task"
                        aria-label="Append to a task"
                        className={`h-9 min-w-9 flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-medium border transition ${
                          appendTaskId 
                            ? 'bg-white text-black border-white' 
                            : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border-neutral-800'
                        }`}
                      >
                        <Hash size={14} />
                        <span className="hidden sm:inline">{appendTaskId ? "Change" : "Append"}</span>
                      </button>

                      {showAppendPicker && (
                        <div className="absolute left-0 mt-2 w-64 bg-neutral-950 border border-neutral-800 rounded-xl shadow-2xl p-2 z-50 text-xs">
                          <div className="font-bold text-neutral-400 px-2 py-1 uppercase tracking-wider text-[10px]">
                            Append to:
                          </div>
                          <div className="max-h-48 overflow-y-auto space-y-1 mt-1">
                            {tasks.filter(t => !t.completed).map(t => (
                              <button 
                                key={t.id}
                                onClick={() => {
                                  setAppendTaskId(t.id);
                                  setShowAppendPicker(false);
                                }}
                                className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-neutral-900 text-neutral-200 hover:text-white truncate transition"
                              >
                                {t.title}
                              </button>
                            ))}
                            {tasks.filter(t => !t.completed).length === 0 && (
                              <div className="text-neutral-500 p-2 text-center">No active tasks</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                  </div>

                </div>
                )}
              </fieldset>

              {/* Feed Cards List (Clean, No Headings) */}
              <div className="flex flex-col gap-3 overflow-x-clip">
                {feedTasks.map((task, feedIndex) => {
                  const pinned = isPinned(task);
                  const completing = completingIds.has(task.id);
                  const tomorrow = snoozeOptions().find(o => o.key === 'tomorrow');
                  return (
                  <SwipeableCard
                    key={task.id}
                    data-feed-id={task.id}
                    className={feedFocus === feedIndex ? 'ring-2 ring-white/70 ring-offset-2 ring-offset-black' : ''}
                    onSwipeRight={() => handleToggleComplete(task.id)}
                    onSwipeLeft={() => handleSnooze(task.id, tomorrow.until)}
                    leftLabel="Tomorrow"
                  >
                  <article
                    className={`relative bg-neutral-950 border rounded-2xl p-4 sm:p-5 transition flex gap-3 sm:gap-3.5 items-start ${
                      pinned ? 'border-neutral-600' : 'border-neutral-800 hover:border-neutral-700'
                    } ${completing ? 'card-completing' : ''}`}
                  >
                    {/* Complete: round check, like a to-do list */}
                    <button
                      onClick={() => handleToggleComplete(task.id, { animate: true })}
                      title="Mark complete (X)"
                      aria-label={`Mark "${task.title}" complete`}
                      className={`mt-0.5 shrink-0 h-6 w-6 rounded-full border-[1.5px] flex items-center justify-center transition ${
                        completing
                          ? 'bg-emerald-500 border-emerald-500 text-black'
                          : 'border-neutral-600 text-transparent hover:border-emerald-400 hover:text-emerald-400 hover:bg-emerald-400/10'
                      }`}
                    >
                      <Check size={13} strokeWidth={3} />
                    </button>

                    <div className="flex-1 min-w-0">
                      <h3 className="text-[17px] sm:text-lg font-semibold text-white leading-snug break-words">
                        <button type="button" className="text-left break-words max-w-full hover:underline underline-offset-4"
                          onClick={() => { setSelectedTaskId(task.id); setActiveTab('workstation'); }}>
                          {task.title}
                          <ChevronRight size={15} className="ml-1 inline text-neutral-400 sm:hidden" aria-hidden />
                        </button>
                      </h3>

                      {task.description && (
                        <NotesPreview text={task.description} className="mt-1.5" />
                      )}

                      {/* Video */}
                      {task.videoLink && getYouTubeId(task.videoLink) && (
                        <YouTubeEmbed videoId={getYouTubeId(task.videoLink)} title={task.title} className="mt-3" />
                      )}
                      {task.videoLink && !getYouTubeId(task.videoLink) && safeHref(task.videoLink) && (
                        <a
                          href={safeHref(task.videoLink)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-neutral-300 hover:text-white hover:border-neutral-700 transition"
                        >
                          <Video size={13} />
                          <span>Open video</span>
                        </a>
                      )}

                      {/* Voice memos */}
                      {((task.audios && task.audios.length > 0) || task.audioUrl) && (() => {
                        const feedAudios = (task.audios && task.audios.length > 0)
                          ? task.audios
                          : [{ id: 'audio-legacy-' + task.id, name: 'Voice Note', url: task.audioUrl, duration: task.audioDuration || 1 }];
                        return (
                          <div className="mt-3 space-y-2">
                            {feedAudios.map((aItem, aIdx) => (
                              <AudioPlayer
                                key={aItem.id || `${task.id}-aud-${aIdx}`}
                                src={assetUrl(aItem)}
                                resolveSrc={() => ensureAssetUrl(aItem)}
                                name={aItem.name || 'Voice Note'}
                                duration={aItem.duration}
                              />
                            ))}
                          </div>
                        );
                      })()}

                      {/* Images: one wide image, or an even grid */}
                      {task.images && task.images.length > 0 && (
                        <div className={`grid gap-2 mt-3 ${task.images.length === 1 ? 'grid-cols-1 max-w-[320px]' : task.images.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                          {task.images.slice(0, 6).map((img, idx) => {
                            const hidden = idx === 5 && task.images.length > 6 ? task.images.length - 6 : 0;
                            const open = () => openInStudio({ ...img, type: 'image' });
                            return assetUrl(img) ? (
                              <button
                                key={img.id || idx}
                                type="button"
                                onClick={open}
                                aria-label={`Open image ${img.name || ''}`}
                                className={`relative block w-full overflow-hidden rounded-xl border border-neutral-800 hover:border-neutral-600 transition ${task.images.length === 1 ? 'aspect-[16/10]' : 'aspect-square'}`}
                              >
                                <img src={assetUrl(img)} alt={img.name || ''} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                                {hidden > 0 && (
                                  <span className="absolute inset-0 bg-black/60 flex items-center justify-center text-white text-sm font-semibold">+{hidden + 1}</span>
                                )}
                              </button>
                            ) : (
                              <CloudFilePlaceholder key={img.id || idx} name={img.name} onOpen={open} className={`w-full ${task.images.length === 1 ? 'aspect-[16/10]' : 'aspect-square'}`} />
                            );
                          })}
                        </div>
                      )}

                      {/* Links: open straight in the browser */}
                      {task.links?.length > 0 && (
                        <div className="flex items-center gap-2 mt-3 flex-wrap">
                          {task.links.map(link => <LinkChip key={link.id || link.url} link={link} />)}
                        </div>
                      )}

                      {/* Documents */}
                      {task.documents && task.documents.length > 0 && (
                        <div className="flex items-center gap-2 mt-3 flex-wrap">
                          {task.documents.map((doc, idx) => (
                            <button
                              key={doc.id || idx}
                              type="button"
                              onClick={() => openInStudio(doc)}
                              title={doc.name}
                              className="inline-flex items-center gap-2 h-8 px-3 rounded-lg bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white text-xs font-medium transition max-w-full"
                            >
                              <FileText size={13} className="shrink-0 text-neutral-500" />
                              <span className="truncate max-w-[200px]">{doc.name}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Steps: for phased tasks only the current phase is surfaced */}
                      {(() => {
                        const { steps, activePhase } = getFeedSteps(task);
                        if (steps.length === 0) return null;
                        const done = steps.filter(s => s.done).length;
                        return (
                          <div className="mt-3.5 pt-3 border-t border-neutral-800/80">
                            {activePhase && (
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 mb-1">
                                <span className="font-semibold uppercase tracking-wider truncate">
                                  Phase {activePhase.index + 1}/{activePhase.total} · {activePhase.phase.name}
                                </span>
                                <span className="tabular-nums shrink-0">{done}/{steps.length}</span>
                              </div>
                            )}
                            {steps.map((sub) => (
                              <label key={sub.id} className="flex items-center gap-3 text-sm text-neutral-300 py-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={!!sub.done}
                                  onChange={() => handleToggleSubtask(task.id, sub.id)}
                                  className="check"
                                />
                                <span className={`min-w-0 break-words ${sub.done ? 'line-through text-neutral-500' : ''}`}>
                                  {sub.title}
                                </span>
                              </label>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Footer: when / labels on the left, actions on the right */}
                      <div className="feed-footer mt-2 -mb-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0 text-xs text-neutral-500">
                          <span className="whitespace-nowrap">{formatTimeAgo(task.createdAt)}</span>
                          {!pinned && isTaskWaiting(task, scoringNow) && <span>Waiting</span>}
                          {pinned && (
                            <span className="inline-flex items-center gap-1 text-neutral-300 font-medium">
                              <Pin size={11} /> Pinned
                            </span>
                          )}
                          {task.state === TASK_STATES.milestone && (
                            <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                              <Target size={11} /> Milestone
                            </span>
                          )}
                          {task.repeat && (
                            <span className="inline-flex items-center gap-1 text-violet-300 font-medium">
                              <Repeat size={11} /> {repeatBadge(task.repeat)}
                            </span>
                          )}
                          {(task.tags || []).map((t) => (
                            <span key={t} className="max-w-full truncate text-neutral-400 bg-neutral-900 px-1.5 py-0.5 rounded-md border border-neutral-800 leading-none">
                              #{t}
                            </span>
                          ))}
                        </div>

                        <div className="flex items-center shrink-0 -mr-2">
                          <button
                            onClick={() => handleTogglePin(task.id)}
                            title={pinned ? 'Unpin (P)' : 'Pin to top of feed (P)'}
                            aria-label={pinned ? 'Unpin' : 'Pin'}
                            aria-pressed={pinned}
                            className={`h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center transition hover:bg-neutral-900 ${pinned ? 'text-white' : 'text-neutral-500 hover:text-white'}`}
                          >
                            {pinned ? <PinOff size={16} /> : <Pin size={16} />}
                          </button>
                          <button
                            onClick={() => handleDownvote(task.id)}
                            title="Demote: show it less often (D)"
                            aria-label="Demote"
                            className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <ArrowDown size={16} />
                          </button>
                          <button
                            onClick={(e) => {
                              const anchorEl = e.currentTarget;
                              setSnoozeMenu(prev => (prev?.taskId === task.id ? null : { taskId: task.id, anchorEl }));
                            }}
                            title="Snooze (S)"
                            aria-label="Snooze"
                            aria-haspopup="menu"
                            aria-expanded={snoozeMenu?.taskId === task.id}
                            className={`h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center transition hover:bg-neutral-900 ${snoozeMenu?.taskId === task.id ? 'text-white bg-neutral-900' : 'text-neutral-500 hover:text-white'}`}
                          >
                            <Clock size={16} />
                          </button>
                          <button
                            onClick={() => {
                              setSelectedTaskId(task.id);
                              setActiveTab('workstation');
                            }}
                            title="Open in Workstation (E)"
                            aria-label="Open in Workstation"
                            className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-neutral-500 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                  </SwipeableCard>
                  );
                })}

                {/* Waiting tasks are parked out of the feed */}
                {!showAllOpen && !feedQuery.trim() && waitingTasks.length > 0 && (
                  <button
                    onClick={() => {
                      setDirectoryFilter('active');
                      setIsDirectoryOpen(true);
                    }}
                    className="self-center inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-neutral-800 bg-neutral-950 text-xs text-neutral-400 hover:text-white hover:border-neutral-700 transition"
                  >
                    <Hourglass size={13} />
                    <span>
                      {waitingTasks.length} waiting
                      {nextResumeAt ? ` · next back ${new Date(nextResumeAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
                    </span>
                  </button>
                )}

                {/* Keyboard hint (desktop / devices with a precise pointer) */}
                {feedTasks.length > 0 && (
                  <button
                    onClick={() => setShowShortcuts(true)}
                    className="hidden [@media(pointer:fine)]:inline-flex self-center text-[11px] text-neutral-600 hover:text-neutral-300 transition"
                  >
                    Keyboard: J/K move · X done · S snooze · P pin · ? all shortcuts
                  </button>
                )}

                {/* Empty State */}
                {feedTasks.length === 0 && (
                  <div className="bg-neutral-950 border border-dashed border-neutral-800 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3">
                    <CheckCircle2 size={32} className="text-neutral-600" />
                    <div>
                      <h3 className="font-bold text-white text-base">{feedQuery.trim() ? 'No matching tasks' : 'Your feed is clear'}</h3>
                      <p className="text-sm text-neutral-500 mt-1 max-w-sm">
                        {feedQuery.trim() ? 'Try fewer words, a checklist step or a #tag.' : 'Add a thought above. Use the options button for a voice memo or file.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* ── RIGHT COLUMN: TOGGLEABLE & RESIZABLE TASK DIRECTORY ── */}
            {isDirectoryOpen && (
              <>
                {/* Draggable Vertical Splitter Divider */}
                <div 
                  onMouseDown={handleFeedDirectoryResizeStart}
                  className="group/split -mx-2 w-4 cursor-col-resize self-stretch select-none hidden lg:flex justify-center shrink-0"
                  title="Drag to resize directory column width"
                >
                  <span className="w-px h-full rounded-full bg-transparent group-hover/split:bg-neutral-600 group-active/split:bg-white transition" />
                </div>

                <div style={{ '--dir-w': `${feedDirectoryWidth}px` }} className="shrink-0 flex flex-col gap-4 w-full lg:w-[var(--dir-w)] max-w-full">
                  <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 lg:sticky lg:top-20">
                    
                    {/* Search Bar */}
                    <div className="relative">
                      <Search size={16} className="absolute left-3.5 top-3 text-neutral-500" />
                      <input 
                        type="text" 
                        value={directorySearch}
                        onChange={(e) => setDirectorySearch(e.target.value)}
                        placeholder="Search directory..."
                        className="w-full bg-black text-white placeholder-neutral-500 text-sm pl-10 pr-4 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition"
                      />
                    </div>

                    {/* Filter Tabs */}
                    <div className="flex items-center gap-1 bg-black p-1 rounded-xl border border-neutral-800 text-xs" role="tablist" aria-label="Show tasks">
                      {[
                        { key: 'active', label: 'Active', count: activeTasks.length },
                        { key: 'completed', label: 'Done', count: tasks.length - activeTasks.length },
                        { key: 'all', label: 'All', count: tasks.length },
                        ...(deletedTasks.length ? [{ key: 'deleted', label: 'Deleted', count: deletedTasks.length }] : []),
                      ].map(f => (
                        <button
                          key={f.key}
                          role="tab"
                          aria-selected={directoryFilter === f.key}
                          onClick={() => setDirectoryFilter(f.key)}
                          className={`flex-1 min-w-0 py-1.5 px-1 rounded-lg font-medium transition inline-flex items-center justify-center gap-1.5 ${
                            directoryFilter === f.key ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          <span className="truncate">{f.label}</span>
                          <span className={`tabular-nums text-[10px] ${directoryFilter === f.key ? 'text-neutral-400' : 'text-neutral-600'}`}>{f.count}</span>
                        </button>
                      ))}
                    </div>

                    {directoryFilter === 'deleted' && (
                      <div className="flex items-center justify-between gap-3 text-[11px] text-neutral-500 px-0.5">
                        <span>Kept for {TRASH_RETENTION_DAYS} days, then removed for good.</span>
                        <ConfirmDeleteButton
                          onConfirm={async () => {
                            const ids = deletedTasks.map(t => t.id);
                            for (const id of ids) await deleteTaskForever(id);
                            toast.success(`Removed ${ids.length} task${ids.length === 1 ? '' : 's'} for good`);
                          }}
                          showText
                          defaultText="Empty"
                          confirmText="Delete all?"
                          title="Delete all of these for good"
                          confirmTitle="Tap the tick to delete them for good"
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-800 text-neutral-400 hover:text-red-400 hover:border-red-500/40 transition"
                          confirmClassName="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-600 text-white transition"
                          iconSize={12}
                        />
                      </div>
                    )}

                    {/* Task List */}
                    <div className="flex flex-col gap-2 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto pr-1 -mr-1">
                      {directoryFilter === 'deleted' && directoryTasks.map((t) => {
                        const daysLeft = Math.max(0, Math.ceil((t.deletedAt + TRASH_RETENTION_DAYS * 86400000 - Date.now()) / 86400000));
                        return (
                          <div key={t.id} className="bg-black border border-neutral-800/80 rounded-xl p-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="text-sm font-semibold truncate text-neutral-300">{t.title}</h4>
                              <p className="mt-1 text-[11px] text-neutral-500">
                                Deleted {formatTimeAgo(t.deletedAt).toLowerCase()} ·{daysLeft === 0 ? 'removed today' : `removed in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => {
                                  restoreDeletedTask(t.id);
                                  toast.success(`Restored "${t.title}"`);
                                }}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-neutral-800 text-xs font-medium text-neutral-200 hover:text-white hover:border-neutral-600 transition"
                              >
                                <RotateCcw size={13} /> Restore
                              </button>
                              <ConfirmDeleteButton
                                onConfirm={() => deleteTaskForever(t.id)}
                                title="Delete for good"
                                confirmTitle="Tap the tick to delete for good"
                                className="p-2 rounded-lg hover:bg-neutral-900 text-neutral-500 hover:text-red-400 transition"
                                confirmClassName="p-2 rounded-lg bg-red-600 text-white transition"
                                iconSize={14}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {directoryFilter !== 'deleted' && directoryTasks.map((t) => (
                        <div 
                          key={t.id}
                          className="bg-black border border-neutral-800/80 hover:border-neutral-700 rounded-xl p-3 min-h-[60px] flex items-start justify-between gap-2 transition group"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              onClick={() => handleToggleComplete(t.id)}
                              title={t.completed ? 'Mark not done' : 'Mark complete'}
                              className="-m-1.5 p-1.5 text-neutral-500 hover:text-white"
                            >
                              <CheckCircle2 size={16} className={t.completed ? 'text-white' : ''} />
                            </button>
                            <div className="min-w-0">
                              <h4 className={`text-sm font-semibold truncate ${t.completed ? 'line-through text-neutral-500' : 'text-neutral-200'}`}>
                                {t.title}
                              </h4>
                              <div className="flex items-center gap-2 mt-1 text-[11px] text-neutral-500 flex-wrap">
                                <span>{formatTimeAgo(t.createdAt)}</span>
                                {isPinned(t) && !t.completed && <span className="text-white inline-flex items-center gap-0.5"><Pin size={10} /> Pinned</span>}
                                {isTaskWaiting(t) && !t.completed && (
                                  <span className="text-sky-300 inline-flex items-center gap-0.5" title={t.waitingOn || 'Waiting'}>
                                    <Hourglass size={10} /> Waiting{t.resumeAt ? ` till ${new Date(t.resumeAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : ''}
                                  </span>
                                )}
                                {t.state === TASK_STATES.milestone && <span className="text-amber-300 inline-flex items-center gap-0.5"><Target size={10} /> Milestone</span>}
                                {t.repeat && (
                                  <span className="text-violet-300 inline-flex items-center gap-0.5">
                                    <Repeat size={10} />
                                    {t.completed && t.nextDueAt
                                      ? `back ${new Date(t.nextDueAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`
                                      : repeatBadge(t.repeat)}
                                  </span>
                                )}
                                {t.audioUrl && <span>• Voice</span>}
                                {t.images?.length > 0 && <span>• Image</span>}
                                {t.documents?.length > 0 && <span>• Doc</span>}
                                {t.links?.length > 0 && <span>• Link</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0 [@media(pointer:fine)]:hidden group-hover:!flex group-focus-within:!flex">
                            {!t.completed && (
                              <button
                                onClick={() => handleTogglePin(t.id)}
                                title={isPinned(t) ? 'Unpin' : 'Pin to top of feed'}
                                className={`p-2 sm:p-1 rounded hover:bg-neutral-900 ${isPinned(t) ? 'text-white' : 'text-neutral-500 hover:text-white'}`}
                              >
                                {isPinned(t) ? <PinOff size={14} /> : <Pin size={14} />}
                              </button>
                            )}
                            {!t.completed && (
                              <button
                                onClick={() => handleDownvote(t.id)}
                                title="Demote"
                                className="p-2 sm:p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
                              >
                                <ArrowDown size={14} />
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSelectedTaskId(t.id);
                                setActiveTab('workstation');
                              }}
                              title="Open in Workstation"
                              className="p-2 sm:p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
                            >
                              <Eye size={14} />
                            </button>
                            <ConfirmDeleteButton
                              onConfirm={() => removeTask(t.id)}
                              title="Delete"
                              confirmTitle="Click tick to confirm delete"
                              className="p-2 sm:p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-red-400 transition"
                              confirmClassName="p-2 sm:p-1 rounded bg-red-600 text-white animate-pulse transition"
                              iconSize={14}
                            />
                          </div>
                        </div>
                      ))}

                      {directoryTasks.length === 0 && (
                        <div className="text-center py-8 text-neutral-500 text-xs">
                          No tasks found in directory
                        </div>
                      )}
                    </div>

                  </div>
                </div>
              </>
            )}

          </div>
        )}

        {/* ═══════════ TAB 2: WORKSTATION VIEW (DEEP STUDIO) ═══════════ */}
        {activeTab === 'workstation' && (
          <div className="flex flex-col gap-3 sm:gap-4">

            {/* Phones: list ⇄ detail navigation (desktop shows both side by side) */}
            {selectedTaskId && (
              <div className="lg:hidden -mt-1">
                <button
                  onClick={() => setSelectedTaskId(null)}
                  className="flex items-center gap-1 -ml-1.5 pl-1 pr-3 h-9 rounded-xl text-sm font-semibold text-neutral-300 hover:text-white hover:bg-neutral-900 transition"
                >
                  <ChevronLeft size={18} />
                  <span>All tasks</span>
                </button>
              </div>
            )}
            {/* Main Workstation Layout (Resizable Columns & Dynamic Splitters) */}
            <div className="flex flex-col lg:flex-row gap-4 flex-1 items-start w-full">
              
              {/* ── PANEL 1: TASK SELECTOR (TOGGLEABLE & RESIZABLE) ── */}
              {(isWorkstationSidebarOpen || !selectedTaskId) && (
                <>
                  {/* Phones: the list is its own screen and hides once a task is open.
                      Desktop: shown unless collapsed with the "Tasks" toggle. */}
                  <div
                    style={{ '--sidebar-w': `${workstationSidebarWidth}px` }}
                    className={`${selectedTaskId ? 'hidden lg:flex' : 'flex'} ${!isWorkstationSidebarOpen ? 'lg:hidden' : ''} w-full lg:w-[var(--sidebar-w)] shrink-0 bg-neutral-950 border border-neutral-800 rounded-2xl p-3 flex-col gap-2.5 lg:sticky lg:top-[5.5rem] lg:max-h-[calc(100vh-7.5rem)]`}
                  >
                  
                  {/* Task search + collapse (desktop) */}
                  <div className="flex items-center gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                    <input 
                      type="text" 
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Search tasks…"
                      className="w-full h-9 bg-black text-white placeholder-neutral-500 text-[13px] pl-8 pr-3 rounded-lg border border-neutral-800 focus:outline-none focus:border-neutral-500 transition"
                    />
                  </div>
                  <button
                    onClick={() => setIsWorkstationSidebarOpen(false)}
                    title="Hide task list"
                    aria-label="Hide task list"
                    className="hidden lg:flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-800 text-neutral-500 hover:text-white hover:border-neutral-600 transition"
                  >
                    <PanelLeftClose size={16} />
                  </button>
                  </div>

                  {/* Filter chips */}
                  <div className="flex items-center gap-1 text-[11px] bg-neutral-950 p-1 rounded-lg border border-neutral-800">
                    <button 
                      onClick={() => setDirectoryFilter('active')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'active' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Active
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('completed')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'completed' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Done
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('all')}
                      className={`flex-1 py-1 rounded font-medium transition ${
                        directoryFilter === 'all' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      All
                    </button>
                  </div>

                  {/* Task List */}
                  <div className="flex flex-col gap-1.5 lg:overflow-y-auto lg:flex-1 lg:min-h-0 pr-1 -mr-1">
                    {directoryTasks.map(t => {
                      const isSelected = selectedTaskId === t.id;
                      const tSteps = (t.phases && t.phases.length > 0)
                        ? t.phases.flatMap(p => p.subtasks || [])
                        : (t.subtasks || []);
                      const totalSteps = tSteps.length;
                      const doneSteps = tSteps.filter(s => s.done).length;
                      
                      return (
                        <button
                          key={t.id}
                          onClick={() => {
                            setSelectedTaskId(t.id);
                            window.scrollTo({ top: 0 });
                          }}
                          className={`text-left px-3 py-2.5 rounded-xl border transition flex flex-col gap-1 ${
                            isSelected 
                              ? 'bg-neutral-900 border-neutral-500 text-white' 
                              : 'bg-transparent border-transparent hover:bg-neutral-900/60 text-neutral-300'
                          }`}
                        >
                          <span className={`text-[13px] font-medium truncate ${t.completed ? 'line-through text-neutral-500' : ''}`}>
                            {t.title}
                          </span>

                          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500">
                            <span className="flex items-center gap-1.5">
                              {formatTimeAgo(t.createdAt)}
                              {isPinned(t) && !t.completed && <Pin size={10} className="text-white" />}
                              {isTaskWaiting(t) && !t.completed && <Hourglass size={10} className="text-sky-300" />}
                              {t.state === TASK_STATES.milestone && <Target size={10} className="text-amber-300" />}
                            </span>
                            {totalSteps > 0 && (
                              <span className="tabular-nums shrink-0">{doneSteps}/{totalSteps}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}

                    {directoryTasks.length === 0 && (
                      <div className="text-center py-6 text-neutral-500 text-xs">
                        No tasks in this filter
                      </div>
                    )}
                  </div>
                </div>

                {/* Draggable Vertical Splitter Handle */}
                <div
                  onMouseDown={handleSidebarResizeStart}
                  className={`group/split -mx-2 w-4 cursor-col-resize self-stretch select-none hidden shrink-0 ${isWorkstationSidebarOpen ? 'lg:flex' : ''} justify-center`}
                  title="Drag to resize task sidebar"
                >
                  <span className="w-px h-full rounded-full bg-transparent group-hover/split:bg-neutral-600 group-active/split:bg-white transition" />
                </div>
              </>
            )}

              {/* ── PANEL 2 & 3: ACTIVE TASK WORKBENCH ── */}
              {selectedTaskId ? (
                (() => {
                  const current = tasks.find(t => t.id === selectedTaskId);
                  if (!current) return <p className="flex-1 text-neutral-500">Task not found.</p>;

                  // Phases (or one implicit phase built from flat steps)
                  const taskPhases = getTaskPhases(current);

                  // Overall progress: Single source of truth from taskPhases (or current.subtasks if no phases)
                  const allSubtasks = taskPhases.length > 0
                    ? taskPhases.flatMap(p => p.subtasks || [])
                    : (current.subtasks || []);
                  const totalSubtasks = allSubtasks.length;
                  const completedSubtasks = allSubtasks.filter(s => s.done).length;
                  const progressPct = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

                  // Update task helper
                  // Patches the latest copy of the task (not the render-time `current`),
                  // so two updates in one handler don't overwrite each other.
                  // `{ debounce: true }` for text typed key-by-key (saved when typing pauses)
                  const updateCurrentTask = (patch, opts) => {
                    commitTask(current.id, t => ({
                      ...t,
                      ...patch,
                      lastInteractedAt: Date.now()
                    }), opts);
                  };

                  // Update phases helper: keeps phases & subtasks in sync (never mutates state)
                  const updatePhases = (updatedPhases) => {
                    commitTask(current.id, t => ({ ...withPhases(t, updatedPhases), lastInteractedAt: Date.now() }));
                  };
                  const updatePhaseSteps = (pIdx, mapSteps) => {
                    updatePhases(taskPhases.map((p, i) => (i === pIdx ? { ...p, subtasks: mapSteps(p.subtasks || []) } : p)));
                  };

                  const currentState = current.state === TASK_STATES.waiting || current.state === TASK_STATES.milestone
                    ? current.state
                    : TASK_STATES.active;
                  const toDateInput = (ts) => {
                    if (!ts) return '';
                    const d = new Date(ts);
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                  };

                  return (
                    <div className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-12 gap-4 items-start w-full">
                      
                      {/* CENTER: ACTION & PHASED ROADMAPS */}
                      <div className="xl:col-span-7 min-w-0 bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-6 flex flex-col gap-5">
                        
                        {/* Title, then actions (they wrap instead of being cut off) */}
                        <div className="flex flex-col gap-3">
                          <div className="flex items-start gap-2">
                            {!isWorkstationSidebarOpen && (
                              <button
                                onClick={() => setIsWorkstationSidebarOpen(true)}
                                title="Show task list"
                                aria-label="Show task list"
                                className="hidden lg:flex mt-1 h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-800 text-neutral-500 hover:text-white hover:border-neutral-600 transition"
                              >
                                <PanelLeftOpen size={16} />
                              </button>
                            )}
                            <AutoGrowTextarea
                              value={current.title}
                              onChange={(title) => updateCurrentTask({ title }, { debounce: true })}
                              onBlur={() => flushPendingSaves()}
                              placeholder="Task name"
                              aria-label="Task name"
                              className={`flex-1 min-w-0 -mx-2 px-2 py-1 rounded-lg bg-transparent hover:bg-neutral-900/60 focus:bg-neutral-900 text-xl sm:text-2xl font-bold leading-snug text-white placeholder-neutral-600 focus:outline-none transition ${current.completed ? 'line-through decoration-neutral-600' : ''}`}
                            />
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              onClick={() => handleToggleComplete(current.id)}
                              className={`h-9 flex items-center gap-1.5 px-3.5 rounded-xl text-[13px] font-semibold border transition ${
                                current.completed
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                                  : 'bg-white text-black border-white hover:bg-neutral-200'
                              }`}
                            >
                              {current.completed ? <RotateCcw size={15} /> : <Check size={15} strokeWidth={2.5} />}
                              <span>{current.completed ? 'Completed · Reopen' : 'Mark done'}</span>
                            </button>
                            {!current.completed && (
                              <button
                                onClick={() => handleTogglePin(current.id)}
                                title={isPinned(current) ? 'Unpin from feed' : 'Pin to top of feed'}
                                aria-pressed={isPinned(current)}
                                className={`h-9 flex items-center gap-1.5 px-3 rounded-xl text-[13px] font-medium border transition ${
                                  isPinned(current)
                                    ? 'bg-neutral-800 text-white border-neutral-600'
                                    : 'bg-transparent hover:bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800'
                                }`}
                              >
                                {isPinned(current) ? <PinOff size={15} /> : <Pin size={15} />}
                                <span className="hidden sm:inline">{isPinned(current) ? 'Pinned' : 'Pin'}</span>
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setMergeSearch('');
                                setMergeSourceId(current.id);
                              }}
                              title="Merge this task into another one"
                              className="h-9 flex items-center gap-1.5 px-3 rounded-xl text-[13px] font-medium border bg-transparent hover:bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800 transition"
                            >
                              <GitMerge size={15} />
                              <span>Merge</span>
                            </button>
                            <div className="flex-1" />
                            <ConfirmDeleteButton
                              onConfirm={() => removeTask(current.id)}
                              title="Delete (kept in Recently deleted for 30 days)"
                              confirmTitle="Tap again to delete"
                              confirmText="Delete?"
                              iconSize={15}
                              className="h-9 flex items-center px-2.5 sm:px-3 rounded-xl border border-transparent text-neutral-500 hover:text-red-400 hover:bg-red-500/10 transition"
                              confirmClassName="h-9 flex items-center px-3 rounded-xl border border-red-500 bg-red-600 text-white transition"
                            >
                              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                                <Trash2 size={15} />
                                <span className="hidden sm:inline">Delete</span>
                              </span>
                            </ConfirmDeleteButton>
                          </div>
                        </div>

                        {/* Cognitive state: Active / Waiting / Milestone */}
                        {!current.completed && (
                          <div className="flex flex-col gap-2.5">
                            <div className="grid grid-cols-3 gap-1 bg-black p-1 rounded-xl border border-neutral-800 text-[13px]" role="radiogroup" aria-label="Task state">
                              {[
                                { value: TASK_STATES.active, label: 'Active', icon: Circle, active: 'bg-neutral-800 text-white' },
                                { value: TASK_STATES.waiting, label: 'Waiting', icon: Hourglass, active: 'bg-sky-500/15 text-sky-300' },
                                { value: TASK_STATES.milestone, label: 'Milestone', icon: Target, active: 'bg-amber-500/15 text-amber-300' },
                              ].map(({ value, label, icon: Icon, active }) => (
                                <button
                                  key={value}
                                  role="radio"
                                  aria-checked={currentState === value}
                                  onClick={() => handleSetTaskState(current.id, value === TASK_STATES.waiting
                                    ? { state: value }
                                    : { state: value, waitingOn: '', resumeAt: null })}
                                  className={`flex items-center justify-center gap-1.5 py-2 rounded-lg font-semibold transition ${
                                    currentState === value ? active : 'text-neutral-400 hover:text-white'
                                  }`}
                                >
                                  <Icon size={13} />
                                  <span>{label}</span>
                                </button>
                              ))}
                            </div>

                            {currentState === TASK_STATES.waiting && (
                              <div className="flex flex-col sm:flex-row gap-2 bg-sky-500/5 border border-sky-500/20 rounded-xl p-2.5">
                                <input
                                  type="text"
                                  value={current.waitingOn || ''}
                                  onChange={(e) => handleSetTaskState(current.id, { waitingOn: e.target.value }, { debounce: true })}
                                  onBlur={() => flushPendingSaves()}
                                  placeholder="Waiting on… (e.g. reply from landlord)"
                                  className="flex-1 bg-black text-xs text-white placeholder-neutral-500 px-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-sky-400"
                                />
                                <label className="flex items-center gap-2 text-[11px] text-neutral-400">
                                  <span className="shrink-0">Back in feed</span>
                                  <input
                                    type="date"
                                    value={toDateInput(current.resumeAt)}
                                    min={toDateInput(Date.now())}
                                    onChange={(e) => {
                                      // Resume at 8:00 local time on the chosen day
                                      const [y, m, d] = e.target.value.split('-').map(Number);
                                      handleSetTaskState(current.id, { resumeAt: e.target.value ? new Date(y, m - 1, d, 8).getTime() : null });
                                    }}
                                    className="bg-black text-xs text-white px-2.5 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-sky-400 [color-scheme:dark]"
                                  />
                                </label>
                              </div>
                            )}
                            {currentState === TASK_STATES.waiting && (
                              <p className="text-[11px] text-neutral-500 -mt-1 px-1">
                                Hidden from the feed {current.resumeAt ? `until ${new Date(current.resumeAt).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}` : 'until you set it back to Active'}.
                              </p>
                            )}
                          </div>
                        )}

                        {/* Repeat + Tags */}
                        <div className="grid grid-cols-1 sm:grid-cols-[12rem_minmax(0,1fr)] gap-2.5">
                          {/* Repeat */}
                          <div className="flex items-center gap-2 bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl px-3 h-10 min-w-0 transition">
                            <Repeat size={14} className={current.repeat ? 'text-violet-300 shrink-0' : 'text-neutral-500 shrink-0'} />
                            <select
                              value={REPEAT_PRESETS.some(p => p.key === repeatKey(current.repeat)) ? repeatKey(current.repeat) : 'custom'}
                              onChange={(e) => {
                                const preset = REPEAT_PRESETS.find(p => p.key === e.target.value);
                                if (!preset) return;
                                commitTask(current.id, t => ({
                                  ...t,
                                  repeat: preset.repeat,
                                  // Already done? schedule (or cancel) the next round right away
                                  nextDueAt: t.completed && preset.repeat ? nextDueFrom(t.completedAt || Date.now(), preset.repeat) : null,
                                }));
                              }}
                              className="flex-1 min-w-0 bg-transparent text-[13px] text-white h-full focus:outline-none cursor-pointer [color-scheme:dark]"
                              aria-label="Repeat"
                            >
                              {REPEAT_PRESETS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
                              {!REPEAT_PRESETS.some(p => p.key === repeatKey(current.repeat)) && (
                                <option value="custom">{repeatLabel(current.repeat)}</option>
                              )}
                            </select>
                          </div>

                          {/* Tags */}
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5 bg-black border border-neutral-800 hover:border-neutral-700 focus-within:border-neutral-500 rounded-xl px-3 py-1.5 min-h-10 transition">
                            <Hash size={13} className="text-neutral-500 shrink-0" />
                            {(current.tags || []).map(tag => (
                              <span key={tag} className="inline-flex items-center gap-1 text-[11px] bg-neutral-900 border border-neutral-800 text-neutral-200 pl-2 pr-1 py-0.5 rounded-md">
                                #{tag}
                                <button
                                  onClick={() => commitTask(current.id, t => ({ ...t, tags: (t.tags || []).filter(x => x !== tag) }))}
                                  className="p-0.5 text-neutral-500 hover:text-white"
                                  title={`Remove #${tag}`}
                                >
                                  <X size={10} />
                                </button>
                              </span>
                            ))}
                            <input
                              type="text"
                              placeholder={(current.tags || []).length ? 'Add tag' : 'Add tags (e.g. home, dev)'}
                              onKeyDown={(e) => {
                                if ((e.key === 'Enter' || e.key === ',' || e.key === ' ') && e.currentTarget.value.trim()) {
                                  e.preventDefault();
                                  const tag = normalizeTag(e.currentTarget.value);
                                  if (tag) commitTask(current.id, t => ({ ...t, tags: [...new Set([...(t.tags || []), tag])] }));
                                  e.currentTarget.value = '';
                                }
                                if (e.key === 'Backspace' && !e.currentTarget.value && (current.tags || []).length) {
                                  commitTask(current.id, t => ({ ...t, tags: (t.tags || []).slice(0, -1) }));
                                }
                              }}
                              onBlur={(e) => {
                                const tag = normalizeTag(e.currentTarget.value);
                                if (tag) commitTask(current.id, t => ({ ...t, tags: [...new Set([...(t.tags || []), tag])] }));
                                e.currentTarget.value = '';
                              }}
                              className="flex-1 min-w-[90px] bg-transparent text-[13px] text-white placeholder-neutral-500 py-1 focus:outline-none"
                            />
                          </div>
                        </div>
                        {current.completed && current.repeat && current.nextDueAt && (
                          <p className="text-[11px] text-violet-300/90 -mt-2 px-1">
                            Comes back {new Date(current.nextDueAt).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}
                            {current.completionCount ? ` · done ${current.completionCount + 1} times` : ''}
                          </p>
                        )}

                        {/* Steps (plain tasks) or Phases (projects) */}
                        {(() => {
                          const realPhases = hasRealPhases(current);
                          const plainSteps = realPhases ? [] : (current.subtasks || []);
                          const updatePlainSteps = (mapSteps) => commitTask(current.id, t => ({
                            ...t,
                            phases: [],
                            subtasks: mapSteps(t.subtasks || []),
                            lastInteractedAt: Date.now(),
                          }));
                          const addPhase = () => {
                            const name = newPhaseName.trim();
                            if (!name) return;
                            // Turning a plain list into phases: existing steps become "Phase 1"
                            const base = realPhases
                              ? taskPhases
                              : (plainSteps.length ? [{ id: newId('phase'), name: 'Phase 1', subtasks: plainSteps }] : []);
                            updatePhases([...base, { id: newId('phase'), name, subtasks: [] }]);
                            setNewPhaseName('');
                            setIsAddingPhase(false);
                          };
                          const stepRow = (st, key, onToggle, onRemove) => (
                            <div key={key} className="group flex items-start gap-3 py-1.5 -mx-2 px-2 rounded-lg hover:bg-neutral-900/50 transition">
                              <input
                                type="checkbox"
                                checked={!!st.done}
                                onChange={onToggle}
                                aria-label={st.title}
                                className="check mt-0.5"
                              />
                              <span className={`flex-1 min-w-0 text-sm leading-relaxed break-words ${st.done ? 'line-through text-neutral-500' : 'text-neutral-200'}`}>
                                {st.title}
                              </span>
                              <button
                                onClick={onRemove}
                                title="Remove step"
                                aria-label={`Remove step ${st.title}`}
                                className="-my-1 h-7 w-7 shrink-0 flex items-center justify-center rounded-md text-neutral-600 hover:text-red-400 hover:bg-neutral-900 [@media(pointer:fine)]:opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          );
                          const addStepInput = (placeholder, onAdd) => (
                            <div className="relative mt-1">
                              <Plus size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-600 pointer-events-none" />
                              <input
                                type="text"
                                placeholder={placeholder}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                                    onAdd({ id: newId('step'), title: e.currentTarget.value.trim(), done: false });
                                    e.currentTarget.value = '';
                                  }
                                }}
                                className="w-full h-9 bg-transparent text-sm text-white placeholder-neutral-600 pl-8 pr-3 rounded-lg border border-dashed border-neutral-800 hover:border-neutral-700 focus:border-neutral-500 focus:border-solid focus:outline-none transition"
                              />
                            </div>
                          );

                          return (
                            <div className="flex flex-col gap-3">
                              <div className="flex items-center justify-between gap-3">
                                <h3 className="text-sm font-semibold text-white flex items-baseline gap-2">
                                  {realPhases ? 'Phases' : 'Steps'}
                                  {totalSubtasks > 0 && (
                                    <span className="text-xs font-normal text-neutral-500 tabular-nums">
                                      {completedSubtasks}/{totalSubtasks} · {progressPct}%
                                    </span>
                                  )}
                                </h3>
                                {!isAddingPhase && (
                                  <button
                                    onClick={() => setIsAddingPhase(true)}
                                    title={realPhases ? 'Add another phase' : 'Split this task into phases'}
                                    className="h-8 text-xs font-medium px-2.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition flex items-center gap-1"
                                  >
                                    <Plus size={13} />
                                    <span>Add phase</span>
                                  </button>
                                )}
                              </div>

                              {totalSubtasks > 0 && (
                                <div className="w-full bg-neutral-900 h-1 rounded-full overflow-hidden -mt-1" aria-hidden="true">
                                  <div className="bg-white h-full rounded-full transition-all duration-300" style={{ width: `${progressPct}%` }} />
                                </div>
                              )}

                              {isAddingPhase && (
                                <div className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={newPhaseName}
                                    onChange={(e) => setNewPhaseName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') addPhase();
                                      if (e.key === 'Escape') {
                                        setIsAddingPhase(false);
                                        setNewPhaseName('');
                                      }
                                    }}
                                    placeholder={realPhases || !plainSteps.length ? 'Phase name (e.g. Design)' : 'Next phase name (current steps become Phase 1)'}
                                    className="flex-1 min-w-0 h-9 bg-black text-sm text-white placeholder-neutral-600 px-3 rounded-lg border border-neutral-700 focus:outline-none focus:border-neutral-400"
                                  />
                                  <button onClick={addPhase} className="h-9 px-3.5 bg-white text-black text-xs font-semibold rounded-lg hover:bg-neutral-200 transition">
                                    Add
                                  </button>
                                  <button
                                    onClick={() => {
                                      setIsAddingPhase(false);
                                      setNewPhaseName('');
                                    }}
                                    className="h-9 px-2.5 text-xs text-neutral-400 hover:text-white transition"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}

                              {!realPhases && (
                                <div>
                                  {plainSteps.map((st, sIdx) => stepRow(
                                    st,
                                    st.id || sIdx,
                                    () => updatePlainSteps(steps => steps.map((s, i) => (i === sIdx ? { ...s, done: !s.done } : s))),
                                    () => updatePlainSteps(steps => steps.filter((_, i) => i !== sIdx)),
                                  ))}
                                  {addStepInput(plainSteps.length ? 'Add a step' : 'Break it down: add a first step', step => updatePlainSteps(steps => [...steps, step]))}
                                </div>
                              )}

                              {realPhases && (
                                <div className="flex flex-col gap-3">
                                  {taskPhases.map((phase, pIdx) => {
                                    const pTotal = phase.subtasks?.length || 0;
                                    const pDone = phase.subtasks?.filter(s => s.done)?.length || 0;
                                    return (
                                      <div key={phase.id || pIdx} className="rounded-xl border border-neutral-800 bg-black/40 p-3 sm:p-3.5">
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className={`h-5 min-w-5 px-1 rounded-md text-[11px] font-semibold flex items-center justify-center tabular-nums ${pTotal > 0 && pDone === pTotal ? 'bg-emerald-500/15 text-emerald-300' : 'bg-neutral-900 text-neutral-400'}`}>
                                              {pIdx + 1}
                                            </span>
                                            <span className="font-semibold text-sm text-white truncate">{phase.name}</span>
                                            <span className="text-[11px] text-neutral-500 tabular-nums shrink-0">{pDone}/{pTotal}</span>
                                          </div>
                                          <ConfirmDeleteButton
                                            onConfirm={() => updatePhases(taskPhases.filter((_, idx) => idx !== pIdx))}
                                            title={`Remove phase "${phase.name}"`}
                                            confirmTitle="Tap the tick to remove this phase"
                                            className="h-7 w-7 flex items-center justify-center rounded-md text-neutral-600 hover:text-red-400 hover:bg-neutral-900 transition"
                                            confirmClassName="h-7 w-7 flex items-center justify-center rounded-md bg-red-600 text-white transition"
                                            iconSize={13}
                                          />
                                        </div>
                                        {(phase.subtasks || []).map((st, sIdx) => stepRow(
                                          st,
                                          st.id || sIdx,
                                          () => updatePhaseSteps(pIdx, steps => steps.map((s, i) => (i === sIdx ? { ...s, done: !s.done } : s))),
                                          () => updatePhaseSteps(pIdx, steps => steps.filter((_, idx) => idx !== sIdx)),
                                        ))}
                                        {addStepInput(`Add a step to ${phase.name}`, step => updatePhaseSteps(pIdx, steps => [...steps, step]))}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* Obsidian-Style Live Preview Scratchpad & Notes */}
                        <Suspense fallback={<PanelFallback className="h-48" />}>
                          <ObsidianLiveEditor
                            value={current.description || ''}
                            onChange={(val) => updateCurrentTask({ description: val }, { debounce: true })}
                          />
                        </Suspense>

                      </div>

                      {/* RIGHT: INTERACTIVE REFERENCE DOCK */}
                      <div className="xl:col-span-5 min-w-0 bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-5 flex flex-col gap-5 xl:sticky xl:top-[5.5rem] xl:max-h-[calc(100vh-7.5rem)] xl:overflow-y-auto">
                        
                        {/* Reference Dock Header with "+ Add Reference" from Vault */}
                        <div className="flex items-center justify-between gap-3">
                          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                            <Paperclip size={15} className="text-neutral-500" />
                            <span>Files & references</span>
                          </h3>

                          <button 
                            onClick={() => setIsVaultPickerOpen(true)}
                            title="Attach something that's already in the Vault"
                            className="h-8 shrink-0 px-2.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-200 hover:text-white border border-neutral-800 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
                          >
                            <HardDrive size={13} />
                            <span>From Vault</span>
                          </button>
                        </div>

                        {/* Links: open in the browser; named, and kept in the Vault too */}
                        <div className="flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium text-neutral-300">Links <span className="text-neutral-600 tabular-nums">{current.links?.length || ''}</span></span>
                            {!showTaskLinkForm && (
                              <button
                                type="button"
                                onClick={() => setShowTaskLinkForm(true)}
                                className="h-8 -mr-1.5 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
                              >
                                <Plus size={13} /> Add link
                              </button>
                            )}
                          </div>

                          {showTaskLinkForm && (
                            <div className="p-3 rounded-xl border border-neutral-700 bg-black">
                              <LinkForm
                                onSubmit={async (input) => {
                                  const link = await addLinkToTask(current.id, input);
                                  if (link) setShowTaskLinkForm(false);
                                }}
                                onCancel={() => setShowTaskLinkForm(false)}
                              />
                            </div>
                          )}

                          {current.links?.length > 0 ? (
                            <div className="flex flex-col gap-1.5">
                              {current.links.map(link => (
                                <LinkRow
                                  key={link.id || link.url}
                                  link={link}
                                  onSave={(next) => updateLinkEverywhere(link.id, next)}
                                  onRemove={() => {
                                    removeLinkFromTask(current.id, link.id);
                                    toast.info(`Removed "${link.name}" from this task. It's still in the Vault.`, {
                                      action: { label: 'Undo', onClick: () => commitTask(current.id, t => ({ ...t, links: [...(t.links || []), link] })) },
                                    });
                                  }}
                                />
                              ))}
                            </div>
                          ) : !showTaskLinkForm && (
                            <button
                              type="button"
                              onClick={() => setShowTaskLinkForm(true)}
                              className="h-11 rounded-xl border border-dashed border-neutral-800 hover:border-neutral-600 text-xs text-neutral-500 hover:text-neutral-300 flex items-center justify-center gap-2 transition"
                            >
                              <Link2 size={14} /> Add a website, doc or video link
                            </button>
                          )}
                        </div>

                        {/* Normalized taskAudios list */}
                        {(() => {
                          const taskAudios = (current.audios && current.audios.length > 0)
                            ? current.audios
                            : (current.audioUrl ? [{
                                id: 'audio-legacy-' + current.id,
                                name: 'Voice Memo',
                                url: current.audioUrl,
                                duration: current.audioDuration || 1,
                                createdAt: current.createdAt || Date.now()
                              }] : []);

                          return (
                            <>
                              {/* Audio Memos in Dock (Multi-Audio Support with Unlink vs Delete) */}
                              <div className="flex flex-col gap-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[13px] font-medium text-neutral-300">Voice memos <span className="text-neutral-600 tabular-nums">{taskAudios.length || ''}</span></span>
                                  
                                  <div className="flex items-center -mr-1.5">
                                    {/* Upload Audio File(s) */}
                                    <label className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition cursor-pointer">
                                      <Upload size={13} /> Upload
                                      <input 
                                        type="file" 
                                        accept="audio/*" 
                                        multiple
                                        className="hidden"
                                        onChange={async (e) => {
                                          const fileList = e.target.files;
                                          if (fileList && fileList.length > 0) {
                                            const parsed = await readFilesAsAssets(fileList);
                                            const newItems = parsed.map((f, idx) => ({
                                              id: newId('audio-up'),
                                              name: f.name,
                                              url: f.url,
                                              duration: 0,
                                              createdAt: Date.now()
                                            }));
                                            const updatedAudios = [...taskAudios, ...newItems];
                                            updateCurrentTask({
                                              audios: updatedAudios,
                                              audioUrl: updatedAudios[0]?.url || null,
                                              audioDuration: updatedAudios[0]?.duration || 0
                                            });
                                            for (const item of newItems) {
                                              await registerAssetToVault(item, current.title);
                                            }
                                          }
                                          e.target.value = '';
                                        }}
                                      />
                                    </label>

                                    {/* Record Live Audio */}
                                    <button 
                                      onClick={() => {
                                        if (isRecording) return;
                                        // The finished memo is attached to this task (not the capture box)
                                        recordTargetRef.current = current.id;
                                        startRecording();
                                      }}
                                      disabled={isRecording}
                                      className="h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition disabled:opacity-40 disabled:cursor-default"
                                    >
                                      <Mic size={13} /> Record
                                    </button>
                                  </div>
                                </div>

                                {isRecording && recordTargetRef.current === current.id && (
                                  <div className="px-3 py-2 bg-red-500/5 border border-red-500/25 rounded-xl flex items-center justify-between gap-2 text-xs text-white">
                                    <span className="flex items-center gap-2">
                                      <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                                      Recording <span className="tabular-nums text-neutral-400">{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}</span>
                                    </span>
                                    <span className="flex items-center gap-1">
                                      <button
                                        onClick={() => {
                                          recordTargetRef.current = null;
                                          cancelRecording();
                                        }}
                                        className="h-7 px-2.5 rounded-md text-neutral-400 hover:text-white transition"
                                      >
                                        Cancel
                                      </button>
                                      <button onClick={stopRecording} className="h-7 px-3 rounded-md bg-white text-black font-semibold hover:bg-neutral-200 transition">
                                        Save
                                      </button>
                                    </span>
                                  </div>
                                )}

                                {taskAudios.length > 0 ? (
                                  <div className="space-y-2">
                                    {taskAudios.map((audio, aIdx) => (
                                      <div key={audio.id || aIdx} className="flex items-center gap-1">
                                        <AudioPlayer
                                          src={assetUrl(audio)}
                                          resolveSrc={() => ensureAssetUrl(audio)}
                                          name={audio.name || `Voice memo ${aIdx + 1}`}
                                          duration={audio.duration}
                                          className="flex-1 min-w-0 !p-2"
                                        />
                                          {/* Unlink vs Delete Buttons */}
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button 
                                              onClick={() => {
                                                // Unlink from this task (keeps in Vault)
                                                const updated = taskAudios.filter((_, idx) => idx !== aIdx);
                                                updateCurrentTask({
                                                  audios: updated,
                                                  audioUrl: updated[0]?.url || null,
                                                  audioDuration: updated[0]?.duration || 0
                                                });
                                              }}
                                              className="h-8 w-8 rounded-lg text-neutral-500 hover:text-white hover:bg-neutral-900 transition flex items-center justify-center"
                                              title="Remove from this task (stays in the Vault)"
                                              aria-label="Remove from this task"
                                            >
                                              <Link2Off size={14} />
                                            </button>
                                            <ConfirmDeleteButton
                                              onConfirm={async () => {
                                                // Delete permanently from Vault & all tasks
                                                const updated = taskAudios.filter((_, idx) => idx !== aIdx);
                                                updateCurrentTask({
                                                  audios: updated,
                                                  audioUrl: updated[0]?.url || null,
                                                  audioDuration: updated[0]?.duration || 0
                                                });
                                                const aId = audio.id;
                                                // Current task was already updated above; strip from all others
                                                commitTasks(t => {
                                                  if (t.id === current.id) return t;
                                                  const filtered = (t.audios || []).filter(a => a.id !== aId && a.url !== audio.url);
                                                  if (filtered.length !== (t.audios || []).length) {
                                                    return { ...t, audios: filtered, audioUrl: filtered[0]?.url || null, audioDuration: filtered[0]?.duration || 0 };
                                                  }
                                                  return t;
                                                });
                                                if (aId) {
                                                  await deleteVaultAssetFromDB(aId);
                                                  setVaultAssets(prev => prev.filter(v => v.id !== aId));
                                                  syncSingleVaultDelete(aId, userRef.current);
                                                }
                                              }}
                                              className="h-8 w-8 rounded-lg text-neutral-600 hover:text-red-400 hover:bg-red-500/10 transition flex items-center justify-center"
                                              confirmClassName="h-8 w-8 rounded-lg bg-red-600 text-white transition flex items-center justify-center"
                                              title="Delete permanently from the Vault"
                                              confirmTitle="Tap the tick to delete for good"
                                              iconSize={14}
                                            />
                                          </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-xs text-neutral-600">None yet.</p>
                                )}
                              </div>

                              {/* Documents & PDFs with In-App Studio Viewer & Unlink vs Delete */}
                              <div className="flex flex-col gap-2 pt-4 border-t border-neutral-800/70">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[13px] font-medium text-neutral-300">Documents <span className="text-neutral-600 tabular-nums">{current.documents?.length || ''}</span></span>
                                  <label className="-mr-1.5 h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition cursor-pointer">
                                    <Upload size={13} /> Upload
                                    <input 
                                      type="file" 
                                      accept=".pdf,.doc,.docx,.txt,.svg"
                                      multiple
                                      className="hidden"
                                      onChange={async (e) => {
                                        const fileList = e.target.files;
                                        if (fileList && fileList.length > 0) {
                                          const parsedDocs = await readFilesAsAssets(fileList);
                                          const updatedDocs = [
                                            ...(current.documents || []),
                                            ...parsedDocs
                                          ];
                                          updateCurrentTask({ documents: updatedDocs });
                                          for (const doc of parsedDocs) {
                                            await registerAssetToVault(doc, current.title);
                                          }
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>

                                {current.documents && current.documents.length > 0 ? (
                                  <div className="space-y-2">
                                    {current.documents.map((doc, idx) => (
                                      <div 
                                        key={idx} 
                                        className="p-2.5 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-lg flex items-center justify-between text-xs transition group"
                                      >
                                        <div 
                                          onClick={() => openInStudio(doc)}
                                          className="flex items-center gap-2 min-w-0 cursor-pointer flex-1"
                                          title="Click to view in Studio"
                                        >
                                          <Paperclip size={13} className="text-neutral-400 shrink-0 group-hover:text-white" />
                                          <span className="truncate text-white font-medium group-hover:underline">{doc.name}</span>
                                          {doc.size && <span className="text-[10px] text-neutral-500 font-mono shrink-0">({doc.size})</span>}
                                        </div>

                                        {/* Unlink vs Delete Buttons */}
                                        <div className="flex items-center gap-1 shrink-0 ml-2">
                                          <button 
                                            onClick={() => {
                                              // Unlink from this task (keeps in Vault)
                                              const updatedDocs = current.documents.filter((_, dIdx) => dIdx !== idx);
                                              updateCurrentTask({ documents: updatedDocs });
                                            }}
                                            className="p-1 rounded text-neutral-400 hover:text-white hover:bg-neutral-900 transition flex items-center gap-1 text-[11px]"
                                            title="Unlink from task (keeps in Vault)"
                                          >
                                            <Link2Off size={13} />
                                            <span className="hidden sm:inline">Unlink</span>
                                          </button>
                                          <ConfirmDeleteButton 
                                            onConfirm={async () => {
                                              // Delete permanently from Vault & all tasks
                                              const updatedDocs = current.documents.filter((_, dIdx) => dIdx !== idx);
                                              updateCurrentTask({ documents: updatedDocs });
                                              const docId = doc.id;
                                              // Current task was already updated above; strip from all others
                                              commitTasks(t => {
                                                if (t.id === current.id) return t;
                                                const filtered = (t.documents || []).filter(d => (docId ? d.id !== docId : d.name !== doc.name));
                                                return filtered.length !== (t.documents || []).length ? { ...t, documents: filtered } : t;
                                              });
                                              if (docId) {
                                                await deleteVaultAssetFromDB(docId);
                                                setVaultAssets(prev => prev.filter(v => v.id !== docId));
                                                syncSingleVaultDelete(docId, userRef.current);
                                              }
                                            }}
                                            className="p-1 rounded text-neutral-500 hover:text-red-400 hover:bg-red-500/10 transition"
                                            confirmClassName="p-1 rounded bg-red-600 text-white animate-pulse transition"
                                            title="Delete permanently from Vault"
                                            confirmTitle="Click tick to confirm deletion"
                                            iconSize={13}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-xs text-neutral-600">None yet. You can also drop or paste files here.</p>
                                )}
                              </div>

                              {/* Images & Photos in Dock with Studio Viewer & Unlink vs Delete */}
                              <div className="flex flex-col gap-2 pt-4 border-t border-neutral-800/70">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[13px] font-medium text-neutral-300">Images <span className="text-neutral-600 tabular-nums">{current.images?.length || ''}</span></span>
                                  <label className="-mr-1.5 h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900 transition cursor-pointer">
                                    <Upload size={13} /> Upload
                                    <input 
                                      type="file" 
                                      accept="image/*,.svg"
                                      multiple
                                      className="hidden"
                                      onChange={async (e) => {
                                        const fileList = e.target.files;
                                        if (fileList && fileList.length > 0) {
                                          const parsedImages = await readFilesAsAssets(fileList);
                                          const updatedImages = [
                                            ...(current.images || []),
                                            ...parsedImages
                                          ];
                                          updateCurrentTask({ images: updatedImages });
                                          for (const img of parsedImages) {
                                            await registerAssetToVault(img, current.title);
                                          }
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>

                                {current.images && current.images.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-2">
                                    {current.images.map((img, idx) => (
                                      <div key={idx} className="relative group rounded-xl overflow-hidden border border-neutral-800 hover:border-neutral-600 bg-neutral-950">
                                        {assetUrl(img) ? (
                                          <img
                                            src={assetUrl(img)}
                                            alt={img.name}
                                            loading="lazy"
                                            onClick={() => openInStudio({ ...img, type: 'image' })}
                                            className="h-28 w-full object-cover cursor-pointer transition group-hover:scale-105 duration-200"
                                          />
                                        ) : (
                                          <CloudFilePlaceholder name={img.name} onOpen={() => openInStudio({ ...img, type: 'image' })} className="h-28 w-full rounded-none border-0" />
                                        )}
                                        
                                        {/* Hover Overlay with Studio View, Unlink, and Delete */}
                                        <div className="absolute inset-x-0 bottom-0 sm:inset-0 bg-gradient-to-t from-black/85 to-transparent sm:bg-none sm:bg-black/70 sm:opacity-0 sm:group-hover:opacity-100 transition flex items-end sm:items-center justify-end sm:justify-center gap-2 p-1.5 sm:p-1">
                                          <button
                                            onClick={() => openInStudio({ ...img, type: 'image' })}
                                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-white"
                                            title="View in Studio"
                                          >
                                            <Eye size={13} />
                                          </button>
                                          <button
                                            onClick={() => {
                                              // Unlink from this task (keeps in Vault)
                                              const updatedImages = current.images.filter((_, iIdx) => iIdx !== idx);
                                              updateCurrentTask({ images: updatedImages });
                                            }}
                                            className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white"
                                            title="Unlink from task (keeps in Vault)"
                                          >
                                            <Link2Off size={13} />
                                          </button>
                                          <ConfirmDeleteButton
                                            onConfirm={async () => {
                                              // Delete permanently from Vault & all tasks
                                              const updatedImages = current.images.filter((_, iIdx) => iIdx !== idx);
                                              updateCurrentTask({ images: updatedImages });
                                              const imgId = img.id;
                                              // Current task was already updated above; strip from all others
                                              commitTasks(t => {
                                                if (t.id === current.id) return t;
                                                const filtered = (t.images || []).filter(item => (imgId ? item.id !== imgId : item.url !== img.url));
                                                return filtered.length !== (t.images || []).length ? { ...t, images: filtered } : t;
                                              });
                                              if (imgId) {
                                                await deleteVaultAssetFromDB(imgId);
                                                setVaultAssets(prev => prev.filter(v => v.id !== imgId));
                                                syncSingleVaultDelete(imgId, userRef.current);
                                              }
                                            }}
                                            className="p-1.5 rounded-lg bg-red-950/80 hover:bg-red-900 text-red-300 transition"
                                            confirmClassName="p-1.5 rounded-lg bg-red-600 text-white animate-pulse transition"
                                            title="Delete permanently from Vault"
                                            confirmTitle="Click tick to confirm deletion"
                                            iconSize={13}
                                          />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <p className="text-xs text-neutral-600">None yet. Paste a screenshot with Ctrl+V.</p>
                                )}
                              </div>
                            </>
                          );
                        })()}

                        {/* Video link */}
                        <div className="flex flex-col gap-2 pt-4 border-t border-neutral-800/70">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-medium text-neutral-300">Video</span>
                            {current.videoLink && (
                              <button
                                onClick={() => updateCurrentTask({ videoLink: '' })}
                                className="-mr-1.5 h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium text-neutral-500 hover:text-red-400 hover:bg-neutral-900 transition"
                              >
                                <X size={13} /> Remove
                              </button>
                            )}
                          </div>

                          {current.videoLink && getYouTubeId(current.videoLink) && (
                            <YouTubeEmbed videoId={getYouTubeId(current.videoLink)} title={current.title} />
                          )}

                          {current.videoLink && !getYouTubeId(current.videoLink) && (
                            safeHref(current.videoLink) ? (
                              <a
                                href={safeHref(current.videoLink)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-sky-300 hover:underline truncate"
                              >
                                {current.videoLink}
                              </a>
                            ) : (
                              <span className="text-xs text-neutral-400 truncate">{current.videoLink}</span>
                            )
                          )}

                          {!current.videoLink && (
                            <input
                              key={`video-${current.id}`}
                              type="url"
                              inputMode="url"
                              placeholder="Paste a YouTube or Loom link, then press Enter"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                                  updateCurrentTask({ videoLink: e.currentTarget.value.trim() });
                                }
                              }}
                              onBlur={(e) => {
                                if (e.currentTarget.value.trim()) updateCurrentTask({ videoLink: e.currentTarget.value.trim() });
                              }}
                              className="w-full h-9 bg-transparent text-[13px] text-white placeholder-neutral-600 px-3 rounded-lg border border-dashed border-neutral-800 hover:border-neutral-700 focus:border-neutral-500 focus:border-solid focus:outline-none transition"
                            />
                          )}
                        </div>

                      </div>

                    </div>
                  );
                })()
              ) : (
                <div className="hidden lg:flex flex-1 min-w-0 self-stretch min-h-[60vh] flex-col items-center justify-center text-neutral-500 gap-2 border border-dashed border-neutral-800 rounded-2xl p-16 text-center">
                  {!isWorkstationSidebarOpen && (
                    <button
                      onClick={() => setIsWorkstationSidebarOpen(true)}
                      className="mb-2 h-9 px-3 inline-flex items-center gap-2 rounded-lg border border-neutral-800 text-sm text-neutral-300 hover:text-white hover:border-neutral-600 transition"
                    >
                      <PanelLeftOpen size={16} /> Show task list
                    </button>
                  )}
                  <ListTodo size={32} className="text-neutral-700 mb-1" />
                  <p className="text-base font-semibold text-white">Pick a task to work on</p>
                  <p className="text-sm text-neutral-500 max-w-sm">Its steps, notes and files open here.</p>
                </div>
              )}

            </div>
          </div>
        )}

        {/* ═══════════ TAB: PROJECTS & AREAS ═══════════ */}
        {activeTab === 'projects' && (
          <Suspense fallback={<PanelFallback className="h-96" />}>
            <ProjectsView
              tasks={tasks}
              onOpenTask={(id) => {
                setSelectedTaskId(id);
                setActiveTab('workstation');
                window.scrollTo({ top: 0 });
              }}
            />
          </Suspense>
        )}

        {/* ═══════════ TAB 3: VAULT VIEW ═══════════ */}
        {activeTab === 'vault' && (
          <Suspense fallback={<PanelFallback className="h-96" />}>
          <div className="flex flex-col gap-4 sm:gap-5">

            {/* Vault Header */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-2xl font-bold text-white tracking-tight">Vault</h2>
                <span className="text-sm text-neutral-500 tabular-nums">
                  {allVaultUnified.length} file{allVaultUnified.length === 1 ? '' : 's'}
                </span>
              </div>

              {/* Header Actions */}
              <div className="flex items-center gap-2">
                {/* Direct Upload to Vault */}
                <input
                  ref={vaultDirectUploadInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleDirectVaultUpload(e.target.files);
                    e.target.value = '';
                  }}
                />
                {/* Direct Audio Recording to Vault */}
                {isVaultRecording ? (
                  <button
                    onClick={stopVaultAudioRecord}
                    className="h-9 px-3.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-[13px] font-semibold transition flex items-center gap-2"
                  >
                    <Square size={12} className="fill-white" />
                    <span className="tabular-nums">Stop · {Math.floor(vaultRecordSeconds / 60)}:{String(vaultRecordSeconds % 60).padStart(2, '0')}</span>
                  </button>
                ) : (
                  <button
                    onClick={startVaultAudioRecord}
                    className="h-9 px-3 border border-neutral-800 hover:border-neutral-600 hover:bg-neutral-900 rounded-xl text-[13px] font-medium text-neutral-200 hover:text-white transition flex items-center gap-2"
                    title="Record a voice memo straight into the Vault"
                  >
                    <Mic size={15} />
                    <span>Record</span>
                  </button>
                )}
                <button
                  onClick={() => setVaultLinkDialog({ mode: 'add' })}
                  className="h-9 px-3 border border-neutral-800 hover:border-neutral-600 hover:bg-neutral-900 rounded-xl text-[13px] font-medium text-neutral-200 hover:text-white transition flex items-center gap-2"
                  title="Save a web link in the Vault"
                >
                  <Link2 size={15} />
                  <span>Link</span>
                </button>
                <button
                  onClick={() => vaultDirectUploadInputRef.current?.click()}
                  className="h-9 px-3.5 bg-white hover:bg-neutral-200 rounded-xl text-[13px] font-semibold text-black transition flex items-center gap-2"
                  title="Upload documents, images or other files into the Vault (or drop them anywhere)"
                >
                  <Upload size={15} />
                  <span>Upload</span>
                </button>
              </div>
            </div>

            {/* Category filters: one scrollable row on phones */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
              {[
                { key: 'all', label: 'All', count: allVaultUnified.length, icon: HardDrive },
                { key: 'documents', label: 'Documents', count: allVaultDocs.length, icon: FileText },
                { key: 'audio', label: 'Voice memos', count: allVaultAudios.length, icon: Volume2 },
                { key: 'images', label: 'Images', count: allVaultImages.length, icon: ImageIcon },
                { key: 'videos', label: 'Videos', count: allVaultVideos.length, icon: Video },
                { key: 'links', label: 'Links', count: allVaultLinks.length, icon: Link2 },
                ...(unlinkedVaultCount > 0 ? [{ key: 'unlinked', label: 'Not in any task', count: unlinkedVaultCount, icon: Link2Off, warn: true }] : []),
              ].map(({ key, label, count, icon: Icon, warn }) => {
                const on = vaultCategoryFilter === key;
                return (
                  <button
                    key={key}
                    onClick={() => setVaultCategoryFilter(key)}
                    aria-pressed={on}
                    className={`h-9 shrink-0 inline-flex items-center gap-2 px-3 rounded-full border text-[13px] font-medium transition ${
                      on
                        ? (warn ? 'bg-amber-400 text-black border-amber-400' : 'bg-white text-black border-white')
                        : (warn ? 'border-amber-500/30 text-amber-300 hover:bg-amber-500/10' : 'border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-600')
                    }`}
                  >
                    <Icon size={14} />
                    <span>{label}</span>
                    <span className={`tabular-nums text-xs ${on ? 'opacity-60' : 'text-neutral-500'}`}>{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Search, sort, view */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
                <input
                  type="text"
                  value={vaultSearchQuery}
                  onChange={(e) => setVaultSearchQuery(e.target.value)}
                  placeholder="Search by file or task name"
                  className="w-full h-10 bg-neutral-950 border border-neutral-800 rounded-xl pl-9 pr-9 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-neutral-500 transition"
                />
                {vaultSearchQuery && (
                  <button
                    onClick={() => setVaultSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 flex items-center justify-center rounded-md text-neutral-500 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <select
                value={vaultSortBy}
                onChange={(e) => setVaultSortBy(e.target.value)}
                aria-label="Sort"
                className="h-10 shrink-0 bg-neutral-950 border border-neutral-800 rounded-xl px-2.5 text-[13px] text-neutral-300 focus:outline-none focus:border-neutral-500 cursor-pointer [color-scheme:dark]"
              >
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="name">Name</option>
              </select>

              <div className="hidden sm:flex h-10 shrink-0 items-center bg-neutral-950 border border-neutral-800 rounded-xl p-1">
                <button
                  onClick={() => setVaultViewMode('grid')}
                  aria-label="Grid view"
                  aria-pressed={vaultViewMode === 'grid'}
                  className={`h-full px-2 rounded-lg transition ${vaultViewMode === 'grid' ? 'bg-neutral-800 text-white' : 'text-neutral-500 hover:text-white'}`}
                >
                  <LayoutGrid size={15} />
                </button>
                <button
                  onClick={() => setVaultViewMode('list')}
                  aria-label="List view"
                  aria-pressed={vaultViewMode === 'list'}
                  className={`h-full px-2 rounded-lg transition ${vaultViewMode === 'list' ? 'bg-neutral-800 text-white' : 'text-neutral-500 hover:text-white'}`}
                >
                  <List size={15} />
                </button>
              </div>
            </div>

            {vaultCategoryFilter === 'unlinked' && unlinkedVaultCount > 0 && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-amber-500/20 bg-amber-500/5 text-xs text-amber-200/90">
                <span>These files aren't attached to any task. Link them to a task, or remove them to free up space.</span>
                <ConfirmDeleteButton
                  onConfirm={handlePurgeUnlinkedAssets}
                  title="Permanently remove all of these files"
                  confirmTitle="Tap again to remove them all for good"
                  confirmText="Remove all?"
                  defaultText="Remove all"
                  showText={true}
                  className="h-8 shrink-0 px-3 rounded-lg border border-amber-500/30 text-amber-200 hover:bg-red-500/15 hover:text-red-300 hover:border-red-500/40 text-xs font-medium transition flex items-center"
                  confirmClassName="h-8 shrink-0 px-3 rounded-lg bg-red-600 text-white border border-red-500 text-xs font-semibold transition flex items-center"
                  iconSize={13}
                />
              </div>
            )}

            {/* Asset Items Display */}
            {filteredAndSortedVaultItems.length > 0 ? (
              vaultViewMode === 'grid' ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                  {filteredAndSortedVaultItems.map((item, idx) => (
                    <VaultAssetCard 
                      key={item.id || item.url || idx}
                      item={item}
                      onPreview={() => openInStudio(item)}
                      onDelete={() => handleDeleteVaultAsset(item, item.category)}
                      onLinkToTask={() => setLinkingAsset(item)}
                      onEdit={item.category === 'link' ? () => setVaultLinkDialog({ mode: 'edit', item }) : undefined}
                      onJumpToTask={handleJumpToTask}
                    />
                  ))}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredAndSortedVaultItems.map((item, idx) => (
                    <VaultAssetRow 
                      key={item.id || item.url || idx}
                      item={item}
                      onPreview={() => openInStudio(item)}
                      onDelete={() => handleDeleteVaultAsset(item, item.category)}
                      onLinkToTask={() => setLinkingAsset(item)}
                      onEdit={item.category === 'link' ? () => setVaultLinkDialog({ mode: 'edit', item }) : undefined}
                      onJumpToTask={handleJumpToTask}
                    />
                  ))}
                </div>
              )
            ) : (
              <div className="border border-dashed border-neutral-800 rounded-2xl px-6 py-14 flex flex-col items-center justify-center text-center gap-2">
                <HardDrive size={30} className="text-neutral-700 mb-1" />
                <h4 className="font-semibold text-white text-base">
                  {vaultSearchQuery ? 'Nothing matches' : vaultCategoryFilter === 'all' ? 'Your Vault is empty' : 'Nothing here yet'}
                </h4>
                <p className="text-sm text-neutral-500 max-w-sm">
                  {vaultSearchQuery 
                    ? `No assets match your search "${vaultSearchQuery}". Try clearing the search query.`
                    : vaultCategoryFilter === 'unlinked'
                    ? "All vault assets are currently linked to active tasks!"
                    : "Files you attach to tasks are kept here. You can also upload, record, or drop files anywhere on this page."}
                </p>
                {vaultSearchQuery && (
                  <button 
                    onClick={() => setVaultSearchQuery('')}
                    className="px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded-lg text-xs text-white hover:bg-neutral-800 transition"
                  >
                    Clear Search
                  </button>
                )}
              </div>
            )}

          </div>
          </Suspense>
        )}

      </main>

      {/* ────────────────── LIGHTBOX IMAGE MODAL ────────────────── */}
      {lightboxImageUrl && (
        <div 
          onClick={() => setLightboxImageUrl(null)}
          className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <div className="relative max-w-4xl max-h-[90vh]">
            <img src={lightboxImageUrl} alt="Full view" className="max-w-full max-h-[90vh] object-contain rounded-xl border border-neutral-800 shadow-2xl" />
            <button 
              onClick={() => setLightboxImageUrl(null)}
              className="absolute -top-3 -right-3 p-1.5 bg-white text-black rounded-full hover:bg-neutral-200"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ────────────────── DESKTOP-GRADE DYNAMIC FLOATING STUDIO WINDOW ────────────────── */}
      {(studioItem || viewerDoc) && (
        <Suspense fallback={null}>
          <FloatingStudioWindow
            item={studioItem || viewerDoc}
            onClose={() => {
              setStudioItem(null);
              setViewerDoc(null);
            }}
          />
        </Suspense>
      )}

      {/* ────────────────── VAULT REFERENCE PICKER MODAL ────────────────── */}
      {isVaultPickerOpen && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setIsVaultPickerOpen(false)}
        >
          <div
            ref={vaultPickerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Add reference from Vault"
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">Attach from the Vault</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Pick a file or recording to attach to this task.</p>
              </div>
              <button 
                onClick={() => setIsVaultPickerOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Vault items list */}
            <div className="flex-1 overflow-y-auto space-y-4 max-h-[460px] pr-1">
              
              {/* Links in Vault */}
              {allVaultLinks.length > 0 && (
                <div className="pb-2 border-b border-neutral-900">
                  <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Links ({allVaultLinks.length})</span>
                  <div className="space-y-1.5">
                    {allVaultLinks.map((link, idx) => {
                      const attached = (tasks.find(t => t.id === selectedTaskId)?.links || []).some(l => l.id === link.id || l.url === link.url);
                      return (
                        <button
                          key={link.id || idx}
                          disabled={attached}
                          onClick={() => {
                            if (selectedTaskId) handleLinkAssetToTask(link, selectedTaskId);
                            setIsVaultPickerOpen(false);
                          }}
                          className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group disabled:opacity-50 disabled:hover:border-neutral-800 disabled:cursor-default"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <LinkFavicon url={link.url} size={14} />
                            <span className="font-medium text-white truncate">{link.name || linkHost(link.url)}</span>
                            <span className="text-[10px] text-neutral-500 truncate">{linkHost(link.url)}</span>
                          </div>
                          <span className="text-xs text-neutral-400 group-hover:text-white font-medium shrink-0 ml-2 transition">{attached ? 'Attached' : 'Attach'}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Documents in Vault */}
              <div>
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Documents & PDFs ({allVaultDocs.length})</span>
                <div className="space-y-1.5">
                  {allVaultDocs.map((doc, idx) => (
                    <button
                      key={doc.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          commitTask(selectedTaskId, t => ({
                            ...t,
                            documents: [...(t.documents || []), doc],
                            lastInteractedAt: Date.now()
                          }));
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip size={13} className="text-neutral-400 group-hover:text-white shrink-0" />
                        <span className="font-medium text-white truncate">{doc.name}</span>
                        {doc.sourceTask && <span className="text-[10px] text-neutral-500 truncate">from {doc.sourceTask}</span>}
                      </div>
                      <span className="text-xs text-neutral-400 group-hover:text-white font-medium shrink-0 ml-2 transition">Attach</span>
                    </button>
                  ))}

                  {allVaultDocs.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No documents in vault</p>
                  )}
                </div>
              </div>

              {/* Images in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Images & Photos ({allVaultImages.length})</span>
                <div className="grid grid-cols-3 gap-2">
                  {allVaultImages.map((img, idx) => (
                    <div 
                      key={img.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          commitTask(selectedTaskId, t => ({
                            ...t,
                            images: [...(t.images || []), img],
                            lastInteractedAt: Date.now()
                          }));
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="relative group cursor-pointer border border-neutral-800 hover:border-neutral-600 rounded-lg overflow-hidden h-20"
                    >
                      {assetUrl(img)
                        ? <img src={assetUrl(img)} alt="" loading="lazy" className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center text-[10px] text-neutral-500 bg-neutral-900">In Drive</div>}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-semibold text-white transition">
                        Attach
                      </div>
                    </div>
                  ))}

                  {allVaultImages.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1 col-span-3">No images in vault</p>
                  )}
                </div>
              </div>

              {/* Audio Memos in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Voice Memos ({allVaultAudios.length})</span>
                <div className="space-y-1.5">
                  {allVaultAudios.map((aud, idx) => (
                    <button
                      key={aud.id || idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasksRef.current.find(t => t.id === selectedTaskId);
                          if (current) {
                            const curAudios = (current.audios && current.audios.length > 0)
                              ? current.audios
                              : (current.audioUrl ? [{ id: 'audio-legacy-' + current.id, name: 'Voice Memo', url: current.audioUrl, duration: current.audioDuration || 1, createdAt: current.createdAt || Date.now() }] : []);
                            const updatedAudios = [
                              ...curAudios,
                              {
                                id: aud.id || newId('audio-vault'),
                                name: aud.name || `Memo from ${aud.sourceTask || 'Vault'}`,
                                url: aud.url,
                                duration: aud.duration || 1,
                                createdAt: Date.now()
                              }
                            ];
                            const updated = { 
                              ...current, 
                              audios: updatedAudios,
                              audioUrl: updatedAudios[0]?.url || null,
                              audioDuration: updatedAudios[0]?.duration || 0,
                              lastInteractedAt: Date.now() 
                            };
                            commitTask(current.id, () => updated);
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Volume2 size={13} className="text-neutral-400 group-hover:text-white shrink-0" />
                        <span className="font-medium text-white truncate">{aud.name || 'Voice Memo'} {aud.duration > 0 ? `(${aud.duration}s)` : ''}</span>
                        {aud.sourceTask && <span className="text-[10px] text-neutral-500 truncate">from {aud.sourceTask}</span>}
                      </div>
                      <span className="text-xs text-neutral-400 group-hover:text-white font-medium shrink-0 ml-2 transition">Attach</span>
                    </button>
                  ))}

                  {allVaultAudios.length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No audio recordings in vault</p>
                  )}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ────────────────── LINK VAULT ASSET TO TASK MODAL ────────────────── */}
      {linkingAsset && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setLinkingAsset(null)}
        >
          <div
            ref={linkDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Link asset to task"
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">Link Asset to Task</h3>
                <p className="text-xs text-neutral-400 mt-0.5 truncate max-w-sm">
                  Attach <strong className="text-white">"{linkingAsset.name || 'this asset'}"</strong> to an existing task
                </p>
              </div>
              <button 
                onClick={() => setLinkingAsset(null)}
                className="p-1.5 text-neutral-400 hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            {/* Task Search */}
            <div className="relative">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" />
              <input 
                type="text"
                value={linkingTaskSearch}
                onChange={(e) => setLinkingTaskSearch(e.target.value)}
                placeholder="Search tasks..."
                className="w-full bg-black border border-neutral-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-white"
              />
            </div>

            {/* Tasks list */}
            <div className="flex-1 overflow-y-auto space-y-2 max-h-[380px] pr-1">
              {tasks
                .filter(t => !linkingTaskSearch.trim() || t.title.toLowerCase().includes(linkingTaskSearch.toLowerCase()))
                .map(t => {
                  const isAlreadyLinked = (linkingAsset.linkedTasks || []).some(lt => lt.id === t.id);
                  return (
                    <div
                      key={t.id}
                      className="p-3 bg-black border border-neutral-800 hover:border-neutral-700 rounded-xl flex items-center justify-between text-xs transition"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-semibold text-white truncate">{t.title}</div>
                        <div className="text-[10px] text-neutral-500 flex items-center gap-1.5 mt-0.5">
                          <span>{t.subtasks?.length || 0} subtasks</span>
                          <span>•</span>
                          <span>{t.documents?.length || 0} docs</span>
                          <span>•</span>
                          <span>{t.images?.length || 0} images</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleLinkAssetToTask(linkingAsset, t.id)}
                        disabled={isAlreadyLinked}
                        className={`px-3 py-1.5 rounded-lg font-semibold text-xs transition shrink-0 ${
                          isAlreadyLinked 
                            ? 'bg-neutral-900 text-neutral-500 cursor-not-allowed'
                            : 'bg-white text-black hover:bg-neutral-200'
                        }`}
                      >
                        {isAlreadyLinked ? 'Already attached' : 'Attach'}
                      </button>
                    </div>
                  );
                })}

              {tasks.length === 0 && (
                <p className="text-center text-xs text-neutral-500 py-6">No tasks available</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────── CLOUD SETUP & SYNC INFO MODAL ────────────────── */}
      {isConfigModalOpen && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setIsConfigModalOpen(false)}
        >
          <div
            ref={configDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Cloud sync setup"
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-lg flex flex-col overflow-hidden shadow-2xl p-6 gap-5"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-neutral-900 border border-neutral-800 text-white">
                  <Cloud size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Cloud Sync & Backup Ready</h3>
                  <p className="text-xs text-neutral-400 mt-0.5">Zero-cost multi-device sync for laptop & phone</p>
                </div>
              </div>
              <button 
                onClick={() => setIsConfigModalOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-900 transition"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3.5 text-xs text-neutral-300 leading-relaxed">
              <div className="p-3 bg-neutral-900/60 border border-neutral-800/80 rounded-xl flex items-start gap-2.5">
                <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center shrink-0 text-[11px]">✓</span>
                <div>
                  <span className="font-semibold text-white">Offline Mode Active: </span>
                  Your tasks, checklists, and vault items are securely saved locally in browser IndexedDB right now.
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-white text-xs">To activate Google Sign-In & cross-device sync:</p>
                <ol className="list-decimal pl-4 space-y-1.5 text-neutral-400">
                  <li>Deploy repository to <strong className="text-neutral-200">Vercel</strong> (or create <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">.env</code> locally).</li>
                  <li>In your Supabase project SQL Editor, run <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">supabase-schema.sql</code>.</li>
                  <li>Set <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">VITE_SUPABASE_URL</code> and <code className="text-neutral-200 bg-neutral-900 px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code>.</li>
                </ol>
              </div>

              <div className="p-3 bg-neutral-900/40 border border-neutral-800 rounded-xl text-neutral-400 text-[11px]">
                <strong className="text-neutral-200">Bring-Your-Own-Storage (Path A): </strong>
                Large media files (PDFs, voice memos, photos) are stored privately in your personal Google Drive AppData (15 GB free tier) without consuming Supabase limits.
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                onClick={() => setIsConfigModalOpen(false)}
                className="px-4 py-2 bg-white text-black hover:bg-neutral-200 font-bold text-xs rounded-xl transition shadow"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Mobile bottom tab bar ── */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-50 bg-black/95 backdrop-blur border-t border-neutral-800 pb-[env(safe-area-inset-bottom)]"
        aria-label="Sections"
      >
        <div className="grid grid-cols-4">
          {[
            { id: 'feed', label: 'Feed', icon: ListTodo },
            { id: 'workstation', label: 'Workstation', icon: LayoutGrid },
            { id: 'projects', label: 'Projects', icon: FolderKanban },
            { id: 'vault', label: 'Vault', icon: HardDrive },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition ${
                activeTab === id ? 'text-white' : 'text-neutral-500'
              }`}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={activeTab === id ? 2.4 : 1.8} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {/* ── Delete everything everywhere (typed confirmation) ── */}
      {isDeleteEverythingOpen && (
        <div
          className="fixed inset-0 z-[140] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => !isDeletingEverything && setIsDeleteEverythingOpen(false)}
        >
          <div
            ref={deleteDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-everything-title"
            className="w-full sm:max-w-md bg-neutral-950 border border-red-900/60 rounded-t-2xl sm:rounded-2xl shadow-2xl p-5 flex flex-col gap-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 id="delete-everything-title" className="font-bold text-white text-base">Delete everything everywhere?</h3>
              <p className="text-sm text-neutral-400 mt-2 leading-relaxed">
                This permanently deletes all your tasks and Vault files from your account, removes every file Manager stored in your
                Google Drive, and clears every signed-in device. <strong className="text-red-300">It can't be undone.</strong>
              </p>
              <p className="text-xs text-neutral-500 mt-2">Tip: export a backup from Settings first if you might want anything back.</p>
            </div>
            <label className="flex flex-col gap-1.5 text-xs text-neutral-400">
              Type <span className="font-mono text-white">DELETE</span> to confirm
              <input
                autoFocus
                value={deleteEverythingText}
                onChange={(e) => setDeleteEverythingText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleDeleteEverything()}
                className="bg-black text-sm text-white px-3 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-red-500 font-mono"
                autoComplete="off"
                autoCapitalize="characters"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setIsDeleteEverythingOpen(false)}
                disabled={isDeletingEverything}
                className="px-4 py-2 rounded-xl text-sm text-neutral-300 hover:text-white hover:bg-neutral-900 transition disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteEverything}
                disabled={deleteEverythingText.trim().toUpperCase() !== 'DELETE' || isDeletingEverything}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-500 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isDeletingEverything ? 'Deleting…' : 'Delete everything'}
              </button>
            </div>
          </div>
        </div>
      )}

      <MicHelpDialog problem={micProblem} onClose={closeMicHelp} />

      <LinkDialog
        open={Boolean(vaultLinkDialog)}
        title={vaultLinkDialog?.mode === 'edit' ? 'Edit link' : 'Save a link in the Vault'}
        initial={vaultLinkDialog?.mode === 'edit' ? vaultLinkDialog.item : undefined}
        submitLabel={vaultLinkDialog?.mode === 'edit' ? 'Save' : 'Save link'}
        onClose={closeVaultLinkDialog}
        onSubmit={async (input) => {
          if (vaultLinkDialog?.mode === 'edit') {
            const item = vaultLinkDialog.item;
            const inVault = vaultAssetsRef.current.some(v => v.id === item.id);
            await updateLinkEverywhere(item.id, input);
            // A link that was only on a task becomes a Vault entry when edited here
            const saved = !inVault && makeLink({ ...input, id: item.id }, () => item.id);
            if (saved) await registerAssetToVault(linkToVaultAsset({ ...saved, createdAt: item.createdAt || saved.createdAt }), item.sourceTask || '');
            closeVaultLinkDialog();
          } else if (await addLinkToVault(input)) {
            closeVaultLinkDialog();
            toast.success('Link saved in the Vault.');
          }
        }}
      />

      {/* ── Keyboard shortcuts help ── */}
      {showShortcuts && (
        <div className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={() => setShowShortcuts(false)}>
          <div
            ref={shortcutsRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="shortcuts-title"
            tabIndex={-1}
            className="w-full max-w-sm bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-5 flex flex-col gap-3 outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 id="shortcuts-title" className="font-bold text-white text-sm">Keyboard shortcuts</h3>
              <button onClick={() => setShowShortcuts(false)} className="p-1.5 text-neutral-400 hover:text-white" aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
              {[
                ['Ctrl K / N', 'New task (focus capture)'],
                ['J / K', 'Next / previous card'],
                ['X', 'Complete'],
                ['S', 'Snooze'],
                ['P', 'Pin / unpin'],
                ['D', 'Demote'],
                ['E / Enter', 'Open in Workstation'],
                ['Esc', 'Close popup / clear selection'],
                ['?', 'Show this list'],
              ].map(([keys, label]) => (
                <React.Fragment key={keys}>
                  <dt><kbd className="font-mono text-[11px] text-white bg-neutral-900 border border-neutral-700 rounded px-1.5 py-0.5 whitespace-nowrap">{keys}</kbd></dt>
                  <dd className="text-neutral-300 self-center">{label}</dd>
                </React.Fragment>
              ))}
            </dl>
          </div>
        </div>
      )}

      {/* ── Snooze picker ── */}
      {snoozeMenu && tasks.some(t => t.id === snoozeMenu.taskId) && (
        <SnoozeMenu
          anchorEl={snoozeMenu.anchorEl}
          onSnooze={(until) => handleSnooze(snoozeMenu.taskId, until)}
          onClose={() => setSnoozeMenu(null)}
        />
      )}

      {/* ── Drop-anywhere overlay ── */}
      {isDraggingFiles && (
        <div className="fixed inset-0 z-[150] bg-black/70 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none">
          <div className="border-2 border-dashed border-neutral-500 rounded-3xl px-10 py-12 text-center bg-neutral-950/80">
            <Upload size={28} className="mx-auto text-white mb-3" />
            <p className="text-white font-semibold">
              {activeTab === 'vault'
                ? 'Drop to add to the Vault'
                : activeTab === 'workstation' && tasks.some(t => t.id === selectedTaskId)
                  ? `Drop to attach to "${tasks.find(t => t.id === selectedTaskId)?.title}"`
                  : 'Drop to attach to a new task'}
            </p>
            <p className="text-xs text-neutral-400 mt-1">Images, PDFs, documents, audio</p>
          </div>
        </div>
      )}

      {/* ── Merge picker ── */}
      {mergeSourceId && (() => {
        const source = tasks.find(t => t.id === mergeSourceId);
        const q = mergeSearch.trim().toLowerCase();
        const candidates = tasks
          .filter(t => t.id !== mergeSourceId && !t.completed)
          .filter(t => !q || t.title.toLowerCase().includes(q))
          .sort((a, b) => (b.lastInteractedAt || 0) - (a.lastInteractedAt || 0));
        return (
          <div
            className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
            onClick={() => setMergeSourceId(null)}
          >
            <div
              ref={mergeDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Merge into another task"
              className="w-full sm:max-w-md bg-neutral-950 border border-neutral-800 rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 flex flex-col gap-3 max-h-[80vh] pb-[max(1rem,env(safe-area-inset-bottom))]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-bold text-white text-sm flex items-center gap-2"><GitMerge size={15} /> Merge into another task</h3>
                  <p className="text-xs text-neutral-400 mt-1 truncate">
                    "{source?.title}" will be folded in: notes, steps, attachments and tags. Then it's removed.
                  </p>
                </div>
                <button onClick={() => setMergeSourceId(null)} className="p-1.5 text-neutral-400 hover:text-white shrink-0">
                  <X size={16} />
                </button>
              </div>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-3 text-neutral-500" />
                <input
                  autoFocus
                  value={mergeSearch}
                  onChange={(e) => setMergeSearch(e.target.value)}
                  placeholder="Find the task to keep..."
                  className="w-full bg-black text-sm text-white placeholder-neutral-500 pl-9 pr-3 py-2.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white"
                />
              </div>
              <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 min-h-[120px]">
                {candidates.map(t => (
                  <button
                    key={t.id}
                    onClick={() => handleMergeInto(mergeSourceId, t.id)}
                    className="text-left px-3 py-3 rounded-xl bg-black border border-neutral-800 hover:border-neutral-600 text-sm text-neutral-200 hover:text-white transition flex items-center justify-between gap-3"
                  >
                    <span className="truncate">{t.title}</span>
                    <span className="text-[11px] text-neutral-500 shrink-0">{formatTimeAgo(t.lastInteractedAt || t.createdAt)}</span>
                  </button>
                ))}
                {candidates.length === 0 && (
                  <p className="text-center text-xs text-neutral-500 py-8">No other active tasks match.</p>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <Toaster />
    </div>
  );
}
