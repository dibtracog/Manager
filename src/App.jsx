import React, { useState, useRef, useEffect } from 'react';
import { 
  Plus, 
  Mic, 
  Paperclip, 
  Image as ImageIcon, 
  ArrowUp, 
  ArrowDown, 
  CheckCircle2, 
  Settings, 
  Download, 
  Upload, 
  Cloud, 
  Clock, 
  FileText, 
  Maximize2,
  Sparkles,
  Hash,
  X
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('feed'); // 'feed' | 'workstation' | 'vault'
  const [inputText, setInputText] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsRef = useRef(null);

  // Close settings dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (settingsRef.current && !settingsRef.current.contains(event.target)) {
        setIsSettingsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Mock task items for testing
  const [tasks, setTasks] = useState([
    {
      id: '1',
      title: 'Fix Car AC Compressor & Verify Warranty',
      rank: 1,
      score: 9.2,
      timeAgo: '2h ago',
      voteCount: 3,
      hasAudio: true,
      hasPdf: true,
      hasImage: true,
      checklists: [
        { title: 'Call mechanic for diagnostic estimate', done: true },
        { title: 'Compare replacement part prices', done: false },
        { title: 'Find warranty paperwork in filing cabinet', done: false }
      ],
      tags: ['car', 'urgent']
    },
    {
      id: '2',
      title: 'Q3 Tax Invoices & Deduction Reconciliation',
      rank: 2,
      score: 7.8,
      timeAgo: 'Yesterday',
      voteCount: 1,
      hasAudio: false,
      hasPdf: true,
      hasImage: false,
      checklists: [
        { title: 'Download bank statement PDF', done: true },
        { title: 'Calculate medical insurance deduction', done: false }
      ],
      tags: ['finance', 'tax']
    },
    {
      id: '3',
      title: 'Ergonomic Office Chair Specs & Video Review',
      rank: 3,
      score: 5.4,
      timeAgo: '3d ago',
      voteCount: 0,
      hasAudio: true,
      hasPdf: false,
      hasImage: true,
      checklists: [],
      tags: ['home', 'desk']
    }
  ]);

  const handleVote = (id, delta) => {
    setTasks(prev => prev.map(t => {
      if (t.id === id) {
        const nextVote = t.voteCount + delta;
        const nextScore = Math.max(0, parseFloat((t.score + delta * 1.5).toFixed(1)));
        return { ...t, voteCount: nextVote, score: nextScore };
      }
      return t;
    }));
  };

  const handleToggleCheck = (taskId, index) => {
    setTasks(prev => prev.map(t => {
      if (t.id === taskId) {
        const updated = [...t.checklists];
        updated[index].done = !updated[index].done;
        return { ...t, checklists: updated };
      }
      return t;
    }));
  };

  const handleAddTask = () => {
    if (!inputText.trim()) return;
    const newTask = {
      id: Date.now().toString(),
      title: inputText.trim(),
      rank: tasks.length + 1,
      score: 5.0,
      timeAgo: 'Just now',
      voteCount: 0,
      hasAudio: false,
      hasPdf: false,
      hasImage: false,
      checklists: [],
      tags: []
    };
    setTasks([newTask, ...tasks]);
    setInputText('');
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col font-sans selection:bg-white selection:text-black">
      
      {/* ────────────────── TOP NAVIGATION ────────────────── */}
      <header className="border-b border-neutral-800 bg-black/90 backdrop-blur sticky top-0 z-50 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          
          {/* Main Navigation Tabs - Simple & Direct */}
          <nav className="flex items-center gap-1 bg-neutral-950 p-1.5 rounded-xl border border-neutral-800">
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

          {/* Right Header: Settings Cog Wheel Menu */}
          <div className="relative" ref={settingsRef}>
            <button 
              onClick={() => setIsSettingsOpen(!isSettingsOpen)}
              title="Settings & Data"
              className="p-2.5 rounded-xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-neutral-300 hover:text-white transition"
            >
              <Settings size={20} />
            </button>

            {/* Cog Dropdown Menu */}
            {isSettingsOpen && (
              <div className="absolute right-0 mt-2 w-72 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl p-2 z-50 text-sm">
                <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-neutral-400 border-b border-neutral-800/80 mb-1">
                  Options & Data
                </div>

                <button 
                  onClick={() => { alert('Morning kickoff triggered'); setIsSettingsOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                >
                  <Sparkles size={16} className="text-white" />
                  <div>
                    <div className="font-medium">Morning Kickoff</div>
                    <div className="text-xs text-neutral-400">Review today's top items</div>
                  </div>
                </button>

                <button 
                  onClick={() => { alert('Exporting JSON backup...'); setIsSettingsOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                >
                  <Download size={16} />
                  <div>
                    <div className="font-medium">Export Local Backup</div>
                    <div className="text-xs text-neutral-400">Save all tasks & media as JSON</div>
                  </div>
                </button>

                <button 
                  onClick={() => { alert('Importing backup...'); setIsSettingsOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                >
                  <Upload size={16} />
                  <div>
                    <div className="font-medium">Import Backup</div>
                    <div className="text-xs text-neutral-400">Restore from file</div>
                  </div>
                </button>

                <div className="my-1 border-t border-neutral-800/80"></div>

                <button 
                  onClick={() => { alert('Supabase sync is planned for Phase 2.'); setIsSettingsOpen(false); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left text-neutral-200 hover:text-white transition"
                >
                  <Cloud size={16} />
                  <div>
                    <div className="font-medium flex items-center gap-1.5">
                      <span>Cloud Sync</span>
                      <span className="text-[10px] bg-neutral-800 text-neutral-300 px-1.5 py-0.5 rounded font-mono">Supabase</span>
                    </div>
                    <div className="text-xs text-neutral-400">Google login & remote storage</div>
                  </div>
                </button>
              </div>
            )}
          </div>

        </div>
      </header>

      {/* ────────────────── MAIN SCREEN ────────────────── */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6">

        {/* ═══════════ TAB 1: TASK FEED ═══════════ */}
        {activeTab === 'feed' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            
            {/* Primary Column: Input & Feed */}
            <div className="lg:col-span-8 flex flex-col gap-6">

              {/* Input Box */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 shadow-lg">
                <div className="relative">
                  <input 
                    type="text" 
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddTask()}
                    placeholder="Add a task or thought..."
                    className="w-full bg-black text-white placeholder-neutral-500 text-base px-4 py-3.5 rounded-xl border border-neutral-800 focus:outline-none focus:border-white transition"
                  />
                </div>

                <div className="flex items-center justify-between pt-3.5 mt-1">
                  <div className="flex items-center gap-2">
                    <button 
                      title="Add Voice Memo"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-sm font-medium border border-neutral-800 transition"
                    >
                      <Mic size={16} />
                      <span>Voice</span>
                    </button>

                    <button 
                      title="Add Screenshot"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-sm font-medium border border-neutral-800 transition"
                    >
                      <ImageIcon size={16} />
                      <span>Image</span>
                    </button>

                    <button 
                      title="Attach Document"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white text-sm font-medium border border-neutral-800 transition"
                    >
                      <Paperclip size={16} />
                      <span>Document</span>
                    </button>

                    <button 
                      title="Append to existing task"
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white text-sm font-medium border border-neutral-800 transition"
                    >
                      <Hash size={15} />
                      <span>Append</span>
                    </button>
                  </div>

                  <button 
                    onClick={handleAddTask}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white text-black hover:bg-neutral-200 font-bold text-sm shadow transition"
                  >
                    <Plus size={16} />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {/* Feed List */}
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xl font-bold tracking-tight text-white">Top Focus</h2>
                  <span className="text-xs text-neutral-400 font-mono">
                    Sorted by relevance
                  </span>
                </div>

                <div className="flex flex-col gap-4">
                  {tasks.map((task) => (
                    <article 
                      key={task.id}
                      className="bg-neutral-950 border border-neutral-800 hover:border-neutral-700 rounded-2xl p-5 transition flex gap-4 group"
                    >
                      {/* Upvote / Downvote Controls */}
                      <div className="flex flex-col items-center justify-start bg-black p-2 rounded-xl border border-neutral-800 min-w-[48px]">
                        <button 
                          onClick={() => handleVote(task.id, 1)}
                          title="Upvote (Boost)"
                          className="p-1.5 rounded-lg hover:bg-neutral-900 text-neutral-400 hover:text-white transition"
                        >
                          <ArrowUp size={18} />
                        </button>
                        <span className="font-mono font-bold text-sm py-1.5 text-white">
                          {task.voteCount > 0 ? `+${task.voteCount}` : task.voteCount}
                        </span>
                        <button 
                          onClick={() => handleVote(task.id, -1)}
                          title="Downvote (Lower rank)"
                          className="p-1.5 rounded-lg hover:bg-neutral-900 text-neutral-400 hover:text-white transition"
                        >
                          <ArrowDown size={18} />
                        </button>
                      </div>

                      {/* Card Content */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-white text-black font-bold">
                              #{task.rank}
                            </span>
                            <span className="text-sm text-neutral-400 flex items-center gap-1.5">
                              <Clock size={13} /> {task.timeAgo}
                            </span>
                            <span className="text-xs text-neutral-400 font-mono">
                              Score: {task.score}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button 
                              onClick={() => setActiveTab('workstation')}
                              title="Open Workstation"
                              className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent hover:border-neutral-800 transition"
                            >
                              <Maximize2 size={16} />
                            </button>
                            <button 
                              title="Mark Complete"
                              className="p-2 rounded-xl text-neutral-400 hover:text-white hover:bg-neutral-900 border border-transparent hover:border-neutral-800 transition"
                            >
                              <CheckCircle2 size={18} />
                            </button>
                          </div>
                        </div>

                        <h3 className="text-lg font-bold text-white mt-2 leading-snug">
                          {task.title}
                        </h3>

                        {/* Media Badges */}
                        <div className="flex items-center gap-2.5 mt-3 flex-wrap">
                          {task.hasAudio && (
                            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-200 text-xs font-medium">
                              <Mic size={14} />
                              <span>Voice Note (0:24)</span>
                            </div>
                          )}
                          {task.hasPdf && (
                            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-200 text-xs font-medium">
                              <FileText size={14} />
                              <span>Warranty_Doc.pdf</span>
                            </div>
                          )}
                          {task.hasImage && (
                            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-neutral-900 border border-neutral-800 text-neutral-200 text-xs font-medium">
                              <ImageIcon size={14} />
                              <span>Receipt.png</span>
                            </div>
                          )}
                          {task.tags.map((t) => (
                            <span key={t} className="text-xs text-neutral-400 bg-neutral-900 px-2 py-1 rounded-md border border-neutral-800">
                              #{t}
                            </span>
                          ))}
                        </div>

                        {/* Subtasks */}
                        {task.checklists.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-neutral-800/80 space-y-2">
                            {task.checklists.map((sub, i) => (
                              <div key={i} className="flex items-center gap-2.5 text-sm text-neutral-300">
                                <input 
                                  type="checkbox" 
                                  checked={sub.done} 
                                  onChange={() => handleToggleCheck(task.id, i)}
                                  className="h-4 w-4 rounded border-neutral-700 bg-black text-white focus:ring-0 cursor-pointer" 
                                />
                                <span className={sub.done ? 'line-through text-neutral-400' : ''}>
                                  {sub.title}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                      </div>
                    </article>
                  ))}
                </div>

              </div>

            </div>

            {/* Side Column: Workstation & Vault Quick Peek */}
            <div className="lg:col-span-4 flex flex-col gap-6">
              
              {/* Workstation Peek */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                  <h3 className="font-bold text-base text-white">Workstation</h3>
                  <button 
                    onClick={() => setActiveTab('workstation')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white underline"
                  >
                    Open Full
                  </button>
                </div>
                <p className="text-sm text-neutral-400 leading-relaxed">
                  Focus workspace with split-screen view: write notes and checklists on the left while viewing PDFs, images, or audio on the right.
                </p>
                <div className="p-3 bg-black rounded-xl border border-neutral-800 text-xs text-neutral-400 flex items-center justify-between">
                  <span>Active task: Car AC Overhaul</span>
                  <span className="font-mono text-white">Phase 2 / 3</span>
                </div>
              </div>

              {/* Vault Peek */}
              <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                  <h3 className="font-bold text-base text-white">Vault</h3>
                  <button 
                    onClick={() => setActiveTab('vault')}
                    className="text-xs font-semibold text-neutral-400 hover:text-white underline"
                  >
                    View All
                  </button>
                </div>
                <p className="text-sm text-neutral-400 leading-relaxed">
                  All media files, audio recordings, documents, and links saved across all tasks.
                </p>
                <div className="grid grid-cols-3 gap-2 text-center text-xs mt-1">
                  <div className="p-3 bg-black rounded-xl border border-neutral-800">
                    <div className="font-bold text-white text-base">12</div>
                    <div className="text-neutral-400 text-xs mt-0.5">Voice</div>
                  </div>
                  <div className="p-3 bg-black rounded-xl border border-neutral-800">
                    <div className="font-bold text-white text-base">8</div>
                    <div className="text-neutral-400 text-xs mt-0.5">Docs</div>
                  </div>
                  <div className="p-3 bg-black rounded-xl border border-neutral-800">
                    <div className="font-bold text-white text-base">19</div>
                    <div className="text-neutral-400 text-xs mt-0.5">Images</div>
                  </div>
                </div>
              </div>

            </div>

          </div>
        )}

        {/* ═══════════ TAB 2: WORKSTATION VIEW ═══════════ */}
        {activeTab === 'workstation' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 min-h-[600px] flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Workstation</h2>
                <p className="text-sm text-neutral-400 mt-1">Dedicated focus canvas for complex & multi-day tasks</p>
              </div>
              <button 
                onClick={() => setActiveTab('feed')}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-sm font-semibold transition"
              >
                Back to Feed
              </button>
            </div>

            {/* Split Screen Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1">
              
              {/* Left Pane: Notes & Checkpoints */}
              <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                  <h3 className="font-bold text-base text-white">Notes & Checkpoints</h3>
                  <span className="text-xs text-neutral-400">Markdown enabled</span>
                </div>
                <textarea 
                  placeholder="Type notes, execution steps, or thoughts for this task..."
                  rows={10}
                  defaultValue={`# Fix Car AC Compressor\n- Called AutoRepair on 4th Oct, estimate $280 for labour.\n- Need to supply OEM part #4421.\n\n### Phases:\n[x] Diagnosis & quote\n[ ] Order replacement parts\n[ ] Bring to mechanic`}
                  className="w-full bg-neutral-950 text-white placeholder-neutral-600 text-sm p-4 rounded-xl border border-neutral-800 focus:outline-none focus:border-white font-mono leading-relaxed resize-none"
                />
              </div>

              {/* Right Pane: Reference Dock */}
              <div className="bg-black border border-neutral-800 rounded-xl p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                  <h3 className="font-bold text-base text-white">Reference Dock</h3>
                  <span className="text-xs text-neutral-400">Attached files & audio</span>
                </div>
                <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-neutral-800 rounded-xl p-8 text-center text-neutral-400 text-sm">
                  <FileText size={32} className="text-neutral-500 mb-2" />
                  <p className="font-medium text-white">Warranty_Document_2025.pdf</p>
                  <p className="text-xs text-neutral-400 mt-1">Side-by-side preview dock</p>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* ═══════════ TAB 3: VAULT VIEW ═══════════ */}
        {activeTab === 'vault' && (
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-6 min-h-[600px] flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Vault</h2>
                <p className="text-sm text-neutral-400 mt-1">Search and manage all files, recordings, and information</p>
              </div>
              <button 
                onClick={() => setActiveTab('feed')}
                className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-xl text-sm font-semibold transition"
              >
                Back to Feed
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-black border border-neutral-800 rounded-xl p-5">
                <h4 className="font-bold text-white text-base mb-2">Voice Memos</h4>
                <p className="text-sm text-neutral-400">12 audio notes saved across tasks</p>
              </div>
              <div className="bg-black border border-neutral-800 rounded-xl p-5">
                <h4 className="font-bold text-white text-base mb-2">Documents & PDFs</h4>
                <p className="text-sm text-neutral-400">8 documents attached</p>
              </div>
              <div className="bg-black border border-neutral-800 rounded-xl p-5">
                <h4 className="font-bold text-white text-base mb-2">Screenshots & Media</h4>
                <p className="text-sm text-neutral-400">19 images and diagrams</p>
              </div>
            </div>
          </div>
        )}

      </main>

    </div>
  );
}
