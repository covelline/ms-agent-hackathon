/**
 * Structured JSON logger.
 * console.log is banned per coding guidelines — use this module instead.
 * All log entries are emitted as JSON lines to stdout/stderr.
 */

type LogLevel = "debug" | "info" | "warn" | "error";

interface LogEntry {
  level: LogLevel;
  time: string;
  msg: string;
  [key: string]: unknown;
}

function formatEntry(level: LogLevel, msg: string, context?: Record<string, unknown>): string {
  const entry: LogEntry = {
    level,
    time: new Date().toISOString(),
    msg,
    ...context,
  };
  return JSON.stringify(entry);
}

const LOG_LEVEL_RANK: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function currentLevel(): LogLevel {
  const env = process.env["LOG_LEVEL"] ?? "info";
  if (env === "debug" || env === "info" || env === "warn" || env === "error") {
    return env;
  }
  return "info";
}

function shouldLog(level: LogLevel): boolean {
  return LOG_LEVEL_RANK[level] >= LOG_LEVEL_RANK[currentLevel()];
}

export const logger = {
  debug(msg: string, context?: Record<string, unknown>): void {
    if (shouldLog("debug")) {
      process.stdout.write(formatEntry("debug", msg, context) + "\n");
    }
  },

  info(msg: string, context?: Record<string, unknown>): void {
    if (shouldLog("info")) {
      process.stdout.write(formatEntry("info", msg, context) + "\n");
    }
  },

  warn(msg: string, context?: Record<string, unknown>): void {
    if (shouldLog("warn")) {
      process.stderr.write(formatEntry("warn", msg, context) + "\n");
    }
  },

  error(msg: string, context?: Record<string, unknown>): void {
    if (shouldLog("error")) {
      process.stderr.write(formatEntry("error", msg, context) + "\n");
    }
  },
};
