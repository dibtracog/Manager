# Product Requirements Document (PRD)
## Personal Task & Knowledge Operating System (Manager)

**Target Hosting:** Vercel  
**Phase 1 Architecture:** 100% Offline, Local-First (Browser Storage / IndexedDB)  
**Phase 2 Architecture:** Cloud Sync (Supabase PostgreSQL, Supabase Storage, Google OAuth)  
**Status:** Approved for Implementation Planning  
**Last Updated:** 2026-10-04  

---

## 1. Executive Summary & Vision

### 1.1 The Vision
A lightweight, aesthetically pleasing, personal task and information operating system that feels as engaging as a social media feed to browse, takes less than 3 seconds to capture thoughts into, and eliminates the decision fatigue of traditional to-do lists.

### 1.2 Core Philosophy
- **Zero Input Gatekeeping:** Never force the user to pick priority levels, categories, or folders at capture time.
- **Zero Vagueness:** Every task carries its full multimodal context (voice notes, PDFs, images, checklists) inside it.
- **Algorithmic Prioritization:** Tasks are ranked on a social-media-style feed using hard metadata (information weight, momentum, time decay, and upvotes/downvotes) rather than manual grading.
- **Two-Layer Depth:** A reflexive daily feed (Layer 1) on top, backed by a deep execution workstation and macro horizon (Layer 2) underneath.

---

## 2. Problem Statement & Scope Boundaries

### 2.1 Explicit Boundaries: What This System Solves vs. Ignores
- **Calendar & Fixed Events (Excluded):** The user already has a custom calendar solving date/time appointments. This app does **not** duplicate calendar scheduling.
- **Tasks (Included):**
  - Handles single-day and multi-day tasks.
  - Accommodates atomic chores vs. multi-step complex projects.
  - Distinguishes high-impact work from tertiary backlog items without cluttering the screen.
- **Information & Knowledge (Included):**
  - Manages diverse multimodal formats: Text (short and long), Images/Screenshots, PDFs/Documents, Audio/Voice memos, and Videos.
  - Solves the lifecycle problem: Easily captures, links directly to tasks, categorizes without nested folders, and enables effortless pruning/merging to remove redundancies.

---

## 3. System Architecture: The Two-Layer Paradigm

```
┌────────────────────────────────────────────────────────────────────────┐
│                        LAYER 1: THE PULSE (DAILY)                      │
│   • Input: Omnimodal Quick Dump (3-sec capture, mic, screenshot paste) │
│   • Social Controls: Upvote (▲) / Downvote (▼) / Check Off (✔)        │
│   • Display: Algorithmic Feed (Top 5–7 cards ranked by Formula R)      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    │ (Click card to expand Studio /
                                    │  Toggle to Macro Horizon)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                   LAYER 2: THE STUDIO & THE HORIZON (DEEP)             │
│   • Input: Split-Pane Canvas, Phased Roadmaps, Blocker State Machine   │
│   • Display: Multi-Day Project Horizon, Domain Clusters, Media Vault   │
│   • Refinement: Append-to-Existing, Drag-to-Merge Cards, Media Purge   │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Layer 1 Detailed Specifications: The Daily Pulse

### 4.1 Frictionless Omnimodal Capture
- **Global Shortcut:** `Ctrl+K` or floating quick-action button.
- **Capture Inputs:**
  - **Text Title:** Type and press Enter.
  - **In-Browser Audio Recording:** 1-tap microphone button to record audio via browser MediaStream API. Stores compressed audio blob with instant waveform preview.
  - **Clipboard Image Paste:** Direct `Ctrl+V` pastes images/screenshots into the task without saving files to the desktop first.
  - **File Drag-and-Drop:** Drag PDFs, documents, or media straight into the modal.
  - **Video Links:** Pasting a YouTube, Loom, or Drive link auto-detects and embeds a responsive video player.

### 4.2 The Social-Media-Style Feed Experience
- **Visual Presentation:** A sleek, vertical feed displaying the **top 5–7 ranked cards**.
- **Inline Card Capabilities:**
  - Play attached voice notes directly from the card.
  - View image thumbnails and PDF badges.
  - Check off subtasks directly on the card.
- **Feed Interactions (Social Voting):**
  - **▲ Upvote:** Explicitly boosts relevance score ($+3.0$) and refreshes the decay timer, keeping the card at the top of the feed.
  - **▼ Downvote:** Suppresses the card's score ($-4.0$), immediately pushing it down or off today's top feed without deleting it.
  - **✔ Check Off / Done:** Completes the task with a smooth completion animation, archiving it from the active feed.

### 4.3 The Offline Mathematical Ranking Formula ($R$)
Runs 100% locally in the browser in $<1$ ms on page load. Zero external AI, zero APIs, zero internet required.

$$\text{Relevance Score } (R) = \left( W + M + V \right) \times T$$

Where:
1. **$W$ (Information Weight — Effort signals importance):**
   - Base Score: $+1.0$
   - Voice Memo Attached: $+3.0$
   - PDF / Document Attached: $+2.5$
   - Image / Screenshot Attached: $+1.5$
   - Checklist Sub-items: $+0.5 \times N$ (where $N$ is count of checklist items)
   - Text Length Bonus: $+0.5$ to $+1.5$ for detailed descriptions.
2. **$M$ (Momentum Bonus — The Zeigarnik Effect):**
   - $+3.0$ if the task has a checklist and at least 1 item is marked complete.
3. **$V$ (Social Vote Net Balance):**
   - $+3.0$ per Upvote (▲).
   - $-4.0$ per Downvote (▼).
4. **$T$ (Time Decay Curve):**
   $$\Delta t = \text{hours since last interaction}$$
   $$T = \frac{1}{\left(1 + \frac{\Delta t}{36}\right)^{0.8}}$$
   - Day 0–1: $T \approx 1.0 \rightarrow 0.8$ (Hot, guaranteed presence).
   - Day 2–4: $T \approx 0.6 \rightarrow 0.4$ (Steady).
   - Day 7+: $T < 0.25$ (Naturally cools down into the archive without manual deletion).

---

## 5. Layer 2 Detailed Specifications: The Studio & The Horizon

### 5.1 Deep Input: "The Task Studio"
Expanding any card transitions smoothly into a full two-pane workspace:
- **Left Column (Action & Checkpoints):**
  - Rich Markdown notes editor.
  - **Phased Roadmaps:** Supports phased progression for complex/multi-day tasks (e.g. *Phase 1: Research* $\rightarrow$ *Phase 2: Execution* $\rightarrow$ *Phase 3: Delivery*). The Layer 1 feed only surfaces the active step of the current phase.
- **Right Column (Interactive Reference Dock):**
  - **PDF Viewer:** Read pages side-by-side with your checklist.
  - **Audio Scrubber:** Listen to voice memos with pause and timestamped note anchors.
  - **Image Zoom:** Full-resolution image inspection.
  - **Video Player:** Embedded player for Loom, YouTube, or uploaded short clips.
- **Cognitive State Flags:**
  - `🟢 Active / Ready`: Immediate focus.
  - `⏳ Blocked / Waiting`: Flags dependencies (e.g. "Waiting on email reply"). Automatically applies a temporary suppression penalty in Layer 1 so it doesn't clutter daily sightlines.
  - `🎯 Milestone`: Flags major multi-day goals.

### 5.2 Macro Display: The Horizon, Clusters & Vault
- **The Project Horizon:** A visual dashboard displaying all active multi-day initiatives, showing percentage completion bars and active phase milestones.
- **Domain Clusters:** Automatic grouping by life areas (e.g. `⚡ Dev`, `🚗 Auto/Home`, `💼 Finance`, `🌱 Health`) via lightweight tags, eliminating rigid folder trees.
- **Unified Media Vault:** A dedicated asset gallery organizing all voice recordings, PDFs, screenshots, and videos across all tasks into searchable, filterable tabs.

---

## 6. Information Refinement & Redundancy Management

### 6.1 "Append to Existing" Quick Capture
- When capturing a note or voice memo, typing `#` or searching an existing task provides an instant action: `↳ Append to [Task Name]`. New info merges into the existing card rather than spawning a duplicate.

### 6.2 "Drag-to-Merge" Mechanic
- Dragging one card over another in the dashboard presents a confirmation to merge them. The system combines notes, checklists, and attachments into a unified master task.

### 6.3 Post-Completion Media Purge
- Upon checking off a completed task, a subtle prompt allows the user to:
  - *Keep notes & text history, but purge heavy temporary media (large PDFs/videos)* to reclaim local storage.

---

## 7. Habit Formation & Proactive Recall

### 7.1 The 60-Second Morning Kickoff
- On the first app load of each day, an ambient welcome modal presents the **Top 3 items** selected by the algorithm: *"Here is your focus for today. Ready?"* Users can upvote, downvote, or begin immediately.

### 7.2 Ambient Browser Tab Indicator
- Dynamic tab title badge: `(3) Manager • Top 3 Ready` to keep awareness alive without requiring constant tab switching.

### 7.3 Optional Browser Notifications
- Native Web Notifications API triggers an optional daily focus reminder at a configurable morning hour.

---

## 8. Technical Architecture & Data Strategy

### 8.1 Technology Stack
- **Framework:** Next.js (App Router) or React + Vite, deployed statically on Vercel.
- **Styling:** Tailwind CSS + Radix UI / Lucide Icons for high-craft, keyboard-accessible aesthetics.
- **Local Storage (Phase 1):** IndexedDB via `Dexie.js`:
  - Handles hundreds of megabytes of binary Blobs (audio clips, PDFs, images).
  - Fast indexed queries and reactive live updates.
- **Cloud Evolution (Phase 2):**
  - Database: Supabase PostgreSQL.
  - Media Storage: Supabase Storage Buckets.
  - Authentication: Supabase Auth with Google OAuth.

### 8.2 Entity Data Model (TypeScript Definition)

```typescript
export type TaskState = 'active' | 'blocked' | 'completed' | 'archived';

export interface Subtask {
  id: string;
  phaseIndex: number;          // 0 = Phase 1, 1 = Phase 2, etc.
  title: string;
  isDone: boolean;
}

export interface Attachment {
  id: string;
  type: 'audio' | 'image' | 'pdf' | 'video_link' | 'video_file';
  name: string;
  blobData?: Blob;             // IndexedDB local storage
  url?: string;                // Video link or Supabase S3 URL
  createdAt: number;
}

export interface TaskCard {
  id: string;
  title: string;
  bodyMarkdown: string;
  tags: string[];              // e.g. ['finance', 'car']
  state: TaskState;
  
  // Complexity & Phasing
  isMultiDay: boolean;
  phases?: string[];           // e.g. ['Gather', 'Execute', 'Deliver']
  subtasks: Subtask[];
  attachments: Attachment[];
  
  // Algorithmic Signals
  voteScore: number;           // Upvotes (+3) / Downvotes (-4)
  createdAt: number;
  lastInteractedAt: number;
  completedAt?: number;
}
```

### 8.3 Data Safety & Backup (Local $\rightarrow$ Cloud Bridge)
- **1-Click Local Backup:** Export complete state to `manager-backup.json` (including base64-encoded or zipped media blobs).
- **1-Click Local Restore:** Import backup file into any browser session.
- **Cloud Migration Engine:** Seamlessly uploads local IndexedDB items and blobs into Supabase when upgrading to Phase 2.

---

## 9. Verification & Completeness Matrix

| Requirement from User Problem Statement | Addressed Section | Verification Criteria |
|---|---|---|
| Difficult to organize, prioritize, and remember | Sections 4.2, 4.3, 7.1 | Social feed + Ranking formula ($R$) + Morning kickoff |
| Keep separate from calendar dates/events | Section 2.1 | Excludes fixed-time calendar duplication |
| Multi-day vs. single-day tasks | Sections 5.1, 5.2 | Phased roadmaps + Project Horizon pipeline |
| Complex vs. easy tasks | Sections 4.1, 5.1 | Quick 1-line cards vs. Split-pane Task Studio |
| High importance vs. tertiary backlog | Sections 4.2, 4.3 | Top 5–7 feed threshold; tertiary items decay into archive |
| Information categorization & retrieval | Sections 5.1, 5.2 | Domain clusters + Unified Media Vault gallery |
| Deletion, refinement & removing redundancies | Sections 6.1, 6.2, 6.3 | "Append to Existing", "Drag-to-Merge", Media purge |
| Multimodal info (text, images, audio, PDFs, video) | Sections 4.1, 5.1, 6.2 | Voice recorder, image paste, PDF dock, video embed |
| Short vs. very long information | Sections 4.1, 5.1 | Quick card preview $\rightarrow$ expandable Markdown notes |
| Hosted on Vercel with browser storage first | Sections 1, 8.1, 8.3 | Static Vercel build, Dexie IndexedDB, JSON backup |
| Scalable to Google Login + Supabase | Sections 1, 8.1, 8.3 | Data Access Layer, Supabase migration schema |
| Habit-forming, attractive, frictionless UX | Sections 1.2, 4.2, 7.1 | Social Upvote/Downvote feed, Morning Kickoff, Dark/Light theme |
