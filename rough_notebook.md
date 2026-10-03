# Complete Rough Notebook: Personal Task & Knowledge OS

**Philosophy:** 
- **Layer 1 (The Pulse):** Reflexive capture, instant media, offline Instagram-style algorithmic feed.
- **Layer 2 (The Studio & Horizon):** Split-pane deep workstation, phased milestones, domain clusters, media vault.
- **The Core Engine:** 100% local, offline mathematical ranking formula ($R$).

---

## 1. Problem Statement Audit & Gap Analysis

Let's review the original requirements against the current architecture to ensure zero blind spots:

| Requirement from Problem Statement | Status | How It Is Addressed |
|---|---|---|
| **Managing Tasks (Single-day vs Multi-day)** | ✅ Solved | Single-day = atomic checklist; Multi-day = Phased roadmaps in Task Studio. |
| **Task Complexity (Complex vs Easy)** | ✅ Solved | Easy = 1-line card; Complex = Split-pane Studio with milestones. |
| **Task Prioritization (Critical vs Tertiary)** | ✅ Solved | Offline Relevance Formula ($R$) automatically bubbles top 5–7 cards; tertiary tasks cool down via time decay ($T$). |
| **No-Friction Capture + No Vagueness** | ✅ Solved | Quick 3-sec capture + attached media tray (voice memos, PDFs, photos directly on task). |
| **Multimodal Info (Text, Images, Audio, PDFs)**| ✅ Solved | Embedded in-browser voice recorder, image paste, PDF previewer in IndexedDB. |
| **Videos (Local & Links)** | ⚠️ *Added in Section 5* | Strategy for video files & video embeds (YouTube, Loom, MP4s) without blowing browser storage. |
| **Refining Info & Removing Redundancies** | ⚠️ *Added in Section 5* | "Append to Existing" capture mode & 1-click "Merge Cards" mechanic. |
| **Remembering & Habit Formation** | ⚠️ *Added in Section 5* | "Daily 60-Second Kickoff" & Browser Notifications. |
| **Vercel Hosted + Local Storage $\rightarrow$ Supabase** | ✅ Solved | Offline-first IndexedDB $\rightarrow$ Data Access Layer ready for Supabase Auth/Postgres. |

---

## 2. Layer 1: The Daily Pulse (Reflex & Algorithmic Feed)

### A. Input (Frictionless Reflex)
- **Universal Capture Modal (`Ctrl+K` or Float Button):**
  - Type plain title $\rightarrow$ Hit Enter.
  - Mic button $\rightarrow$ record audio $\rightarrow$ attached to task.
  - Clipboard paste (`Ctrl+V`) $\rightarrow$ image attached to task.
  - Drag-and-drop $\rightarrow$ PDF/files attached.
  - Zero priority forms. Zero folder picking.

### B. The Offline Ranking Formula ($R$)
Calculated in the browser on load in $<1$ ms (Zero AI, Zero APIs, 100% Offline):

$$R = (W + M) \times T - S$$

- **$W$ (Information Weight):** Base ($1.0$) + Audio ($+3.0$) + PDF ($+2.5$) + Images ($+1.5$) + Checklist items ($+0.5 \times N$) + Text length.
- **$M$ (Momentum Bonus):** $+3.0$ if at least 1 sub-item is checked off (finishing open loops).
- **$T$ (Time Decay Curve):** Fresh in first 48h ($T \approx 1.0 \rightarrow 0.6$), cools down by Day 7+ ($T < 0.25$) into the archive.
- **$S$ (Feed Controls / Vote Score):** 
  - **▲ Upvote:** Directly boosts the task's relevance ($V = +3.0$) and refreshes the decay timer, keeping it high in the feed.
  - **▼ Downvote:** Suppresses the task's score ($V = -4.0$), pushing it down the feed or off today's top list without deleting it.
  - **✔ Done:** Completes the task and archives it with an optional media purge.

---

## 3. Layer 2: The Studio & The Horizon (Deep Structure)

### A. The Task Studio (Deep Input & Execution)
- **Split-Pane Workstation:** Left side has markdown notes and phased checkpoints; right side is the interactive reference dock (view PDF, inspect image, scrub audio with timestamps).
- **Phased Roadmaps:** Phase 1 (Prep) $\rightarrow$ Phase 2 (Execution) $\rightarrow$ Phase 3 (Wrap-up). Feed only shows the active step of current phase.
- **Cognitive State Flags:** `🟢 Active`, `⏳ Waiting / Blocked`, `🎯 Milestone`. (Blocked tasks automatically vanish from the daily feed).

### B. The Horizon & Vault (Macro Display)
- **Project Horizon:** Visual pipeline of ongoing multi-day initiatives and progress bars.
- **Domain Clusters:** Grouped by life areas (`Dev`, `Home/Car`, `Finance`, `Personal`) without nested folders.
- **Unified Media Vault:** Searchable asset gallery of all voice notes, PDFs, and screenshots across all tasks.

---

## 4. Closing the Remaining Gaps: Refinement, Video & Habits

### A. The Redundancy & Refinement Problem ("De-duplication")
*Problem:* Information changes over time. If you learn something new about an existing project, creating a new card causes duplicate/redundant clutter.
- **"Append / Add to Existing" in Quick Capture:**
  - In the capture box, typing `#` or typing an existing task name gives a 1-click option: `↳ Append note to [Car Maintenance]`.
- **The "Merge Cards" Mechanic:**
  - If you notice two similar cards, drag one onto the other $\rightarrow$ merges their notes, checklists, and attachments into a single master task.
- **One-Click Archive / Purge:**
  - When a task is marked done, an optional "Keep Reference or Delete Media?" prompt lets you keep the text notes while purging heavy temporary files.

### B. The Video Handling Strategy
*Problem:* Storing raw 500MB MP4 files in browser IndexedDB can quickly consume gigabytes of disk space and slow down backups.
- **Video Embeds (Zero Storage Cost):**
  - Pasting a YouTube, Loom, or Google Drive video link automatically renders an inline playable video player without saving any video file locally.
- **Short Video Uploads (Local Storage):**
  - Supports short video clips/screen recordings (e.g. `< 25MB`), stored as compressed WebM/MP4 blobs in IndexedDB.

### C. The Habit Loop ("Remembering Without Stress")
*Problem:* If the user doesn't remember to open the app, tasks remain forgotten.
- **The "60-Second Morning Kickoff":**
  - When you first open the app each day, a friendly greeting shows the Top 3 cards picked by the algorithm with a simple prompt: *"Here is your focus for today. Ready?"*
- **Ambient Browser Tab Indicator:**
  - The browser tab title updates cleanly: `(3) Manager • Top 3 ready`.
- **Optional Web Notifications:**
  - Browser-native local reminder at your chosen hour (e.g. 9:00 AM) if you have active focus items.

### D. Data Safety & The Supabase Evolution
- **Phase 1 (Local):**
  - 1-click "Download Backup" button (`manager-backup.json` + media archive).
  - Works 100% offline, hosted statically on Vercel for 0 cost.
- **Phase 2 (Cloud / Public):**
  - Swap the storage service to Supabase:
    - User Authentication (Google OAuth).
    - Tasks & metadata $\rightarrow$ Supabase Postgres DB.
    - PDFs, Images, Audio, Videos $\rightarrow$ Supabase Storage buckets.
    - Seamless migration: "Import Local Backup into Cloud Account" button.
