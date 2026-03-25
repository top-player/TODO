import { DEFAULT_FILTERS } from "./constants.js";
import { moveTask } from "./dnd.js";
import { filterTasks } from "./filters.js";
import { renderBoardHtml } from "./render.js";
import { sortSingleColumn } from "./sort.js";
import { createDefaultState } from "./state.js";

const STRESS_COLUMN_IDS = ["col_todo", "col_doing", "col_done"];

export const DEFAULT_STRESS_BENCHMARK_PROFILE = Object.freeze({
  seed: 20260325,
  taskCounts: [100, 200, 300],
  warmupRounds: 4,
  rounds: 16
});

function createSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function benchmarkNowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function percentileMs(samples, ratio) {
  if (!Array.isArray(samples) || samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * ratio) - 1));
  return sorted[index];
}

function buildSeededStressState(taskCount, seed) {
  const rng = createSeededRng(seed);
  const state = createDefaultState(new Date("2026-03-25T00:00:00.000Z"));
  const priorities = ["low", "medium", "high"];

  for (let i = 0; i < taskCount; i += 1) {
    const columnId = STRESS_COLUMN_IDS[i % STRESS_COLUMN_IDS.length];
    const id = `stress_${taskCount}_${i}`;
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, i % 60)).toISOString();
    const dueOffset = Math.floor(rng() * 14) - 3;
    const dueDate = i % 7 === 0 ? "" : `2026-03-${String(10 + dueOffset).padStart(2, "0")}T0${(i % 8) + 1}:00`;
    const titleToken = Math.floor(rng() * 1000);

    state.tasks[id] = {
      id,
      title: `Task ${i} token-${titleToken}`,
      description: `Generated task ${i} for deterministic stress benchmark`,
      priority: priorities[Math.floor(rng() * priorities.length)],
      dueDate,
      statusColumnId: columnId,
      createdAt,
      updatedAt: createdAt
    };
    state.columnTaskIds[columnId].push(id);
  }

  state.meta.columnSortModes = {
    col_todo: "priority",
    col_doing: "createdAt",
    col_done: "dueDate"
  };
  state.meta.lastUpdatedAt = "2026-03-25T00:00:00.000Z";
  return state;
}

function runMeasuredOperation({ warmupRounds, rounds, runOnce }) {
  for (let i = 0; i < warmupRounds; i += 1) {
    runOnce(i);
  }

  const samplesMs = [];
  const outputs = [];
  for (let i = 0; i < rounds; i += 1) {
    const startedAt = benchmarkNowMs();
    outputs.push(runOnce(i));
    samplesMs.push(Math.max(0, benchmarkNowMs() - startedAt));
  }

  return {
    samplesMs,
    p50Ms: percentileMs(samplesMs, 0.5),
    p95Ms: percentileMs(samplesMs, 0.95),
    outputs
  };
}

function chooseNonEmptyColumnId(columnTaskIds, preferredColumnId) {
  if (Array.isArray(columnTaskIds[preferredColumnId]) && columnTaskIds[preferredColumnId].length > 0) {
    return preferredColumnId;
  }
  return STRESS_COLUMN_IDS.find((colId) => Array.isArray(columnTaskIds[colId]) && columnTaskIds[colId].length > 0) || null;
}

function simulateMoves(baseState, roundIndex, stepCount = 16) {
  let next = structuredClone(baseState);
  for (let step = 0; step < stepCount; step += 1) {
    const fromPreferred = STRESS_COLUMN_IDS[(roundIndex + step) % STRESS_COLUMN_IDS.length];
    const fromCol = chooseNonEmptyColumnId(next.columnTaskIds, fromPreferred);
    if (!fromCol) break;
    const toCol = STRESS_COLUMN_IDS[(roundIndex + step + 1) % STRESS_COLUMN_IDS.length];
    const fromSize = next.columnTaskIds[fromCol].length;
    const toSize = next.columnTaskIds[toCol].length;
    const fromIndex = (roundIndex * 3 + step) % fromSize;
    const toIndex = toSize === 0 ? null : (roundIndex * 7 + step) % (toSize + 1);
    next = moveTask(next, { fromCol, toCol, fromIndex, toIndex });
  }
  return next;
}

export function runStressBenchmark(config = {}) {
  const seed = Number.isInteger(config.seed) ? config.seed : DEFAULT_STRESS_BENCHMARK_PROFILE.seed;
  const taskCounts = Array.isArray(config.taskCounts) && config.taskCounts.length > 0
    ? config.taskCounts
    : DEFAULT_STRESS_BENCHMARK_PROFILE.taskCounts;
  const warmupRounds = Number.isInteger(config.warmupRounds) && config.warmupRounds >= 0
    ? config.warmupRounds
    : DEFAULT_STRESS_BENCHMARK_PROFILE.warmupRounds;
  const rounds = Number.isInteger(config.rounds) && config.rounds > 0
    ? config.rounds
    : DEFAULT_STRESS_BENCHMARK_PROFILE.rounds;

  const results = taskCounts.map((taskCount, index) => {
    const scenarioSeed = (seed + index * 9973) >>> 0;
    const state = buildSeededStressState(taskCount, scenarioSeed);
    const allTasks = Object.values(state.tasks);
    const allTaskIds = Object.keys(state.tasks);

    const filterRun = runMeasuredOperation({
      warmupRounds,
      rounds,
      runOnce(roundIndex) {
        const keyword = roundIndex % 2 === 0 ? "token" : String((roundIndex + taskCount) % 10);
        const criteria = {
          priority: roundIndex % 3 === 0 ? "high" : "all",
          dueStatus: roundIndex % 4 === 0 ? "upcoming" : "all",
          keyword
        };
        return filterTasks(allTasks, criteria, "2026-03-25").length;
      }
    });

    const sortRun = runMeasuredOperation({
      warmupRounds,
      rounds,
      runOnce(roundIndex) {
        const mode = roundIndex % 3 === 0 ? "priority" : roundIndex % 3 === 1 ? "createdAt" : "dueDate";
        const sorted = sortSingleColumn(state, "col_todo", mode);
        return sorted.columnTaskIds.col_todo[0] || null;
      }
    });

    const moveRun = runMeasuredOperation({
      warmupRounds,
      rounds,
      runOnce(roundIndex) {
        const moved = simulateMoves(state, roundIndex);
        return moved.columnTaskIds.col_done[0] || null;
      }
    });

    const renderHtmlMicroRun = runMeasuredOperation({
      warmupRounds,
      rounds,
      runOnce(roundIndex) {
        const filters = {
          ...DEFAULT_FILTERS,
          keyword: roundIndex % 2 === 0 ? "Task" : "token",
          priority: "all",
          dueStatus: "all"
        };
        return renderBoardHtml(state, allTaskIds, filters, new Set()).length;
      }
    });

    return {
      seed: scenarioSeed,
      taskCount,
      metrics: {
        filterSearch: {
          samplesMs: filterRun.samplesMs,
          p50Ms: filterRun.p50Ms,
          p95Ms: filterRun.p95Ms
        },
        sort: {
          samplesMs: sortRun.samplesMs,
          p50Ms: sortRun.p50Ms,
          p95Ms: sortRun.p95Ms
        },
        moveSimulation: {
          samplesMs: moveRun.samplesMs,
          p50Ms: moveRun.p50Ms,
          p95Ms: moveRun.p95Ms
        },
        renderHtmlMicro: {
          samplesMs: renderHtmlMicroRun.samplesMs,
          p50Ms: renderHtmlMicroRun.p50Ms,
          p95Ms: renderHtmlMicroRun.p95Ms
        }
      },
      determinism: {
        filterSignature: filterRun.outputs,
        sortSignature: sortRun.outputs,
        moveSignature: moveRun.outputs,
        renderSignature: renderHtmlMicroRun.outputs
      }
    };
  });

  return {
    benchmarkType: "micro",
    operationScopes: {
      filterSearch: "task list filtering + keyword search",
      sort: "single-column sort",
      moveSimulation: "pure state move simulation",
      renderHtmlMicro: "renderBoardHtml string generation only"
    },
    seed,
    taskCounts,
    warmupRounds,
    rounds,
    results
  };
}
