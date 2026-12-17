export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export function createLogger(minLevel: LogLevel = 'info', silent = false): Logger {
  const threshold = LEVEL_PRIORITY[minLevel];

  const write = (level: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (silent || LEVEL_PRIORITY[level] < threshold) return;

    const entry: Record<string, unknown> = {
      ts: new Date().toISOString(),
      level,
      msg: message,
    };

    if (meta && Object.keys(meta).length > 0) {
      entry.meta = meta;
    }

    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
  };
}

export const logger: Logger = createLogger(
  (process.env.LOG_LEVEL as LogLevel) || 'info',
  process.env.NODE_ENV === 'test' && process.env.LOG_LEVEL === undefined,
);
