"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// apps/web/src/handler.ts
var handler_exports = {};
__export(handler_exports, {
  default: () => handler_default
});
module.exports = __toCommonJS(handler_exports);

// libs/api/core/src/env.ts
var import_dotenv = require("dotenv");
var import_node_path = require("node:path");
if (!process.env["VERCEL"]) {
  const root = process.cwd();
  (0, import_dotenv.config)({ path: (0, import_node_path.resolve)(root, ".env") });
  (0, import_dotenv.config)({ path: (0, import_node_path.resolve)(root, ".env.local"), override: true });
}

// libs/api/core/src/instrument.ts
var Sentry = __toESM(require("@sentry/hono/node"));
Sentry.init({
  dsn: process.env["SENTRY_API_DSN"],
  environment: process.env["VERCEL_ENV"] ?? "development",
  sendDefaultPii: true,
  tracesSampleRate: 1
});

// libs/api/core/src/app.ts
var import_node = require("@sentry/hono/node");
var import_hono4 = require("hono");

// libs/api/core/src/routes/checkpoints.ts
var import_hono = require("hono");

// libs/shared/database/src/lib/client.ts
var import_client = require("@prisma/client");
var globalForPrisma = globalThis;
async function getPrisma() {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new import_client.PrismaClient();
  }
  return globalForPrisma.prisma;
}

// libs/shared/database/src/lib/queries.ts
async function listActiveGoals() {
  const prisma = await getPrisma();
  const goals = await prisma.goal.findMany({
    where: { status: "active" },
    orderBy: { effectiveFrom: "desc" }
  });
  const referenced = /* @__PURE__ */ new Set();
  for (const goal of goals) {
    if (goal.continuesId) referenced.add(goal.continuesId);
    if (goal.supersedesId) referenced.add(goal.supersedesId);
  }
  return goals.filter((goal) => !referenced.has(goal.id));
}
async function getActiveGoalTip() {
  const goals = await listActiveGoals();
  return goals[0] ?? null;
}
async function createGoal(data) {
  const prisma = await getPrisma();
  return prisma.goal.create({
    data: {
      targetMetric: data.targetMetric,
      targetValue: data.targetValue,
      unit: data.unit,
      deadline: data.deadline ?? null,
      note: data.note ?? null,
      effectiveFrom: data.effectiveFrom ?? /* @__PURE__ */ new Date(),
      continuesId: data.continuesId ?? null,
      supersedesId: data.supersedesId ?? null
    }
  });
}
async function updateGoalStatus(id, status) {
  const prisma = await getPrisma();
  return prisma.goal.update({ where: { id }, data: { status } });
}
async function listProgressCheckpoints(take) {
  const prisma = await getPrisma();
  return prisma.checkpoint.findMany({
    orderBy: { periodEnd: "desc" },
    take
  });
}
async function listSummaries() {
  const prisma = await getPrisma();
  return prisma.summary.findMany({
    orderBy: { createdAt: "desc" }
  });
}

// libs/shared/database/src/lib/serialize-progress-checkpoint.ts
function iso(date) {
  return date ? date.toISOString() : null;
}
function readMetricsObject(metricsJson) {
  if (!metricsJson || typeof metricsJson !== "object") {
    return null;
  }
  return metricsJson;
}
function serializeProgressCheckpoint(checkpoint, summary) {
  const metrics = readMetricsObject(checkpoint.metricsJson);
  return {
    id: checkpoint.id,
    type: checkpoint.type,
    periodStart: iso(checkpoint.periodStart),
    periodEnd: iso(checkpoint.periodEnd),
    sessionCount: checkpoint.sessionCount,
    durationS: checkpoint.durationS,
    distanceM: checkpoint.distanceM,
    metricsJson: checkpoint.metricsJson,
    pace: metrics?.["pace"] ?? null,
    milestone: metrics?.["milestone"] ?? null,
    volumeDelta: metrics?.["volumeDelta"] ?? null,
    goalId: checkpoint.goalId,
    goalSnapshot: checkpoint.goalSnapshot,
    sessionId: checkpoint.sessionId,
    createdAt: iso(checkpoint.createdAt),
    summary: summary ? {
      content: summary.content,
      promptVersion: summary.promptVersion,
      smsSentAt: iso(summary.smsSentAt)
    } : void 0
  };
}

// libs/shared/database/src/lib/user.ts
var DEFAULT_USER_ID = "default";
function normalizePhoneE164(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const normalized = trimmed.replace(/[^\d+]/g, "");
  if (!/^\+[1-9]\d{6,14}$/.test(normalized)) {
    return null;
  }
  return normalized;
}
async function getUser() {
  const prisma = await getPrisma();
  return prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    create: { id: DEFAULT_USER_ID },
    update: {}
  });
}
async function updateUser(data) {
  const prisma = await getPrisma();
  return prisma.user.upsert({
    where: { id: DEFAULT_USER_ID },
    create: {
      id: DEFAULT_USER_ID,
      phoneE164: data.phoneE164,
      status: data.status ?? "active"
    },
    update: {
      ...data.phoneE164 !== void 0 ? { phoneE164: data.phoneE164 } : {},
      ...data.status !== void 0 ? { status: data.status } : {}
    }
  });
}

// libs/api/core/src/routes/checkpoints.ts
var checkpointsRoutes = new import_hono.Hono();
checkpointsRoutes.get("/", async (c) => {
  const [checkpoints, summaries] = await Promise.all([
    listProgressCheckpoints(),
    listSummaries()
  ]);
  const byCheckpointId = new Map(
    summaries.map((summary) => [summary.checkpointId, summary])
  );
  return c.json({
    checkpoints: checkpoints.map(
      (checkpoint) => serializeProgressCheckpoint(
        checkpoint,
        byCheckpointId.get(checkpoint.id) ?? null
      )
    )
  });
});

// libs/api/core/src/routes/goals.ts
var import_hono2 = require("hono");

// libs/tracker/core/src/lib/set-goal/abandon-other-active-tips.ts
async function abandonOtherActiveTips(keepId) {
  const tips = await listActiveGoals();
  for (const tip of tips) {
    if (tip.id === keepId) continue;
    await updateGoalStatus(tip.id, "abandoned");
  }
}

// libs/shared/utils/src/lib/goal/goal-constants.ts
var MS_DAY = 24 * 60 * 60 * 1e3;
var MS_WEEK = 7 * MS_DAY;
var DISTANCE_PERIODS = [
  { id: "week", label: "Week", shortLabel: "week", metric: "weekly_distance" },
  {
    id: "month",
    label: "Month",
    shortLabel: "month",
    metric: "monthly_distance"
  },
  { id: "year", label: "Year", shortLabel: "year", metric: "yearly_distance" }
];
var DEADLINE_MONTH_OPTIONS = Array.from(
  { length: 18 },
  (_, index) => {
    const months = index + 1;
    return {
      months,
      label: months === 1 ? "1 month" : `${months} months`
    };
  }
);
var DEFAULT_DISTANCE_PERIOD = "week";

// libs/shared/utils/src/lib/goal/goal-distance.ts
function getDistancePeriod(id) {
  return DISTANCE_PERIODS.find((period) => period.id === id);
}
function isValidRaceDistanceM(distanceM) {
  return Number.isFinite(distanceM) && distanceM >= 400 && distanceM <= 1e5;
}
function isValidVolumeDistanceM(distanceM) {
  return Number.isFinite(distanceM) && distanceM >= 1e3 && distanceM <= 1e6;
}
function isValidDistancePeriod(period) {
  return DISTANCE_PERIODS.some((item) => item.id === period);
}

// libs/shared/utils/src/lib/goal/goal-metric.ts
function goalMetricFromDistanceM(distanceM) {
  return `${Math.round(distanceM)}m_time`;
}
function goalMetricForGoal(input) {
  if (input.type === "race_time") {
    if (input.distanceM == null) {
      throw new Error("distanceM is required for race_time goals");
    }
    return goalMetricFromDistanceM(input.distanceM);
  }
  const period = input.period ?? DEFAULT_DISTANCE_PERIOD;
  const option = getDistancePeriod(period);
  if (!option) {
    throw new Error(`Unknown distance period: ${period}`);
  }
  return option.metric;
}
function unitForGoalType(type) {
  return type === "race_time" ? "seconds" : "meters";
}

// libs/shared/utils/src/lib/goal/goal-deadline.ts
function isValidDeadlineMonths(months) {
  return Number.isInteger(months) && months >= 1 && months <= 18;
}
function addMonths(anchor, months) {
  const result = new Date(anchor.getTime());
  const day = result.getUTCDate();
  result.setUTCMonth(result.getUTCMonth() + months, 1);
  const maxDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, maxDay));
  return result;
}
function deadlineFromMonths(months, anchor = /* @__PURE__ */ new Date()) {
  if (!isValidDeadlineMonths(months)) {
    throw new Error("Deadline must be 1\u201318 months from the start day");
  }
  return addMonths(anchor, months);
}
function monthsBetweenDeadlines(anchor, deadline) {
  for (const option of DEADLINE_MONTH_OPTIONS) {
    const candidate = addMonths(anchor, option.months);
    if (Math.abs(candidate.getTime() - deadline.getTime()) < MS_DAY) {
      return option.months;
    }
  }
  return null;
}
function isValidGoalDeadline(deadline, anchor = /* @__PURE__ */ new Date()) {
  return monthsBetweenDeadlines(anchor, deadline) != null;
}

// libs/shared/utils/src/lib/parse.ts
function optionalFiniteNumber(value) {
  if (value == null || value === "") {
    return void 0;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : void 0;
}

// libs/tracker/core/src/lib/set-goal/parse-set-goal-input.ts
function validateRaceTimeGoal(input) {
  if (input.distanceM == null || !isValidRaceDistanceM(input.distanceM)) {
    return "distanceM is required";
  }
  return null;
}
function validateDistanceGoal(input) {
  if (!input.period || !isValidDistancePeriod(input.period)) {
    return "period is required";
  }
  if (!isValidVolumeDistanceM(input.targetValue)) {
    return "targetValue distance is invalid";
  }
  return null;
}
function validateDeadlineMonths(input) {
  if (input.deadlineMonths == null) {
    return "deadlineMonths is required";
  }
  if (!isValidDeadlineMonths(input.deadlineMonths)) {
    return "deadlineMonths must be an integer from 1 to 18";
  }
  return null;
}
function validateSetGoalInput(input) {
  if (input.type !== "race_time" && input.type !== "distance") {
    return "type is invalid";
  }
  if (!Number.isFinite(input.targetValue)) {
    return "targetValue is required";
  }
  const typeError = input.type === "race_time" ? validateRaceTimeGoal(input) : validateDistanceGoal(input);
  if (typeError) {
    return typeError;
  }
  return validateDeadlineMonths(input);
}
function coerceSetGoalFields(body) {
  const type = String(body["type"] ?? "race_time");
  const period = body["period"] == null ? void 0 : String(body["period"]);
  const deadlineMonths = optionalFiniteNumber(body["deadlineMonths"]) ?? null;
  const revision = body["revision"];
  return {
    type,
    period,
    distanceM: optionalFiniteNumber(body["distanceM"]),
    targetValue: Number(body["targetValue"]),
    deadlineMonths,
    deadline: deadlineMonths == null && body["deadline"] ? new Date(String(body["deadline"])) : null,
    note: body["note"] ? String(body["note"]) : null,
    revision: revision === "update" || revision === "replace" ? revision : void 0
  };
}
function parseSetGoalInput(body) {
  const input = coerceSetGoalFields(body);
  const error = validateSetGoalInput(input);
  if (error) {
    return { ok: false, error };
  }
  return { ok: true, input };
}

// libs/tracker/core/src/lib/set-goal/resolve-goal-deadline.ts
function resolveGoalDeadline(input, effectiveFrom) {
  if (input.deadlineMonths != null) {
    if (!isValidDeadlineMonths(input.deadlineMonths)) {
      throw new Error("deadlineMonths must be an integer from 1 to 18");
    }
    return deadlineFromMonths(input.deadlineMonths, effectiveFrom);
  }
  if (input.deadline) {
    if (!isValidGoalDeadline(input.deadline, effectiveFrom)) {
      throw new Error(
        "deadline must be exactly 1\u201318 months from the goal start day"
      );
    }
    return input.deadline;
  }
  throw new Error("deadlineMonths is required");
}

// libs/tracker/core/src/lib/set-goal/create-goal-from-input.ts
async function createGoalFromInput(input, effectiveFrom, chain) {
  const error = validateSetGoalInput(input);
  if (error) {
    throw new Error(error);
  }
  return createGoal({
    targetMetric: goalMetricForGoal({
      type: input.type,
      period: input.period,
      distanceM: input.distanceM
    }),
    targetValue: input.targetValue,
    unit: unitForGoalType(input.type),
    deadline: resolveGoalDeadline(input, effectiveFrom),
    note: input.note,
    effectiveFrom,
    continuesId: chain?.continuesId ?? null
  });
}

// libs/tracker/core/src/lib/set-goal/set-goal.ts
async function createActiveTip(input, effectiveFrom) {
  await abandonOtherActiveTips();
  return createGoalFromInput(input, effectiveFrom);
}
async function setGoal(input) {
  const activeGoal = await getActiveGoalTip();
  const effectiveFrom = /* @__PURE__ */ new Date();
  if (!activeGoal) {
    return { goal: await createActiveTip(input, effectiveFrom) };
  }
  if (!input.revision) {
    throw new Error("revision is required when an active goal exists");
  }
  if (input.revision === "replace") {
    await updateGoalStatus(activeGoal.id, "abandoned");
    return { goal: await createActiveTip(input, effectiveFrom) };
  }
  if (input.revision === "update") {
    const goal = await createGoalFromInput(input, effectiveFrom, {
      continuesId: activeGoal.id
    });
    await abandonOtherActiveTips(goal.id);
    return { goal };
  }
  throw new Error(`Unknown revision: ${String(input.revision)}`);
}

// libs/api/core/src/routes/goals.ts
var goalsRoutes = new import_hono2.Hono();
goalsRoutes.get("/", async (c) => {
  const tip = await getActiveGoalTip();
  return c.json({
    goals: tip ? [
      {
        ...tip,
        createdAt: tip.createdAt.toISOString(),
        effectiveFrom: tip.effectiveFrom.toISOString(),
        deadline: tip.deadline?.toISOString() ?? null
      }
    ] : []
  });
});
goalsRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = parseSetGoalInput(body);
  if (parsed.ok === false) {
    return c.json({ error: parsed.error }, 400);
  }
  return c.json(await setGoal(parsed.input), 201);
});

// libs/api/core/src/routes/user.ts
var import_hono3 = require("hono");
var userRoutes = new import_hono3.Hono();
var USER_STATUSES = /* @__PURE__ */ new Set(["active", "paused", "disabled"]);
userRoutes.get("/", async (c) => {
  const user = await getUser();
  return c.json({
    user: {
      id: user.id,
      phoneE164: user.phoneE164,
      status: user.status
    }
  });
});
userRoutes.put("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const hasPhone = "phoneE164" in body;
  const hasStatus = "status" in body;
  if (!hasPhone && !hasStatus) {
    return c.json({ error: "Provide phoneE164 and/or status" }, 400);
  }
  let phoneE164;
  if (hasPhone) {
    const parsed = parsePhoneE164(body["phoneE164"]);
    if ("error" in parsed) {
      return c.json({ error: parsed.error }, 400);
    }
    phoneE164 = parsed.phoneE164;
  }
  let status;
  if (hasStatus) {
    const parsed = parseStatus(body["status"]);
    if ("error" in parsed) {
      return c.json({ error: parsed.error }, 400);
    }
    status = parsed.status;
  }
  const user = await updateUser({ phoneE164, status });
  return c.json({
    user: {
      id: user.id,
      phoneE164: user.phoneE164,
      status: user.status
    }
  });
});
function parsePhoneE164(rawPhone) {
  if (rawPhone == null || rawPhone === "") {
    return { phoneE164: null };
  }
  if (typeof rawPhone !== "string") {
    return { error: "phoneE164 must be a string" };
  }
  const phoneE164 = normalizePhoneE164(rawPhone);
  if (!phoneE164) {
    return { error: "Phone must be in E.164 format, e.g. +15551234567" };
  }
  return { phoneE164 };
}
function parseStatus(rawStatus) {
  if (typeof rawStatus !== "string" || !USER_STATUSES.has(rawStatus)) {
    return { error: "status must be one of active, paused, disabled" };
  }
  return { status: rawStatus };
}

// libs/api/core/src/app.ts
var app = new import_hono4.Hono();
app.use((0, import_node.sentry)(app));
app.route("/api/checkpoints", checkpointsRoutes);
app.route("/api/goals", goalsRoutes);
app.route("/api/user", userRoutes);
app.notFound((c) => c.json({ error: "Not found" }, 404));
app.onError((error, c) => {
  console.error("API error:", error);
  return c.json(
    {
      error: error instanceof Error ? error.message : "Internal server error"
    },
    500
  );
});

// apps/web/src/handler.ts
var handler_default = app;
module.exports = module.exports.default;
