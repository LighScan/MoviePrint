import { resolveRendererRuntimeAdapter } from './runtimeAdapter';

const runtime = resolveRendererRuntimeAdapter();
let electronLogger;

if (runtime.kind === 'electron' && typeof window !== 'undefined' && typeof window.require === 'function') {
  try {
    const loadedLogger = window.require('electron-log');
    electronLogger = loadedLogger && (loadedLogger.default || loadedLogger);
  } catch (_error) {
    electronLogger = undefined;
  }
}

const stringifyArgument = value => {
  if (value instanceof Error) {
    return value.stack || value.message;
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : json;
  } catch (_error) {
    return String(value);
  }
};

const write = (level, ...args) => {
  if (electronLogger && typeof electronLogger[level] === 'function') {
    return electronLogger[level](...args);
  }

  if (runtime.kind === 'native') {
    if (typeof console !== 'undefined') {
      const method = typeof console[level] === 'function' ? console[level] : console.log;
      if (method) method.apply(console, args);
    }
    // Avoid a bridge round-trip for every debug message. Persist only warnings
    // and errors in the native host log; ordinary diagnostics stay in WebKit.
    if ((level === 'warn' || level === 'error') && typeof runtime.log === 'function') {
      return runtime.log(level, args.map(stringifyArgument).join(' ')).catch(error => {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[MoviePrint logger]', error);
        }
      });
    }
    return undefined;
  }

  if (typeof console !== 'undefined') {
    const method = typeof console[level] === 'function' ? console[level] : console.log;
    if (method) method.apply(console, args);
  }
  return undefined;
};

const logger = {
  debug: (...args) => write('debug', ...args),
  info: (...args) => write('info', ...args),
  warn: (...args) => write('warn', ...args),
  error: (...args) => write('error', ...args),
  verbose: (...args) => write('verbose', ...args),
  silly: (...args) => write('silly', ...args),
  log: (...args) => write('log', ...args),
};

export default logger;
