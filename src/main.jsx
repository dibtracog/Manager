import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { registerServiceWorker, isChunkLoadError, reloadForUpdate } from './lib/appUpdate.js';
import { getAllTasksFromDB, getAllVaultAssetsFromDB } from './db.js';
import { buildBackupBlob, downloadBlob } from './lib/backup.js';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, backup: 'idle' }; // backup: idle | working | done | failed
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('App Error caught by boundary:', error, errorInfo);
    // A file from an older version is gone (new deploy): just reload once
    if (isChunkLoadError(error)) reloadForUpdate();
  }

  // Reads straight from this device's storage, so it works even when the app won't open
  downloadBackup = async () => {
    this.setState({ backup: 'working' });
    try {
      const [tasks, vault] = await Promise.all([getAllTasksFromDB(), getAllVaultAssetsFromDB()]);
      const blob = await buildBackupBlob(tasks, vault);
      downloadBlob(blob, `manager-backup-${new Date().toISOString().split('T')[0]}.json`);
      this.setState({ backup: 'done' });
    } catch (err) {
      console.error('Rescue backup failed:', err);
      this.setState({ backup: 'failed' });
    }
  };

  render() {
    if (this.state.hasError) {
      const { backup } = this.state;
      return (
        <div className="min-h-screen bg-black text-white flex flex-col items-center justify-center p-6 text-center font-sans">
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl p-7 max-w-md w-full shadow-2xl flex flex-col items-center gap-4">
            <div className="h-11 w-11 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 font-bold text-lg">
              !
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-white">Something went wrong</h2>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Your tasks and files are safe on this device. Try again, or download a backup first if you're worried.
              </p>
            </div>
            <div className="p-3 bg-black rounded-lg border border-neutral-900 text-[11px] font-mono text-neutral-500 text-left w-full overflow-x-auto">
              {this.state.error?.message || 'Unknown error'}
            </div>
            <div className="grid grid-cols-2 gap-2 w-full">
              <button
                onClick={() => this.setState({ hasError: false, error: null })}
                className="px-4 py-2.5 rounded-xl bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition"
              >
                Try again
              </button>
              <button
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-xl border border-neutral-800 text-neutral-200 font-semibold text-xs hover:border-neutral-600 hover:text-white transition"
              >
                Reload app
              </button>
            </div>
            <button
              onClick={this.downloadBackup}
              disabled={backup === 'working'}
              className="w-full px-4 py-2.5 rounded-xl border border-neutral-800 text-neutral-300 font-semibold text-xs hover:border-neutral-600 hover:text-white transition disabled:opacity-60"
            >
              {backup === 'working' ? 'Preparing backup…'
                : backup === 'done' ? 'Backup downloaded ✓'
                  : backup === 'failed' ? "Couldn't read the data. Try again"
                    : 'Download backup'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Offline support / installability (production builds only), plus a
// "new version ready" notice and recovery from files removed by a deploy.
registerServiceWorker();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
