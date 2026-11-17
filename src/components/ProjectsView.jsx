import React, { useMemo, useState } from 'react';
import { FolderKanban, Hash, Pin, Hourglass, Target, Repeat, ChevronDown, ChevronRight, Layers } from 'lucide-react';
import {
  getAllSteps,
  getActivePhase,
  hasRealPhases,
  isPinned,
  isTaskWaiting,
  TASK_STATES,
  repeatBadge,
} from '../lib/taskModel.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const CLUSTER_PREVIEW = 6;

function progressOf(task) {
  const steps = getAllSteps(task);
  const done = steps.filter(s => s.done).length;
  return { done, total: steps.length, pct: steps.length ? Math.round((done / steps.length) * 100) : 0 };
}

/** A task counts as a project when it's multi-step: phases, 3+ steps, or a milestone. */
function isProject(task) {
  return hasRealPhases(task) || getAllSteps(task).length >= 3 || task.state === TASK_STATES.milestone;
}

function StateIcons({ task }) {
  return (
    <span className="inline-flex items-center gap-1.5 shrink-0">
      {isPinned(task) && <Pin size={11} className="text-white" />}
      {isTaskWaiting(task) && <Hourglass size={11} className="text-sky-300" />}
      {task.state === TASK_STATES.milestone && <Target size={11} className="text-amber-300" />}
      {task.repeat && <Repeat size={11} className="text-violet-300" title={repeatBadge(task.repeat)} />}
    </span>
  );
}

function ProgressBar({ pct, className = '' }) {
  return (
    <div className={`w-full bg-neutral-900 h-1.5 rounded-full overflow-hidden ${className}`}>
      <div className="bg-white h-full transition-all duration-300" style={{ width: `${pct}%` }} />
    </div>
  );
}

function ProjectCard({ task, onOpen }) {
  const { done, total, pct } = progressOf(task);
  const active = getActivePhase(task);
  const nextStep = (active ? active.phase.subtasks : getAllSteps(task)).find(s => !s.done);
  return (
    <button
      onClick={() => onOpen(task.id)}
      className="text-left bg-black border border-neutral-800 hover:border-neutral-600 rounded-xl p-4 flex flex-col gap-3 transition"
    >
      <div className="flex items-start justify-between gap-3">
        <h4 className="font-semibold text-sm text-white leading-snug line-clamp-2">{task.title}</h4>
        <StateIcons task={task} />
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-[11px] text-neutral-400">
          <span className="truncate">
            {active
              ? `Phase ${active.index + 1}/${active.total} · ${active.phase.name}`
              : total > 0 && done === total ? 'All steps done' : `${total} step${total === 1 ? '' : 's'}`}
          </span>
          <span className="font-mono text-white shrink-0 ml-2">{total ? `${pct}%` : '—'}</span>
        </div>
        <ProgressBar pct={pct} />
      </div>
      {nextStep && (
        <p className="text-xs text-neutral-400 truncate">
          <span className="text-neutral-500">Next:</span> {nextStep.title}
        </p>
      )}
      {task.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {task.tags.slice(0, 4).map(t => (
            <span key={t} className="text-[10px] text-neutral-400 bg-neutral-900 border border-neutral-800 px-1.5 py-0.5 rounded">#{t}</span>
          ))}
        </div>
      )}
    </button>
  );
}

function ClusterCard({ cluster, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const visible = expanded ? cluster.tasks : cluster.tasks.slice(0, CLUSTER_PREVIEW);
  return (
    <div className="bg-black border border-neutral-800 rounded-xl flex flex-col">
      <button
        onClick={() => setCollapsed(c => !c)}
        className="flex items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={!collapsed}
      >
        <span className="flex items-center gap-2 min-w-0">
          {collapsed ? <ChevronRight size={14} className="text-neutral-500" /> : <ChevronDown size={14} className="text-neutral-500" />}
          <span className="font-semibold text-sm text-white truncate">
            {cluster.tag ? `#${cluster.tag}` : 'Untagged'}
          </span>
        </span>
        <span className="text-[11px] text-neutral-500 shrink-0">
          {cluster.tasks.length} active{cluster.doneThisWeek ? ` · ${cluster.doneThisWeek} done this week` : ''}
        </span>
      </button>
      {!collapsed && (
        <div className="px-2 pb-2 flex flex-col gap-1">
          {visible.map(task => {
            const { total, pct } = progressOf(task);
            return (
              <button
                key={task.id}
                onClick={() => onOpen(task.id)}
                className="flex items-center gap-3 px-2.5 py-2.5 rounded-lg hover:bg-neutral-900 text-left transition"
              >
                <span className="flex-1 min-w-0 text-xs text-neutral-200 truncate">{task.title}</span>
                <StateIcons task={task} />
                {total > 0 && (
                  <span className="w-14 shrink-0 flex items-center gap-1.5">
                    <ProgressBar pct={pct} className="h-1" />
                  </span>
                )}
              </button>
            );
          })}
          {cluster.tasks.length > CLUSTER_PREVIEW && (
            <button
              onClick={() => setExpanded(e => !e)}
              className="text-[11px] text-neutral-400 hover:text-white px-2.5 py-2 text-left"
            >
              {expanded ? 'Show less' : `Show all ${cluster.tasks.length}`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The big picture: multi-step projects with progress, and every active task
 * grouped by tag ("life areas").
 */
export default function ProjectsView({ tasks, onOpenTask }) {
  const { projects, clusters } = useMemo(() => {
    const now = Date.now();
    const active = tasks.filter(t => !t.completed);

    const projects = active
      .filter(isProject)
      .sort((a, b) =>
        (isPinned(b) - isPinned(a)) ||
        ((b.state === TASK_STATES.milestone) - (a.state === TASK_STATES.milestone)) ||
        ((b.lastInteractedAt || 0) - (a.lastInteractedAt || 0)));

    const byTag = new Map();
    const add = (tag, task) => {
      if (!byTag.has(tag)) byTag.set(tag, { tag, tasks: [], doneThisWeek: 0 });
      byTag.get(tag).tasks.push(task);
    };
    active.forEach(task => {
      if (task.tags?.length) task.tags.forEach(tag => add(tag, task));
      else add(null, task);
    });
    tasks
      .filter(t => t.completed && t.completedAt && now - t.completedAt < WEEK_MS)
      .forEach(t => (t.tags?.length ? t.tags : [null]).forEach(tag => {
        if (byTag.has(tag)) byTag.get(tag).doneThisWeek++;
      }));

    const clusters = [...byTag.values()]
      .map(c => ({ ...c, tasks: c.tasks.sort((a, b) => (b.lastInteractedAt || 0) - (a.lastInteractedAt || 0)) }))
      .sort((a, b) => (a.tag === null) - (b.tag === null) || b.tasks.length - a.tasks.length);

    return { projects, clusters };
  }, [tasks]);

  const hasTags = clusters.some(c => c.tag);

  return (
    <div className="flex flex-col gap-6">
      {/* Projects */}
      <section className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2"><FolderKanban size={18} /> Projects</h2>
          <span className="text-xs text-neutral-500">{projects.length} in progress</span>
        </div>
        {projects.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {projects.map(task => <ProjectCard key={task.id} task={task} onOpen={onOpenTask} />)}
          </div>
        ) : (
          <p className="text-sm text-neutral-500 border border-dashed border-neutral-800 rounded-xl p-6 text-center">
            No multi-step projects yet. Add phases or a few steps to a task in the Workstation, or mark it as a Milestone.
          </p>
        )}
      </section>

      {/* Clusters */}
      <section className="bg-neutral-950 border border-neutral-800 rounded-2xl p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2"><Layers size={18} /> By area</h2>
          <span className="text-xs text-neutral-500 flex items-center gap-1"><Hash size={11} /> grouped by tag</span>
        </div>
        {!hasTags && (
          <p className="text-xs text-neutral-500 -mt-1">
            Tip: add tags to tasks in the Workstation (or type #home, #dev… when capturing) to group them into areas.
          </p>
        )}
        {clusters.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
            {clusters.map(c => <ClusterCard key={c.tag ?? '__untagged'} cluster={c} onOpen={onOpenTask} />)}
          </div>
        ) : (
          <p className="text-sm text-neutral-500 text-center py-6">No active tasks.</p>
        )}
      </section>
    </div>
  );
}
