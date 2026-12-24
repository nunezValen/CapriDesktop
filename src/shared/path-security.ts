/**
 * Filesystem path normalization, symlink resolution, traversal blocking, and protected-path enforcement.
 * Kept free of Electron imports so it runs identically on Windows, Linux, and macOS and can be unit-tested directly.
 */

import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

export type FileOperation = 'read' | 'write' | 'edit' | 'delete' | 'list'

export interface PathValidationOptions {
  rawPath: string
  resolvedPath: string
  cwd: string
  operation: FileOperation
  /** Directories/files that tools must NEVER mutate (and sensitive ones never read), e.g. Capri userData */
  protectedRoots?: string[]
  /** Directories/files that tools must NEVER read (API keys, mod permissions, credentials) */
  protectedReadPaths?: string[]
  /** Allowed roots for write/edit/delete operations (defaults to cwd, Desktop, Documents, Downloads, tmpdir) */
  allowedWriteRoots?: string[]
  /** Whether to require relative paths with '..' to stay within cwd */
  strictRelativeContainment?: boolean
  platform?: NodeJS.Platform
  homeDir?: string
}

export type PathValidationResult =
  | { ok: true; canonicalPath: string }
  | { ok: false; error: string; code: 'INVALID_PATH' | 'PATH_TRAVERSAL' | 'PROTECTED_PATH' | 'OUTSIDE_ALLOWED_ROOTS' }

function normalizeForCompare(p: string, platform: NodeJS.Platform): string {
  const normalized = path.resolve(p)
  return platform === 'win32' ? normalized.toLowerCase() : normalized
}

/**
 * Resolves a path to its real canonical filesystem path by following symlinks on the target
 * itself (if it exists) or on its nearest existing ancestor directory (for files not yet created).
 */
export function resolveCanonicalPath(targetPath: string): { resolved: string; canonical: string } {
  const resolved = path.resolve(targetPath)
  try {
    return { resolved, canonical: fs.realpathSync(resolved) }
  } catch {
    // Target does not exist yet: walk up to nearest existing ancestor and realpath that
    const trailing: string[] = []
    let current = resolved
    for (;;) {
      const parent = path.dirname(current)
      if (parent === current) {
        return { resolved, canonical: resolved }
      }
      trailing.unshift(path.basename(current))
      current = parent
      if (fs.existsSync(current)) {
        try {
          const realAncestor = fs.realpathSync(current)
          return { resolved, canonical: path.join(realAncestor, ...trailing) }
        } catch {
          return { resolved, canonical: resolved }
        }
      }
    }
  }
}

/**
 * Returns true if candidatePath equals rootPath or is strictly inside rootPath (after resolving symlinks).
 */
export function isPathInsideRoot(
  candidatePath: string,
  rootPath: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  if (!candidatePath || !rootPath) return false
  const { canonical: cand } = resolveCanonicalPath(candidatePath)
  const { canonical: root } = resolveCanonicalPath(rootPath)
  const a = normalizeForCompare(cand, platform)
  const b = normalizeForCompare(root, platform)
  if (a === b) return true
  const sep = platform === 'win32' ? '\\' : '/'
  const prefix = b.endsWith(sep) ? b : b + sep
  return a.startsWith(prefix)
}

export function hasPathTraversalSegments(rawPath: string): boolean {
  if (!rawPath) return false
  const parts = rawPath.replace(/\\/g, '/').split('/')
  return parts.some((seg) => seg === '..')
}

export function defaultSensitiveRoots(
  platform: NodeJS.Platform = process.platform,
  homeDir: string = os.homedir()
): { writeBlocked: string[]; readBlocked: string[] } {
  const credentialDirs = [
    path.join(homeDir, '.ssh'),
    path.join(homeDir, '.aws'),
    path.join(homeDir, '.gnupg'),
    path.join(homeDir, '.kube')
  ]

  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming')
    const systemRoot = process.env.SystemRoot || 'C:\\Windows'
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
    const programFilesX86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const startupUser = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    const startupCommon = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Startup'
    return {
      writeBlocked: [
        systemRoot,
        programFiles,
        programFilesX86,
        startupUser,
        startupCommon,
        ...credentialDirs
      ],
      readBlocked: [...credentialDirs]
    }
  }

  const unixSystem =
    platform === 'darwin'
      ? ['/System', '/Library', '/etc', '/usr', '/bin', '/sbin', '/private/etc', path.join(homeDir, 'Library', 'LaunchAgents')]
      : ['/etc', '/usr', '/bin', '/sbin', '/boot', '/sys', '/proc', '/dev', '/lib', '/lib64', path.join(homeDir, '.config', 'autostart')]

  return {
    writeBlocked: [...unixSystem, ...credentialDirs],
    readBlocked: [...credentialDirs]
  }
}

export function defaultAllowedWriteRoots(
  cwd: string,
  homeDir: string = os.homedir()
): string[] {
  const roots = [
    cwd,
    path.join(homeDir, 'Desktop'),
    path.join(homeDir, 'Documents'),
    path.join(homeDir, 'Downloads'),
    os.tmpdir()
  ].filter(Boolean)
  return Array.from(new Set(roots.map((r) => path.resolve(r))))
}

export function validateToolPath(opts: PathValidationOptions): PathValidationResult {
  const platform = opts.platform ?? process.platform
  const homeDir = opts.homeDir ?? (platform === 'win32' ? process.env.USERPROFILE || os.homedir() : os.homedir())
  const raw = String(opts.rawPath || '').trim()

  if (!raw || raw.includes('\0') || String(opts.resolvedPath || '').includes('\0')) {
    return { ok: false, code: 'INVALID_PATH', error: 'Blocked: invalid or empty file path.' }
  }

  const { canonical } = resolveCanonicalPath(opts.resolvedPath)
  const isMutation = opts.operation === 'write' || opts.operation === 'edit' || opts.operation === 'delete'

  // Relative paths containing '..' must never escape cwd
  if (
    opts.strictRelativeContainment !== false &&
    !path.isAbsolute(raw) &&
    !raw.startsWith('~') &&
    hasPathTraversalSegments(raw) &&
    opts.cwd
  ) {
    if (!isPathInsideRoot(canonical, opts.cwd, platform)) {
      return {
        ok: false,
        code: 'PATH_TRAVERSAL',
        error: `Blocked path traversal: "${raw}" escapes the active workspace (${opts.cwd}).`
      }
    }
  }

  const sensitive = defaultSensitiveRoots(platform, homeDir)
  const protectedWriteRoots = [...(opts.protectedRoots || []), ...sensitive.writeBlocked].filter(Boolean)
  const protectedReadRoots = [...(opts.protectedReadPaths || []), ...sensitive.readBlocked].filter(Boolean)

  if (isMutation) {
    for (const blocked of protectedWriteRoots) {
      if (isPathInsideRoot(canonical, blocked, platform)) {
        return {
          ok: false,
          code: 'PROTECTED_PATH',
          error: `Blocked: "${canonical}" is inside a protected system or application configuration directory.`
        }
      }
    }

    const allowedRoots = opts.allowedWriteRoots ?? defaultAllowedWriteRoots(opts.cwd, homeDir)
    const allowed = allowedRoots.some((root) => isPathInsideRoot(canonical, root, platform))
    if (!allowed) {
      return {
        ok: false,
        code: 'OUTSIDE_ALLOWED_ROOTS',
        error: `Blocked: "${canonical}" is outside the allowed workspace and user directories.`
      }
    }
  } else {
    for (const blocked of protectedReadRoots) {
      if (isPathInsideRoot(canonical, blocked, platform)) {
        return {
          ok: false,
          code: 'PROTECTED_PATH',
          error: `Blocked: reading "${canonical}" is not allowed (protected credentials or security config).`
        }
      }
    }
  }

  return { ok: true, canonicalPath: canonical }
}

/**
 * Ensures a relative asset path inside a mod's manifest.json (sprite or preview) resolves strictly
 * inside the mod's own directory, blocking '../' traversal and symlink escape.
 */
export function validateModAssetPath(
  modDir: string,
  relativeAssetPath: string,
  platform: NodeJS.Platform = process.platform
): string | null {
  const rel = String(relativeAssetPath || '').trim()
  if (!rel || rel.includes('\0') || path.isAbsolute(rel) || hasPathTraversalSegments(rel)) {
    return null
  }
  const candidate = path.resolve(modDir, rel)
  if (!isPathInsideRoot(candidate, modDir, platform)) {
    return null
  }
  return resolveCanonicalPath(candidate).canonical
}
