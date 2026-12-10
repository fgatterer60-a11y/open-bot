// Betriebssystem-Unterschiede an einer Stelle (macOS / Linux / Windows).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const IS_WIN = process.platform === 'win32';

/** Shell für das Terminal-Werkzeug der Bots: bash (unter Windows: Git Bash), sonst cmd. */
export function shellCommand(cmd) {
  if (!IS_WIN) return { file: '/bin/bash', args: ['-c', cmd] };
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean);
  for (const base of pf) {
    for (const rel of [['Git', 'bin', 'bash.exe'], ['Git', 'usr', 'bin', 'bash.exe']]) {
      const p = path.join(base, ...rel);
      if (fs.existsSync(p)) return { file: p, args: ['-c', cmd] };
    }
  }
  return { file: process.env.ComSpec || 'cmd.exe', args: ['/d', '/s', '/c', cmd] };
}

/** Beendet einen Prozess samt Unterprozessen (unter Windows reicht kill() nicht). */
export function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (IS_WIN) {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
    return;
  }
  try {
    child.kill('SIGKILL');
  } catch {
    /* schon beendet */
  }
}

// MCP-Apps starten oft mit npx/npm. Unter Windows sind das .cmd-Dateien; sie laufen nur über cmd.exe.
const NEEDS_CMD = new Set(['npx', 'npm', 'pnpm', 'yarn', 'bunx']);
export function mcpCommand(command, args = []) {
  if (IS_WIN && NEEDS_CMD.has(String(command).toLowerCase())) return { command: 'cmd', args: ['/c', command, ...args] };
  return { command, args };
}

/** Mögliche Orte der Tailscale-Programmdatei. */
export const TAILSCALE_PATHS = IS_WIN
  ? ['tailscale', path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe')]
  : ['tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale', '/usr/bin/tailscale'];
