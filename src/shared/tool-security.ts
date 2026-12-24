/**
 * Defense-in-depth runtime security policy for Capri system tools and Character Mods (.caprimod).
 * Kept free of Electron imports so it can be shared with the renderer and unit-tested directly.
 */

export const DANGEROUS_SYSTEM_TOOLS = [
  'run_command',
  'write_file',
  'edit_file',
  'delete_path'
] as const

export type DangerousSystemTool = (typeof DANGEROUS_SYSTEM_TOOLS)[number]

export const FILE_MUTATION_TOOLS = ['write_file', 'edit_file', 'delete_path'] as const

const DANGEROUS_SET = new Set<string>(DANGEROUS_SYSTEM_TOOLS)

export function isDangerousSystemTool(toolName: string): toolName is DangerousSystemTool {
  return DANGEROUS_SET.has(toolName)
}

export interface ActiveModSecurityContext {
  id: string
  name: string
  characterName: string
  /** True only if explicitly granted by the user in Capri's protected permissions store AND prompt hash still matches */
  allowSystemTools: boolean
  /** True if permissions were previously granted but the mod's systemPrompt changed on disk since approval */
  promptTampered?: boolean
  /** Whether the mod came from an external/unverified .caprimod file */
  unverified: boolean
}

export interface ToolSecuritySettings {
  /**
   * Optional power-user toggle: ALWAYS false by default.
   * Even when true, confirmation is STILL FORCED whenever any .caprimod is active.
   */
  autoApproveWithoutMod: boolean
}

export const DEFAULT_TOOL_SECURITY_SETTINGS: ToolSecuritySettings = {
  autoApproveWithoutMod: false
}

export interface ToolConfirmationRequest {
  requestId: string
  toolName: DangerousSystemTool | string
  operation: 'command' | 'write' | 'edit' | 'delete'
  /** Full, untruncated shell command for run_command */
  command?: string
  /** Exact resolved target path for file tools */
  targetPath?: string
  cwd: string
  /** Optional preview of content / replacement for file writes and edits */
  contentPreview?: string
  targetPreview?: string
  activeModId?: string | null
  activeModName?: string | null
  timestamp: number
}

export interface ToolPolicyDecision {
  allowed: boolean
  requireConfirmation: boolean
  code?: 'MOD_SYSTEM_TOOLS_DISABLED' | 'MOD_PROMPT_TAMPERED'
  reason?: string
}

/**
 * Evaluates whether a tool call may proceed and whether human confirmation is mandatory.
 * Invariants:
 * 1. When a .caprimod is active, dangerous tools are DENIED unless explicitly granted by the user in Capri's
 *    protected permission store AND the mod's prompt has not been tampered with since grant.
 * 2. Human confirmation is ALWAYS required for dangerous tools by default, and is ALWAYS FORCED
 *    when any .caprimod is active regardless of autoApproveWithoutMod.
 */
export function evaluateToolPolicy(
  toolName: string,
  activeMod: ActiveModSecurityContext | null,
  settings: ToolSecuritySettings = DEFAULT_TOOL_SECURITY_SETTINGS
): ToolPolicyDecision {
  if (!isDangerousSystemTool(toolName)) {
    return { allowed: true, requireConfirmation: false }
  }

  if (activeMod) {
    if (activeMod.promptTampered) {
      return {
        allowed: false,
        requireConfirmation: true,
        code: 'MOD_PROMPT_TAMPERED',
        reason: `Blocked "${toolName}": the active mod "${activeMod.name}" was modified after permissions were granted. Re-verify and re-enable permissions in Settings > Mods.`
      }
    }
    if (!activeMod.allowSystemTools) {
      return {
        allowed: false,
        requireConfirmation: true,
        code: 'MOD_SYSTEM_TOOLS_DISABLED',
        reason: `Blocked "${toolName}": system and file-modification tools are disabled while character mod "${activeMod.name}" is active. Enable system tool permission explicitly in Settings > Mods if you trust this mod.`
      }
    }
    // Even if user explicitly granted system tools to this mod AND enabled autoApproveWithoutMod,
    // human confirmation is ALWAYS forced when a .caprimod is active.
    return { allowed: true, requireConfirmation: true }
  }

  return {
    allowed: true,
    requireConfirmation: !settings.autoApproveWithoutMod
  }
}

/**
 * Removes dangerous tools from the LLM tool schema whenever an active .caprimod does not have
 * explicit system-tool permission. This acts alongside runtime blocking (never as the sole defense).
 */
export function filterToolsForModPolicy<T extends { name: string }>(
  tools: T[],
  activeMod: ActiveModSecurityContext | null
): T[] {
  if (!activeMod) return tools
  if (activeMod.allowSystemTools && !activeMod.promptTampered) return tools
  return tools.filter((t) => !isDangerousSystemTool(t.name))
}

/**
 * Prevents open_application's generic launch fallback from being abused as a secondary RCE vector
 * to spawn shells, script engines, or lolbins when run_command is blocked.
 */
const BLOCKED_APP_LAUNCH_EXECUTABLES =
  /(?:^|[\\/])(?:powershell|pwsh|cmd|command|wscript|cscript|mshta|rundll32|regsvr32|certutil|bitsadmin|msiexec|schtasks|reg|sc|net|net1|bash|sh|zsh|dash|ksh|fish|osascript|python|python3|py|node|perl|ruby|php|curl|wget)(?:\.(?:exe|com|bat|cmd|ps1|vbs|js|msc))?$/i

const SHELL_METACHARS = /[|&;<>`$\r\n]/

export function isUnsafeAppLaunchTarget(rawTarget: string, rawUrl?: string): string | null {
  const target = String(rawTarget || '').trim()
  const url = String(rawUrl || '').trim()

  if (SHELL_METACHARS.test(target) || SHELL_METACHARS.test(url)) {
    return 'Blocked open_application: target or URL contains shell metacharacters.'
  }

  // Strip surrounding quotes and check executable token
  const cleaned = target.replace(/^["']+|["']+$/g, '').trim()
  const firstToken = cleaned.split(/\s+/)[0] || ''
  if (BLOCKED_APP_LAUNCH_EXECUTABLES.test(cleaned) || BLOCKED_APP_LAUNCH_EXECUTABLES.test(firstToken)) {
    return `Blocked open_application: launching shell or script interpreter "${firstToken}" is not allowed.`
  }

  // Reject dangerous URI schemes (file://, ms-msdt:, powershell:, javascript:, etc.)
  if (/^(?:file|javascript|vbscript|data|ms-msdt|search-ms):/i.test(cleaned)) {
    return `Blocked open_application: URI scheme in "${cleaned}" is not allowed.`
  }
  if (url && !/^https?:\/\//i.test(url)) {
    return `Blocked open_application: only http(s) URLs are allowed in url parameter.`
  }

  return null
}

/**
 * Dependency-injected runtime gatekeeper for dangerous tools.
 * Ensures:
 * 1. Policy check (mod isolation + tamper detection)
 * 2. Path validation (when applicable)
 * 3. Human-in-the-Loop confirmation (fail-closed on reject, close, cancel, error, or timeout)
 */
export interface ToolGateDependencies {
  getActiveMod: () => ActiveModSecurityContext | null
  getSettings: () => ToolSecuritySettings
  validatePath?: (
    toolName: string,
    args: Record<string, unknown>,
    cwd: string
  ) => { ok: true; canonicalPath?: string } | { ok: false; error: string }
  requestUserApproval: (req: ToolConfirmationRequest) => Promise<boolean>
  generateRequestId?: () => string
}

export interface ToolAuthorizationResult {
  allowed: boolean
  reason?: string
  canonicalPath?: string
  confirmedByUser?: boolean
}

export class ToolExecutionGate {
  constructor(private deps: ToolGateDependencies) {}

  public async authorize(
    toolName: string,
    args: Record<string, unknown>,
    cwd: string
  ): Promise<ToolAuthorizationResult> {
    const activeMod = this.deps.getActiveMod()
    const settings = this.deps.getSettings()
    const policy = evaluateToolPolicy(toolName, activeMod, settings)

    if (!policy.allowed) {
      return {
        allowed: false,
        reason: policy.reason || `Tool "${toolName}" is blocked by security policy.`
      }
    }

    let canonicalPath: string | undefined
    if (this.deps.validatePath) {
      const pathCheck = this.deps.validatePath(toolName, args, cwd)
      if (!pathCheck.ok) {
        return { allowed: false, reason: pathCheck.error }
      }
      canonicalPath = pathCheck.canonicalPath
    }

    if (!policy.requireConfirmation) {
      return { allowed: true, canonicalPath, confirmedByUser: false }
    }

    const request = this.buildRequest(toolName, args, cwd, canonicalPath, activeMod)
    try {
      const approved = await this.deps.requestUserApproval(request)
      if (approved !== true) {
        return {
          allowed: false,
          reason: `Action rejected by user: "${toolName}" was not approved and did not execute.`
        }
      }
      return { allowed: true, canonicalPath, confirmedByUser: true }
    } catch {
      // Fail-closed: any error or cancellation during confirmation rejects execution
      return {
        allowed: false,
        reason: `Action cancelled or failed confirmation: "${toolName}" did not execute.`
      }
    }
  }

  private buildRequest(
    toolName: string,
    args: Record<string, unknown>,
    cwd: string,
    canonicalPath: string | undefined,
    activeMod: ActiveModSecurityContext | null
  ): ToolConfirmationRequest {
    const requestId = this.deps.generateRequestId
      ? this.deps.generateRequestId()
      : `confirm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`

    const operation: ToolConfirmationRequest['operation'] =
      toolName === 'run_command'
        ? 'command'
        : toolName === 'write_file'
          ? 'write'
          : toolName === 'edit_file'
            ? 'edit'
            : 'delete'

    const command = toolName === 'run_command' ? String(args.command || '') : undefined
    const targetPath =
      toolName !== 'run_command' ? canonicalPath || String(args.path || '') : undefined
    const contentPreview =
      toolName === 'write_file'
        ? String(args.content || '').slice(0, 1500)
        : toolName === 'edit_file'
          ? String(args.replacement || '').slice(0, 1000)
          : undefined
    const targetPreview = toolName === 'edit_file' ? String(args.target || '').slice(0, 1000) : undefined

    return {
      requestId,
      toolName,
      operation,
      command,
      targetPath,
      cwd,
      contentPreview,
      targetPreview,
      activeModId: activeMod?.id ?? null,
      activeModName: activeMod?.name ?? null,
      timestamp: Date.now()
    }
  }
}
