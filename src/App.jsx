import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  Maximize2
} from 'lucide-react';
import { getAllTasksFromDB, saveTaskToDB, deleteTaskFromDB, clearAllTasksInDB } from './db.js';
import { calculateRelevanceScore, calculateTopFocusCount } from './formula.js';

export default function App() {
  const [activeTab, setActiveTab] = useState('feed'); // 'feed' | 'workstation' | 'vault'
  const [tasks, setTasks] = useState([]);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false); // Toggleable directory

  // Settings menu state
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  // Input states
  const [inputText, setInputText] = useState('');
  const [descriptionText, setDescriptionText] = useState('');
  const [subtasksDraft, setSubtasksDraft] = useState([]);
  const [newSubtaskInput, setNewSubtaskInput] = useState('');
  const [imagesDraft, setImagesDraft] = useState([]);
  const [docsDraft, setDocsDraft] = useState([]);
  const [videoLinkDraft, setVideoLinkDraft] = useState('');
  const [showAdvancedInputs, setShowAdvancedInputs] = useState(false);

  // Append mode state
  const [appendTaskId, setAppendTaskId] = useState('');
  const [showAppendPicker, setShowAppendPicker] = useState(false);

  // Audio Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioDraft, setAudioDraft] = useState(null); // { url, duration }
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingStartTimeRef = useRef(0);
  const canvasRef = useRef(null);
  const audioContextRef = useRef(null);
  const animationFrameRef = useRef(null);

  // Directory Search and Filter state
  const [directorySearch, setDirectorySearch] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState('active'); // 'all' | 'active' | 'completed'

  // Playing audio in feed
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const audioPlayerRef = useRef(null);

  // Lightbox modal for image preview
  const [lightboxImageUrl, setLightboxImageUrl] = useState(null);

  // Selected task for Workstation inspection
  const [selectedTaskId, setSelectedTaskId] = useState(null);

  // Workstation specific states
  const [isWorkstationSidebarOpen, setIsWorkstationSidebarOpen] = useState(true);
  const [isAddingPhase, setIsAddingPhase] = useState(false);
  const [newPhaseName, setNewPhaseName] = useState('');
  const [isVaultPickerOpen, setIsVaultPickerOpen] = useState(false);
  const [viewerDoc, setViewerDoc] = useState(null); // { name, url, type }

  // Hidden file inputs
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);

  // Load tasks on mount from IndexedDB
  useEffect(() => {
    async function loadData() {
      const data = await getAllTasksFromDB();
      setTasks(data);
    }
    loadData();
  }, []);

  const persistTask = async (task) => {
    await saveTaskToDB(task);
  };

  const removeTask = async (id) => {
    await deleteTaskFromDB(id);
    setTasks(prev => prev.filter(t => t.id !== id));
    if (selectedTaskId === id) setSelectedTaskId(null);
  };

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

  // Global clipboard paste for screenshots
  useEffect(() => {
    const handlePaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
              setImagesDraft(prev => [...prev, {
                id: Date.now().toString() + Math.random().toString(),
                name: `Screenshot_${new Date().toLocaleTimeString().replace(/:/g, '-')}.png`,
                url: event.target.result
              }]);
            };
            reader.readAsDataURL(file);
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  // Live Audio Visualizer
  const startAudioVisualizer = (stream) => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      audioContextRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const draw = () => {
        if (!canvasRef.current) return;
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        animationFrameRef.current = requestAnimationFrame(draw);
        analyser.getByteFrequencyData(dataArray);

        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const barWidth = (canvas.width / 16) - 2;
        let x = 1;

        for (let i = 0; i < 16; i++) {
          const val = dataArray[i * 2] || 0;
          const barHeight = Math.max(3, (val / 255) * canvas.height);
          
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.roundRect(x, canvas.height - barHeight, barWidth, barHeight, 2);
          ctx.fill();

          x += barWidth + 3;
        }
      };

      draw();
    } catch (e) {
      console.error('Audio visualizer failed', e);
    }
  };

  // Audio recording handlers
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const elapsed = Math.max(1, Math.round((Date.now() - recordingStartTimeRef.current) / 1000));
        
        // Convert blob to base64 DataURL so it persists reliably
        const reader = new FileReader();
        reader.onloadend = () => {
          setAudioDraft({
            url: reader.result,
            duration: elapsed
          });
        };
        reader.readAsDataURL(audioBlob);

        stream.getTracks().forEach(track => track.stop());
        if (audioContextRef.current) {
          audioContextRef.current.close();
        }
        if (animationFrameRef.current) {
          cancelAnimationFrame(animationFrameRef.current);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      recordingStartTimeRef.current = Date.now();
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);

      startAudioVisualizer(stream);
    } catch (err) {
      alert('Microphone access is required to record voice notes.');
      console.error(err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
      setAudioDraft(null);
    }
  };

  // Image Upload handler
  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        setImagesDraft(prev => [...prev, {
          id: Date.now() + Math.random().toString(),
          name: file.name,
          url: event.target.result
        }]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  // Document Upload handler
  const handleDocUpload = (e) => {
    const files = Array.from(e.target.files || []);
    files.forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        setDocsDraft(prev => [...prev, {
          id: Date.now() + Math.random().toString(),
          name: file.name,
          size: (file.size / 1024).toFixed(1) + ' KB',
          type: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : file.name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'),
          url: event.target.result
        }]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  // Add draft subtask
  const handleAddDraftSubtask = () => {
    if (!newSubtaskInput.trim()) return;
    setSubtasksDraft(prev => [...prev, {
      id: Date.now().toString() + Math.random().toString(),
      title: newSubtaskInput.trim(),
      done: false
    }]);
    setNewSubtaskInput('');
  };

  // Submit / Add Task or Append
  const handleCreateTask = async () => {
    if (!inputText.trim() && !audioDraft && imagesDraft.length === 0 && docsDraft.length === 0 && !videoLinkDraft.trim()) {
      return;
    }

    // Append to existing task mode
    if (appendTaskId) {
      const target = tasks.find(t => t.id === appendTaskId);
      if (target) {
        const updated = {
          ...target,
          lastInteractedAt: Date.now(),
          description: target.description 
            ? `${target.description}\n\n${inputText.trim()}`
            : inputText.trim(),
          subtasks: [...target.subtasks, ...subtasksDraft],
          images: [...(target.images || []), ...imagesDraft],
          documents: [...(target.documents || []), ...docsDraft],
          videoLink: videoLinkDraft.trim() || target.videoLink,
          audioUrl: audioDraft ? audioDraft.url : target.audioUrl,
          audioDuration: audioDraft ? audioDraft.duration : target.audioDuration
        };
        await persistTask(updated);
        setTasks(prev => prev.map(t => t.id === appendTaskId ? updated : t));
        resetInputs();
        return;
      }
    }

    // New task creation
    const newTask = {
      id: Date.now().toString(),
      title: inputText.trim() || 'Quick Capture',
      description: descriptionText.trim(),
      createdAt: Date.now(),
      lastInteractedAt: Date.now(),
      completed: false,
      completedAt: null,
      downvotes: 0,
      subtasks: subtasksDraft,
      images: imagesDraft,
      documents: docsDraft,
      videoLink: videoLinkDraft.trim(),
      audioUrl: audioDraft ? audioDraft.url : null,
      audioDuration: audioDraft ? audioDraft.duration : 0,
      tags: extractTags(inputText + ' ' + descriptionText)
    };

    await persistTask(newTask);
    setTasks(prev => [newTask, ...prev]);
    resetInputs();
  };

  const extractTags = (text) => {
    const matches = text.match(/#(\w+)/g);
    return matches ? matches.map(m => m.slice(1).toLowerCase()) : [];
  };

  const resetInputs = () => {
    setInputText('');
    setDescriptionText('');
    setSubtasksDraft([]);
    setNewSubtaskInput('');
    setImagesDraft([]);
    setDocsDraft([]);
    setVideoLinkDraft('');
    setAudioDraft(null);
    setAppendTaskId('');
    setShowAppendPicker(false);
    setShowAdvancedInputs(false);
  };

  // Downvote / Demote Task
  const handleDownvote = async (taskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const updated = {
          ...t,
          downvotes: (t.downvotes || 0) + 1,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Toggle Complete Task
  const handleToggleComplete = async (taskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const isDone = !t.completed;
        const updated = {
          ...t,
          completed: isDone,
          completedAt: isDone ? Date.now() : null,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Toggle Subtask Checkbox
  const handleToggleSubtask = async (taskId, subtaskId) => {
    const updatedTasks = tasks.map(t => {
      if (t.id === taskId) {
        const updatedSubtasks = t.subtasks.map(s => 
          s.id === subtaskId ? { ...s, done: !s.done } : s
        );
        const updated = {
          ...t,
          subtasks: updatedSubtasks,
          lastInteractedAt: Date.now()
        };
        persistTask(updated);
        return updated;
      }
      return t;
    });
    setTasks(updatedTasks);
  };

  // Audio Playback
  const togglePlayAudio = (taskId, audioUrl) => {
    if (playingAudioId === taskId) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      setPlayingAudioId(null);
    } else {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      const audio = new Audio(audioUrl);
      audioPlayerRef.current = audio;
      audio.play();
      setPlayingAudioId(taskId);
      audio.onended = () => setPlayingAudioId(null);
    }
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

  const scoredActiveTasks = useMemo(() => {
    return activeTasks
      .map(t => ({
        ...t,
        _score: calculateRelevanceScore(t)
      }))
      .sort((a, b) => b._score - a._score);
  }, [activeTasks]);

  // Feed count: Minimum 3 (if available) and Maximum 5 tasks displayed
  const displayLimit = useMemo(() => {
    return calculateTopFocusCount(scoredActiveTasks.length);
  }, [scoredActiveTasks.length]);

  const feedTasks = useMemo(() => {
    return scoredActiveTasks.slice(0, displayLimit);
  }, [scoredActiveTasks, displayLimit]);

  // Directory Filtered Tasks
  const directoryTasks = useMemo(() => {
    return tasks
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
      .sort((a, b) => (b.lastInteractedAt || 0) - (a.lastInteractedAt || 0));
  }, [tasks, directoryFilter, directorySearch]);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-white selection:text-black">
      
      {/* ────────────────── BALANCED CLEAN HEADER ────────────────── */}
      <header className="border-b border-neutral-800 bg-black/90 backdrop-blur sticky top-0 z-50 px-6 py-3">
        <div className="relative max-w-6xl mx-auto flex items-center justify-between min-h-[44px]">
          
          {/* Left empty container to preserve flex balance */}
          <div className="w-10"></div>

          {/* Centered Segmented Navigation - Absolutely centered so it NEVER moves */}
          <nav className="absolute left-1/2 -translate-x-1/2 flex items-center gap-1 bg-neutral-950 p-1.5 rounded-xl border border-neutral-800 shadow-sm z-20">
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

            {/* Settings Cog Menu */}
            <div className="relative" ref={settingsRef}>
              <button 
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                title="Settings"
                className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white transition"
              >
                <Settings size={18} />
              </button>

              {isSettingsOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-sm">
                  <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-800/80 mb-1">
                    Options & Data
                  </div>

                  <button 
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `manager-backup-${new Date().toISOString().split('T')[0]}.json`;
                      a.click();
                      setIsSettingsOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                  >
                    <Download size={16} />
                    <div>
                      <div className="font-medium">Export Local Backup</div>
                      <div className="text-xs text-neutral-400">Save tasks as JSON</div>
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
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = async (ev) => {
                            try {
                              const imported = JSON.parse(ev.target.result);
                              if (Array.isArray(imported)) {
                                for (const t of imported) {
                                  await saveTaskToDB(t);
                                }
                                setTasks(imported);
                                alert('Imported successfully!');
                              }
                            } catch (err) {
                              alert('Invalid file format.');
                            }
                          };
                          reader.readAsText(file);
                        }
                        setIsSettingsOpen(false);
                      }}
                    />
                  </label>

                  <button 
                    onClick={async () => {
                      if (confirm('Clear all tasks? This cannot be undone.')) {
                        await clearAllTasksInDB();
                        setTasks([]);
                        setIsSettingsOpen(false);
                      }
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-red-950/40 text-left text-red-400 hover:text-red-300 transition"
                  >
                    <Trash2 size={16} />
                    <div>
                      <div className="font-medium">Clear All Data</div>
                      <div className="text-xs text-neutral-500">Reset workspace</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>

        </div>
      </header>

      {/* ────────────────── MAIN SCREEN ────────────────── */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6">

        {/* ═══════════ TAB 1: TASK FEED ═══════════ */}
        {activeTab === 'feed' && (
          <div className={isDirectoryOpen ? "grid grid-cols-1 lg:grid-cols-12 gap-8" : "max-w-2xl mx-auto flex flex-col gap-6"}>
            
            {/* Primary Column: Input Box & Feed Cards */}
            <div className={isDirectoryOpen ? "lg:col-span-7 flex flex-col gap-6" : "w-full flex flex-col gap-6"}>

              {/* Complete Input Box */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 shadow-lg flex flex-col gap-3">
                
                {/* Append Banner if active */}
                {appendTaskId && (
                  <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl text-xs text-neutral-300">
                    <span>
                      Appending to: <strong className="text-white">{tasks.find(t => t.id === appendTaskId)?.title}</strong>
                    </span>
                    <button onClick={() => setAppendTaskId('')} className="text-neutral-400 hover:text-white">
                      <X size={14} />
                    </button>
                  </div>
                )}

                {/* Primary Input Line */}
                <input 
                  type="text" 
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !showAdvancedInputs) {
                      handleCreateTask();
                    }
                  }}
                  placeholder={appendTaskId ? "Add details or attachments to append..." : "Add a task or thought..."}
                  className="w-full bg-black text-white placeholder-neutral-500 text-base px-4 py-3 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition"
                />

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

                {/* Draft Attachments Preview */}
                {(imagesDraft.length > 0 || docsDraft.length > 0 || audioDraft) && (
                  <div className="flex flex-wrap gap-2 pt-1">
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

                {/* Input Action Toolbar */}
                <div className="flex items-center justify-between pt-2">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    
                    {/* Voice Memo Button */}
                    <button 
                      onClick={() => {
                        if (isRecording) stopRecording();
                        else startRecording();
                      }}
                      title="Record Voice Memo"
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition ${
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
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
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
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-xs font-medium border border-neutral-800 transition"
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

                    {/* Details / Subtask expander */}
                    <button 
                      onClick={() => setShowAdvancedInputs(!showAdvancedInputs)}
                      title="Add details or checklist"
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition ${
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
                        className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-medium border transition ${
                          appendTaskId 
                            ? 'bg-white text-black border-white' 
                            : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border-neutral-800'
                        }`}
                      >
                        <Hash size={14} />
                        <span className="hidden sm:inline">Append</span>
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

                  {/* Centered, Premium Add Button */}
                  <button 
                    onClick={handleCreateTask}
                    className="px-6 py-2.5 bg-white text-black font-semibold text-sm rounded-xl shadow-lg hover:bg-neutral-200 active:scale-95 transition-all flex items-center justify-center gap-2"
                  >
                    <Plus size={16} />
                    <span>{appendTaskId ? "Append" : "Add"}</span>
                  </button>
                </div>

              </div>

              {/* Feed Cards List (Clean, No Headings) */}
              <div className="flex flex-col gap-4">
                {feedTasks.map((task) => (
                  <article 
                    key={task.id}
                    className="bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-2xl p-5 transition flex gap-3.5 items-start group shadow-sm"
                  >
                    {/* Compact, Non-Stretched Downvote Button */}
                    <button 
                      onClick={() => handleDownvote(task.id)}
                      title="Demote / Lower in feed"
                      className="self-start p-2 rounded-xl bg-black border border-neutral-800 hover:border-neutral-700 text-neutral-400 hover:text-white transition flex items-center justify-center"
                    >
                      <ArrowDown size={16} />
                    </button>

                    {/* Card Main Body */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-xs text-neutral-400">
                          {formatTimeAgo(task.createdAt)}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button 
                            onClick={() => {
                              setSelectedTaskId(task.id);
                              setActiveTab('workstation');
                            }}
                            title="Inspect in Workstation"
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <Eye size={16} />
                          </button>
                          <button 
                            onClick={() => handleToggleComplete(task.id)}
                            title="Mark Complete"
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-900 transition"
                          >
                            <CheckCircle2 size={18} />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-lg font-bold text-white mt-1 leading-snug">
                        {task.title}
                      </h3>

                      {task.description && (
                        <p className="text-sm text-neutral-400 mt-1.5 line-clamp-3 leading-relaxed whitespace-pre-wrap">
                          {task.description}
                        </p>
                      )}

                      {/* YouTube Embed Player */}
                      {task.videoLink && getYouTubeId(task.videoLink) && (
                        <div className="mt-3 rounded-xl overflow-hidden aspect-video border border-neutral-800 bg-black">
                          <iframe 
                            src={`https://www.youtube.com/embed/${getYouTubeId(task.videoLink)}`}
                            title="Video"
                            className="w-full h-full"
                            allowFullScreen
                          />
                        </div>
                      )}

                      {/* Other Video Link */}
                      {task.videoLink && !getYouTubeId(task.videoLink) && (
                        <div className="mt-2.5">
                          <a 
                            href={task.videoLink} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-xs text-neutral-300 hover:text-white underline"
                          >
                            <Video size={13} />
                            <span>Open Video Link</span>
                          </a>
                        </div>
                      )}

                      {/* Working Audio Waveform Player */}
                      {task.audioUrl && (
                        <div className="mt-3 p-3 bg-black border border-neutral-800 rounded-xl flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <button 
                              onClick={() => togglePlayAudio(task.id, task.audioUrl)}
                              className="p-2 rounded-lg bg-white text-black hover:bg-neutral-200 transition"
                            >
                              {playingAudioId === task.id ? <Pause size={14} /> : <Play size={14} />}
                            </button>
                            <div className="text-xs">
                              <span className="font-semibold text-white">Voice Note</span>
                              <span className="text-neutral-500 ml-2">({task.audioDuration || 1}s)</span>
                            </div>
                          </div>
                          <span className="text-[11px] text-neutral-500 font-mono">
                            {playingAudioId === task.id ? 'Playing...' : 'Audio ready'}
                          </span>
                        </div>
                      )}

                      {/* Real Image Thumbnails in Feed */}
                      {task.images && task.images.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
                          {task.images.map((img, idx) => (
                            <img 
                              key={idx} 
                              src={img.url} 
                              alt={img.name} 
                              onClick={() => setLightboxImageUrl(img.url)}
                              className="h-28 w-full object-cover rounded-xl border border-neutral-800 hover:border-neutral-600 cursor-pointer transition"
                            />
                          ))}
                        </div>
                      )}

                      {/* Document Attachments */}
                      {task.documents && task.documents.length > 0 && (
                        <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                          {task.documents.map((doc, idx) => (
                            <div 
                              key={idx}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-200 text-xs font-medium"
                            >
                              <Paperclip size={13} />
                              <span className="truncate max-w-[140px]">{doc.name}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Tags */}
                      {task.tags && task.tags.length > 0 && (
                        <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
                          {task.tags.map((t) => (
                            <span key={t} className="text-xs text-neutral-400 bg-neutral-900 px-2 py-0.5 rounded-md border border-neutral-800">
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Inline Subtasks */}
                      {task.subtasks && task.subtasks.length > 0 && (
                        <div className="mt-3.5 pt-3 border-t border-neutral-800/80 space-y-2">
                          {task.subtasks.map((sub) => (
                            <div key={sub.id} className="flex items-center gap-2.5 text-sm text-neutral-300">
                              <input 
                                type="checkbox" 
                                checked={sub.done} 
                                onChange={() => handleToggleSubtask(task.id, sub.id)}
                                className="h-4 w-4 rounded border-neutral-700 bg-black text-white cursor-pointer" 
                              />
                              <span className={sub.done ? 'line-through text-neutral-500' : ''}>
                                {sub.title}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                    </div>
                  </article>
                ))}

                {/* Empty State */}
                {feedTasks.length === 0 && (
                  <div className="bg-neutral-950 border border-dashed border-neutral-800 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3">
                    <CheckCircle2 size={32} className="text-neutral-600" />
                    <div>
                      <h3 className="font-bold text-white text-base">Your feed is clear</h3>
                      <p className="text-sm text-neutral-500 mt-1 max-w-sm">
                        Capture a task, voice memo, or screenshot above. Important tasks float here automatically.
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* ── RIGHT COLUMN: TOGGLEABLE TASK DIRECTORY (Clean, No Heading) ── */}
            {isDirectoryOpen && (
              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-3.5 sticky top-20">
                  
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
                  <div className="flex items-center gap-1.5 bg-black p-1 rounded-xl border border-neutral-800 text-xs">
                    <button 
                      onClick={() => setDirectoryFilter('active')}
                      className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                        directoryFilter === 'active' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Active ({activeTasks.length})
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('completed')}
                      className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                        directoryFilter === 'completed' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Done ({tasks.filter(t => t.completed).length})
                    </button>
                    <button 
                      onClick={() => setDirectoryFilter('all')}
                      className={`flex-1 py-1.5 rounded-lg font-medium transition ${
                        directoryFilter === 'all' ? 'bg-neutral-800 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      All ({tasks.length})
                    </button>
                  </div>

                  {/* Task List */}
                  <div className="flex flex-col gap-2 max-h-[550px] overflow-y-auto pr-1">
                    {directoryTasks.map((t) => (
                      <div 
                        key={t.id}
                        className="bg-black border border-neutral-800/80 hover:border-neutral-700 rounded-xl p-3 flex items-start justify-between gap-3 transition group"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button 
                            onClick={() => handleToggleComplete(t.id)}
                            className="mt-0.5 text-neutral-500 hover:text-white"
                          >
                            <CheckCircle2 size={16} className={t.completed ? 'text-white' : ''} />
                          </button>
                          <div className="min-w-0">
                            <h4 className={`text-sm font-semibold truncate ${t.completed ? 'line-through text-neutral-500' : 'text-neutral-200'}`}>
                              {t.title}
                            </h4>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-neutral-500">
                              <span>{formatTimeAgo(t.createdAt)}</span>
                              {t.audioUrl && <span>• Voice</span>}
                              {t.images?.length > 0 && <span>• Image</span>}
                              {t.documents?.length > 0 && <span>• Doc</span>}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                          {!t.completed && (
                            <button 
                              onClick={() => handleDownvote(t.id)}
                              title="Demote"
                              className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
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
                            className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-white"
                          >
                            <Eye size={14} />
                          </button>
                          <button 
                            onClick={() => removeTask(t.id)}
                            title="Delete"
                            className="p-1 rounded hover:bg-neutral-900 text-neutral-500 hover:text-red-400"
                          >
                            <Trash2 size={14} />
                          </button>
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
            )}

          </div>
        )}

        {/* ═══════════ TAB 2: WORKSTATION VIEW (DEEP STUDIO) ═══════════ */}
        {activeTab === 'workstation' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-6 min-h-[720px] flex flex-col gap-5 shadow-2xl">
            
            {/* Top Bar inside Workstation (Clean, No Redundant Headings) */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <button 
                onClick={() => setIsWorkstationSidebarOpen(!isWorkstationSidebarOpen)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  isWorkstationSidebarOpen 
                    ? 'bg-neutral-800 text-white border-neutral-700' 
                    : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border-neutral-800'
                }`}
              >
                {isWorkstationSidebarOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
                <span>Tasks ({tasks.length})</span>
              </button>

              <button 
                onClick={() => setActiveTab('feed')}
                className="px-4 py-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 hover:border-neutral-700 rounded-xl text-xs sm:text-sm font-semibold transition"
              >
                Back to Feed
              </button>
            </div>

            {/* Main Workstation Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1 items-start">
              
              {/* ── PANEL 1: TASK SELECTOR (TOGGLEABLE) ── */}
              {isWorkstationSidebarOpen && (
                <div className="lg:col-span-3 bg-black border border-neutral-800 rounded-xl p-3 flex flex-col gap-2.5 sticky top-20 max-h-[640px]">
                  
                  {/* Task search (no redundant heading) */}
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-neutral-500" />
                    <input 
                      type="text" 
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Search tasks..."
                      className="w-full bg-neutral-950 text-white placeholder-neutral-500 text-xs pl-8 pr-3 py-2 rounded-lg border border-neutral-800 focus:outline-none focus:border-white transition"
                    />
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
                  <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[480px] pr-1">
                    {directoryTasks.map(t => {
                      const isSelected = selectedTaskId === t.id;
                      const totalSteps = (t.subtasks || []).length + (t.phases || []).reduce((acc, p) => acc + (p.subtasks?.length || 0), 0);
                      const doneSteps = (t.subtasks || []).filter(s => s.done).length + (t.phases || []).reduce((acc, p) => acc + (p.subtasks?.filter(s => s.done)?.length || 0), 0);
                      
                      return (
                        <button
                          key={t.id}
                          onClick={() => setSelectedTaskId(t.id)}
                          className={`text-left p-2.5 rounded-lg border transition flex flex-col gap-1 ${
                            isSelected 
                              ? 'bg-neutral-900 border-white text-white shadow-sm' 
                              : 'bg-neutral-950/70 border-neutral-800/80 hover:border-neutral-700 text-neutral-300'
                          }`}
                        >
                          <span className={`text-xs font-semibold truncate ${t.completed ? 'line-through text-neutral-500' : ''}`}>
                            {t.title}
                          </span>

                          <div className="flex items-center justify-between text-[10px] text-neutral-500">
                            <span>{formatTimeAgo(t.createdAt)}</span>
                            {totalSteps > 0 && (
                              <span className="font-mono">{doneSteps}/{totalSteps} steps</span>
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
              )}

              {/* ── PANEL 2 & 3: ACTIVE TASK WORKBENCH ── */}
              {selectedTaskId ? (
                (() => {
                  const current = tasks.find(t => t.id === selectedTaskId);
                  if (!current) return <p className="lg:col-span-9 text-neutral-500">Task not found.</p>;

                  // Initialize phases if none exist
                  const taskPhases = current.phases || (current.subtasks && current.subtasks.length > 0 ? [
                    { id: 'default-p1', name: 'Checkpoints', subtasks: current.subtasks }
                  ] : []);

                  // Overall progress
                  const allSubtasks = [
                    ...(current.subtasks || []),
                    ...taskPhases.flatMap(p => p.subtasks || [])
                  ];
                  const totalSubtasks = allSubtasks.length;
                  const completedSubtasks = allSubtasks.filter(s => s.done).length;
                  const progressPct = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;

                  // Update task helper
                  const updateCurrentTask = (patch) => {
                    const updated = {
                      ...current,
                      ...patch,
                      lastInteractedAt: Date.now()
                    };
                    persistTask(updated);
                    setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                  };

                  const workbenchColSpan = isWorkstationSidebarOpen ? "lg:col-span-9" : "lg:col-span-12";

                  return (
                    <div className={`${workbenchColSpan} grid grid-cols-1 xl:grid-cols-12 gap-5 items-start`}>
                      
                      {/* CENTER: ACTION & PHASED ROADMAPS */}
                      <div className="xl:col-span-7 bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-5 shadow-sm">
                        
                        {/* Task Title & Mark Done Button on the Top Right */}
                        <div className="flex items-center justify-between gap-3 border-b border-neutral-800/80 pb-3">
                          <input 
                            type="text" 
                            value={current.title}
                            onChange={(e) => updateCurrentTask({ title: e.target.value })}
                            className="flex-1 bg-transparent text-xl font-bold text-white focus:outline-none border-b border-transparent focus:border-neutral-700"
                          />

                          <button 
                            onClick={() => updateCurrentTask({ completed: !current.completed, completedAt: !current.completed ? Date.now() : null })}
                            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition shrink-0 ${
                              current.completed 
                                ? 'bg-white text-black border-white shadow' 
                                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border-neutral-800'
                            }`}
                          >
                            <CheckCircle2 size={15} />
                            <span>{current.completed ? "Done" : "Mark Done"}</span>
                          </button>
                        </div>

                        {/* Overall Progress Bar */}
                        {totalSubtasks > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-xs text-neutral-400">
                              <span>Overall Progress</span>
                              <span className="font-mono text-white font-semibold">{completedSubtasks} of {totalSubtasks} steps ({progressPct}%)</span>
                            </div>
                            <div className="w-full bg-neutral-900 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className="bg-white h-full transition-all duration-300"
                                style={{ width: `${progressPct}%` }}
                              ></div>
                            </div>
                          </div>
                        )}

                        {/* Phased Roadmaps Section */}
                        <div className="flex flex-col gap-3.5">
                          <div className="flex items-center justify-between">
                            <h3 className="font-bold text-sm text-white uppercase tracking-wider">
                              Phased Roadmaps
                            </h3>

                            {!isAddingPhase && (
                              <button 
                                onClick={() => setIsAddingPhase(true)}
                                className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 transition flex items-center gap-1"
                              >
                                <Plus size={13} />
                                <span>Add Phase</span>
                              </button>
                            )}
                          </div>

                          {/* In-App Phase Creator (No Browser Prompt) */}
                          {isAddingPhase && (
                            <div className="bg-neutral-900 border border-neutral-700 p-2.5 rounded-xl flex items-center gap-2">
                              <input 
                                type="text"
                                autoFocus
                                value={newPhaseName}
                                onChange={(e) => setNewPhaseName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && newPhaseName.trim()) {
                                    const updatedPhases = [
                                      ...taskPhases,
                                      { id: 'phase-' + Date.now(), name: newPhaseName.trim(), subtasks: [] }
                                    ];
                                    updateCurrentTask({ phases: updatedPhases });
                                    setNewPhaseName('');
                                    setIsAddingPhase(false);
                                  }
                                  if (e.key === 'Escape') {
                                    setIsAddingPhase(false);
                                    setNewPhaseName('');
                                  }
                                }}
                                placeholder="Phase title (e.g. Phase 2: Execution)..."
                                className="flex-1 bg-black text-xs text-white px-3 py-1.5 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                              />
                              <button 
                                onClick={() => {
                                  if (newPhaseName.trim()) {
                                    const updatedPhases = [
                                      ...taskPhases,
                                      { id: 'phase-' + Date.now(), name: newPhaseName.trim(), subtasks: [] }
                                    ];
                                    updateCurrentTask({ phases: updatedPhases });
                                    setNewPhaseName('');
                                    setIsAddingPhase(false);
                                  }
                                }}
                                className="px-3 py-1.5 bg-white text-black text-xs font-bold rounded-lg hover:bg-neutral-200"
                              >
                                Add
                              </button>
                              <button 
                                onClick={() => {
                                  setIsAddingPhase(false);
                                  setNewPhaseName('');
                                }}
                                className="px-2 py-1.5 text-xs text-neutral-400 hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          )}

                          {/* Phases List */}
                          <div className="space-y-4">
                            {taskPhases.map((phase, pIdx) => {
                              const pTotal = phase.subtasks?.length || 0;
                              const pDone = phase.subtasks?.filter(s => s.done)?.length || 0;

                              return (
                                <div key={phase.id || pIdx} className="bg-neutral-950 border border-neutral-800 rounded-xl p-3.5 flex flex-col gap-3">
                                  <div className="flex items-center justify-between border-b border-neutral-900 pb-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-semibold text-xs text-white">{phase.name}</span>
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-400">
                                        {pDone}/{pTotal}
                                      </span>
                                    </div>

                                    <button 
                                      onClick={() => {
                                        if (confirm(`Remove phase "${phase.name}"?`)) {
                                          const updatedPhases = taskPhases.filter((_, idx) => idx !== pIdx);
                                          updateCurrentTask({ phases: updatedPhases });
                                        }
                                      }}
                                      className="text-neutral-500 hover:text-red-400 p-1"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>

                                  {/* Subtasks inside this phase */}
                                  <div className="space-y-2">
                                    {(phase.subtasks || []).map((st, sIdx) => (
                                      <div key={st.id || sIdx} className="flex items-center justify-between gap-2 text-xs text-neutral-300 group">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <input 
                                            type="checkbox"
                                            checked={st.done}
                                            onChange={() => {
                                              const updatedPhases = [...taskPhases];
                                              updatedPhases[pIdx].subtasks[sIdx].done = !st.done;
                                              updateCurrentTask({ phases: updatedPhases });
                                            }}
                                            className="h-3.5 w-3.5 rounded border-neutral-700 bg-black text-white cursor-pointer"
                                          />
                                          <span className={st.done ? 'line-through text-neutral-500 truncate' : 'truncate'}>
                                            {st.title}
                                          </span>
                                        </div>

                                        <button 
                                          onClick={() => {
                                            const updatedPhases = [...taskPhases];
                                            updatedPhases[pIdx].subtasks = updatedPhases[pIdx].subtasks.filter((_, idx) => idx !== sIdx);
                                            updateCurrentTask({ phases: updatedPhases });
                                          }}
                                          className="text-neutral-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition p-0.5"
                                        >
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ))}

                                    {/* Add step input */}
                                    <div className="flex gap-1.5 pt-1">
                                      <input 
                                        type="text" 
                                        placeholder={`Add step to ${phase.name}...`}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' && e.target.value.trim()) {
                                            const updatedPhases = [...taskPhases];
                                            if (!updatedPhases[pIdx].subtasks) updatedPhases[pIdx].subtasks = [];
                                            updatedPhases[pIdx].subtasks.push({
                                              id: Date.now().toString() + Math.random().toString(),
                                              title: e.target.value.trim(),
                                              done: false
                                            });
                                            updateCurrentTask({ phases: updatedPhases });
                                            e.target.value = '';
                                          }
                                        }}
                                        className="flex-1 bg-black text-xs text-white placeholder-neutral-600 px-2.5 py-1.5 rounded-lg border border-neutral-800 focus:outline-none focus:border-white"
                                      />
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {taskPhases.length === 0 && (
                              <div className="text-center py-4 text-xs text-neutral-500 border border-dashed border-neutral-800 rounded-xl">
                                No phases added. Click "Add Phase" above to organize steps.
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Notes & Markdown Canvas */}
                        <div className="flex flex-col gap-2 pt-2 border-t border-neutral-800/80">
                          <label className="text-xs font-bold text-white uppercase tracking-wider">
                            Scratchpad & Notes
                          </label>
                          <textarea 
                            value={current.description || ''}
                            onChange={(e) => updateCurrentTask({ description: e.target.value })}
                            placeholder="Type markdown notes, thoughts, instructions, or meeting context..."
                            rows={8}
                            className="w-full bg-neutral-950 text-white placeholder-neutral-600 text-xs sm:text-sm p-4 rounded-xl border border-neutral-800 focus:outline-none focus:border-white leading-relaxed resize-none font-mono"
                          />
                        </div>

                      </div>

                      {/* RIGHT: INTERACTIVE REFERENCE DOCK */}
                      <div className="xl:col-span-5 bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-5 sticky top-20 max-h-[640px] overflow-y-auto">
                        
                        {/* Reference Dock Header with "+ Add Reference" from Vault */}
                        <div className="flex items-center justify-between border-b border-neutral-800 pb-2.5">
                          <h3 className="font-bold text-sm text-white uppercase tracking-wider flex items-center gap-2">
                            <Paperclip size={15} />
                            <span>Reference Dock</span>
                          </h3>

                          <button 
                            onClick={() => setIsVaultPickerOpen(true)}
                            title="Add existing reference from Vault"
                            className="px-2.5 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-lg text-xs font-medium transition flex items-center gap-1.5"
                          >
                            <Plus size={13} />
                            <span>Add Reference</span>
                          </button>
                        </div>

                        {/* Audio Memos in Dock */}
                        <div className="flex flex-col gap-2.5">
                          <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                            <span>Audio Memos</span>
                            
                            <button 
                              onClick={() => {
                                if (isRecording) {
                                  stopRecording();
                                } else {
                                  startRecording();
                                }
                              }}
                              className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border transition ${
                                isRecording 
                                  ? 'bg-red-500/20 text-red-400 border-red-500/40' 
                                  : 'bg-neutral-900 text-neutral-300 hover:text-white border-neutral-800'
                              }`}
                            >
                              <Mic size={12} />
                              <span>{isRecording ? "Stop" : "+ Record"}</span>
                            </button>
                          </div>

                          {isRecording && (
                            <div className="p-2.5 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center justify-between text-xs text-white animate-pulse">
                              <span>Recording ({recordingSeconds}s)...</span>
                              <button 
                                onClick={() => {
                                  stopRecording();
                                  setTimeout(() => {
                                    if (audioDraft) {
                                      updateCurrentTask({
                                        audioUrl: audioDraft.url,
                                        audioDuration: audioDraft.duration
                                      });
                                    }
                                  }, 300);
                                }} 
                                className="text-xs bg-white text-black px-2 py-0.5 rounded font-bold"
                              >
                                Save
                              </button>
                            </div>
                          )}

                          {current.audioUrl ? (
                            <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex flex-col gap-2">
                              <div className="flex items-center justify-between text-xs text-white">
                                <span className="font-semibold">Voice Memo</span>
                                <span className="text-neutral-500">({current.audioDuration || 1}s)</span>
                              </div>
                              <audio controls src={current.audioUrl} className="w-full h-8" />
                            </div>
                          ) : (
                            <p className="text-[11px] text-neutral-500">No voice note attached.</p>
                          )}
                        </div>

                        {/* Documents & PDFs with In-App Viewer */}
                        <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                          <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                            <span>Documents & PDFs</span>
                            <label className="cursor-pointer px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition">
                              + Upload Doc
                              <input 
                                type="file" 
                                accept=".pdf,.doc,.docx,.txt,.svg"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    const reader = new FileReader();
                                    reader.onload = (ev) => {
                                      const updatedDocs = [
                                        ...(current.documents || []),
                                        {
                                          id: Date.now().toString(),
                                          name: file.name,
                                          size: (file.size / 1024).toFixed(1) + ' KB',
                                          type: file.type || (file.name.endsWith('.pdf') ? 'application/pdf' : file.name.endsWith('.svg') ? 'image/svg+xml' : 'text/plain'),
                                          url: ev.target.result
                                        }
                                      ];
                                      updateCurrentTask({ documents: updatedDocs });
                                    };
                                    reader.readAsDataURL(file);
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
                                  onClick={() => setViewerDoc(doc)}
                                  className="p-2.5 bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-lg flex items-center justify-between text-xs cursor-pointer transition group"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Paperclip size={13} className="text-neutral-400 shrink-0 group-hover:text-white" />
                                    <span className="truncate text-white font-medium group-hover:underline">{doc.name}</span>
                                  </div>
                                  <span className="text-[10px] text-neutral-500 shrink-0 ml-2">Click to view</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-neutral-500">No documents attached.</p>
                          )}
                        </div>

                        {/* Images & Photos in Dock */}
                        <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                          <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                            <span>Images & Photos</span>
                            <label className="cursor-pointer px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition">
                              + Upload Image
                              <input 
                                type="file" 
                                accept="image/*,.svg"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    const reader = new FileReader();
                                    reader.onload = (ev) => {
                                      const updatedImages = [
                                        ...(current.images || []),
                                        {
                                          id: Date.now().toString(),
                                          name: file.name,
                                          url: ev.target.result
                                        }
                                      ];
                                      updateCurrentTask({ images: updatedImages });
                                    };
                                    reader.readAsDataURL(file);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>

                          {current.images && current.images.length > 0 ? (
                            <div className="grid grid-cols-2 gap-2">
                              {current.images.map((img, idx) => (
                                <img 
                                  key={idx}
                                  src={img.url}
                                  alt={img.name}
                                  onClick={() => setLightboxImageUrl(img.url)}
                                  className="h-24 w-full object-cover rounded-lg border border-neutral-800 hover:border-neutral-600 cursor-pointer transition"
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="text-[11px] text-neutral-500">No images attached.</p>
                          )}
                        </div>

                        {/* Video Links in Dock */}
                        <div className="flex flex-col gap-2.5 pt-2 border-t border-neutral-900">
                          <div className="flex items-center justify-between text-xs font-semibold text-neutral-400">
                            <span>Video Reference</span>
                            <button 
                              onClick={() => {
                                const link = prompt('Enter YouTube or Loom video URL:');
                                if (link && link.trim()) {
                                  updateCurrentTask({ videoLink: link.trim() });
                                }
                              }}
                              className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white border border-neutral-800 rounded-md text-[11px] font-medium transition"
                            >
                              {current.videoLink ? "Edit Link" : "+ Add Link"}
                            </button>
                          </div>

                          {current.videoLink && getYouTubeId(current.videoLink) && (
                            <div className="rounded-lg overflow-hidden aspect-video border border-neutral-800 bg-black">
                              <iframe 
                                src={`https://www.youtube.com/embed/${getYouTubeId(current.videoLink)}`}
                                title="Video"
                                className="w-full h-full"
                                allowFullScreen
                              />
                            </div>
                          )}

                          {current.videoLink && !getYouTubeId(current.videoLink) && (
                            <a 
                              href={current.videoLink} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-xs text-neutral-300 hover:text-white underline truncate"
                            >
                              {current.videoLink}
                            </a>
                          )}

                          {!current.videoLink && (
                            <p className="text-[11px] text-neutral-500">No video attached.</p>
                          )}
                        </div>

                      </div>

                    </div>
                  );
                })()
              ) : (
                <div className={`${isWorkstationSidebarOpen ? "lg:col-span-9" : "lg:col-span-12"} flex flex-col items-center justify-center text-neutral-500 gap-3 border border-dashed border-neutral-800 rounded-xl p-16 text-center`}>
                  <Eye size={36} className="text-neutral-600" />
                  <p className="text-base font-semibold text-white">Select a task from the list</p>
                  <p className="text-xs text-neutral-400 max-w-sm">
                    Click any task in the sidebar to open its phased roadmap, scratchpad notes, and reference dock.
                  </p>
                </div>
              )}

            </div>
          </div>
        )}

        {/* ═══════════ TAB 3: VAULT VIEW ═══════════ */}
        {activeTab === 'vault' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 min-h-[600px] flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Vault</h2>
                <p className="text-sm text-neutral-400 mt-1">Unified asset gallery of all recordings, documents, and images</p>
              </div>
              <button 
                onClick={() => setActiveTab('feed')}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-sm font-semibold transition"
              >
                Back to Feed
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Voice Memos */}
              <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-3">
                <h3 className="font-bold text-white text-base">Voice Memos ({tasks.filter(t => t.audioUrl).length})</h3>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {tasks.filter(t => t.audioUrl).map(t => (
                    <div key={t.id} className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg">
                      <div className="text-xs font-bold text-white truncate">{t.title}</div>
                      <audio controls src={t.audioUrl} className="w-full mt-2 h-8" />
                    </div>
                  ))}
                  {tasks.filter(t => t.audioUrl).length === 0 && (
                    <div className="text-neutral-500 text-xs py-4 text-center">No voice memos recorded</div>
                  )}
                </div>
              </div>

              {/* Documents */}
              <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-3">
                <h3 className="font-bold text-white text-base">Documents ({tasks.reduce((acc, t) => acc + (t.documents?.length || 0), 0)})</h3>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {tasks.flatMap(t => (t.documents || []).map(d => ({ ...d, taskTitle: t.title }))).map((d, i) => (
                    <div key={i} className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg flex items-center justify-between">
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-bold text-white truncate">{d.name}</div>
                        <div className="text-[11px] text-neutral-500 truncate">{d.taskTitle}</div>
                      </div>
                      <span className="text-[10px] text-neutral-400">{d.size}</span>
                    </div>
                  ))}
                  {tasks.reduce((acc, t) => acc + (t.documents?.length || 0), 0) === 0 && (
                    <div className="text-neutral-500 text-xs py-4 text-center">No documents attached</div>
                  )}
                </div>
              </div>

              {/* Images */}
              <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-3">
                <h3 className="font-bold text-white text-base">Images ({tasks.reduce((acc, t) => acc + (t.images?.length || 0), 0)})</h3>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {tasks.flatMap(t => (t.images || []).map(img => ({ ...img, taskTitle: t.title }))).map((img, i) => (
                    <div key={i} className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg">
                      <div className="text-xs font-bold text-white truncate mb-1">{img.name}</div>
                      <img src={img.url} alt={img.name} className="h-24 w-full object-cover rounded border border-neutral-800" />
                    </div>
                  ))}
                  {tasks.reduce((acc, t) => acc + (t.images?.length || 0), 0) === 0 && (
                    <div className="text-neutral-500 text-xs py-4 text-center">No images uploaded</div>
                  )}
                </div>
              </div>
            </div>
          </div>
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

      {/* ────────────────── IN-APP DOCUMENT VIEWER MODAL ────────────────── */}
      {viewerDoc && (
        <div 
          className="fixed inset-0 bg-black/90 backdrop-blur-sm z-50 flex items-center justify-center p-4 sm:p-6"
          onClick={() => setViewerDoc(null)}
        >
          <div 
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Viewer Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-800 bg-neutral-900/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <Paperclip size={16} className="text-neutral-400 shrink-0" />
                <span className="font-bold text-sm text-white truncate">{viewerDoc.name}</span>
                <span className="text-[10px] bg-neutral-800 px-2 py-0.5 rounded text-neutral-400 font-mono">
                  {viewerDoc.size || 'In-App Preview'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {viewerDoc.url && (
                  <a 
                    href={viewerDoc.url} 
                    download={viewerDoc.name}
                    className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white text-xs flex items-center gap-1 transition"
                  >
                    <Download size={14} />
                    <span className="hidden sm:inline">Save</span>
                  </a>
                )}
                <button 
                  onClick={() => setViewerDoc(null)}
                  className="p-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-400 hover:text-white transition"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Viewer Content Area */}
            <div className="flex-1 p-4 bg-black overflow-auto flex items-center justify-center min-h-[500px]">
              {viewerDoc.url ? (
                viewerDoc.name.endsWith('.svg') || viewerDoc.type?.includes('svg') || viewerDoc.type?.includes('image') ? (
                  <img src={viewerDoc.url} alt={viewerDoc.name} className="max-h-[75vh] max-w-full object-contain rounded-lg" />
                ) : (
                  <iframe 
                    src={viewerDoc.url} 
                    title={viewerDoc.name}
                    className="w-full h-[75vh] rounded-xl border border-neutral-800 bg-neutral-900"
                  />
                )
              ) : (
                <div className="text-center p-8 text-neutral-500 text-sm">
                  <p>Document preview unavailable for this format.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ────────────────── VAULT REFERENCE PICKER MODAL ────────────────── */}
      {isVaultPickerOpen && (
        <div 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setIsVaultPickerOpen(false)}
        >
          <div 
            className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl p-5 gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="font-bold text-base text-white">Add Reference from Vault</h3>
                <p className="text-xs text-neutral-400 mt-0.5">Select any existing file or recording to link to this task</p>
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
              
              {/* Documents in Vault */}
              <div>
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Documents & PDFs</span>
                <div className="space-y-1.5">
                  {tasks.flatMap(t => (t.documents || []).map(d => ({ ...d, sourceTask: t.title }))).map((doc, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const updatedDocs = [...(current.documents || []), doc];
                            const updated = { ...current, documents: updatedDocs, lastInteractedAt: Date.now() };
                            persistTask(updated);
                            setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip size={13} className="text-neutral-400 group-hover:text-white" />
                        <span className="font-medium text-white truncate">{doc.name}</span>
                        <span className="text-[10px] text-neutral-500">from {doc.sourceTask}</span>
                      </div>
                      <span className="text-[11px] text-indigo-400 font-semibold shrink-0 ml-2">+ Link</span>
                    </button>
                  ))}

                  {tasks.reduce((acc, t) => acc + (t.documents?.length || 0), 0) === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No documents in vault</p>
                  )}
                </div>
              </div>

              {/* Images in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Images & Photos</span>
                <div className="grid grid-cols-3 gap-2">
                  {tasks.flatMap(t => (t.images || []).map(img => ({ ...img, sourceTask: t.title }))).map((img, idx) => (
                    <div 
                      key={idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const updatedImgs = [...(current.images || []), img];
                            const updated = { ...current, images: updatedImgs, lastInteractedAt: Date.now() };
                            persistTask(updated);
                            setTasks(prev => prev.map(t => t.id === current.id ? updated : t));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="relative group cursor-pointer border border-neutral-800 hover:border-neutral-600 rounded-lg overflow-hidden h-20"
                    >
                      <img src={img.url} alt="" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center text-xs font-bold text-white transition">
                        + Link
                      </div>
                    </div>
                  ))}

                  {tasks.reduce((acc, t) => acc + (t.images?.length || 0), 0) === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1 col-span-3">No images in vault</p>
                  )}
                </div>
              </div>

              {/* Audio Memos in Vault */}
              <div className="pt-2 border-t border-neutral-900">
                <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider block mb-2">Voice Memos</span>
                <div className="space-y-1.5">
                  {tasks.filter(t => t.audioUrl).map((t, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        if (selectedTaskId) {
                          const current = tasks.find(t => t.id === selectedTaskId);
                          if (current) {
                            const updated = { 
                              ...current, 
                              audioUrl: t.audioUrl, 
                              audioDuration: t.audioDuration,
                              lastInteractedAt: Date.now() 
                            };
                            persistTask(updated);
                            setTasks(prev => prev.map(item => item.id === current.id ? updated : item));
                          }
                        }
                        setIsVaultPickerOpen(false);
                      }}
                      className="w-full text-left p-2.5 bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl flex items-center justify-between text-xs transition group"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Mic size={13} className="text-neutral-400 group-hover:text-white" />
                        <span className="font-medium text-white truncate">{t.title} ({t.audioDuration || 1}s)</span>
                      </div>
                      <span className="text-[11px] text-indigo-400 font-semibold shrink-0 ml-2">+ Link</span>
                    </button>
                  ))}

                  {tasks.filter(t => t.audioUrl).length === 0 && (
                    <p className="text-[11px] text-neutral-600 pl-1">No audio recordings in vault</p>
                  )}
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function formatTimeAgo(timestamp) {
  if (!timestamp) return 'Just now';
  const diffMinutes = Math.floor((Date.now() - timestamp) / 60000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}
