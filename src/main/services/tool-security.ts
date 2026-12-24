/**
 * Runtime Human-in-the-Loop (HITL) confirmation and security gatekeeper for Capri system tools.
 *
 * Enforces:
 * 1. Mod capability isolation (Layer 2): active `.caprimod` cannot run dangerous tools unless
 *    explicitly permitted by the user in `securityStore` AND prompt hash is untampered.
 * 2. Filesystem path confinement (Layer 3): canonical `realpath` checks, path traversal denial,
 *    and protected Capri/system/credential directories.
 * 3. Mandatory Human-in-the-Loop confirmation (Layer 1): pauses before `run_command`, `write_file`,
 *    `edit_file`, and `delete_path`, showing the exact untruncated command or exact file path.
 *    Defaults to DENIED on close, cancel, error, or timeout. Forced even if `autoApproveWithoutMod`
 *    is enabled whenever any `.caprimod` is active.
 */

import * as crypto from 'crypto'
import * as os from 'os'
import * as path from 'path'
import { dialog } from 'electron'
import {
  ToolExecutionGate,
  filterToolsForModPolicy,
  isDangerousSystemTool,
  type ActiveModSecurityContext,
  type ToolAuthorizationResult,
  type ToolConfirmationRequest
} from '../../shared/tool-security'
import { defaultAllowedWriteRoots, validateToolPath, type FileOperation } from '../../shared/path-security'
import { IPC_CHANNELS } from '../ipc/channels'
import { windowManager } from '../windows/window-manager'
import { modService } from './mod-service'
import { securityStore } from './security-store'
import { consciousnessService } from './consciousness-service'

const CONFIRMATION_TIMEOUT_MS = 120_000

interface PendingConfirmation {
  request: ToolConfirmationRequest
  resolve: (approved: boolean) => void
  timer: NodeJS.Timeout
  cleanupWindowListeners?: () => void
}

function getActiveModContext(): ActiveModSecurityContext | null {
  const active = modService.getActiveMod()
  if (!active) return null
  const perm = securityStore.getModPermissionState(active.id, active.systemPrompt)
  return {
    id: active.id,
    name: active.name,
    characterName: active.characterName,
    allowSystemTools: perm.allowSystemTools,
    promptTampered: perm.promptTampered,
    unverified: active.source !== 'local'
  }
}

class ToolSecurityService {
  private pending = new Map<string, PendingConfirmation>()
  private gate: ToolExecutionGate

  constructor() {
    this.gate = new ToolExecutionGate({
      getActiveMod: () => getActiveModContext(),
      getSettings: () => securityStore.getSettings(),
      validatePath: (toolName, args, cwd) => this.validateToolFilePath(toolName, args, cwd),
      requestUserApproval: (req) => this.promptUserForApproval(req),
      generateRequestId: () => crypto.randomUUID()
    })
  }

  public getActiveModSecurityContext(): ActiveModSecurityContext | null {
    return getActiveModContext()
  }

  public filterToolsForCurrentMod<T extends { name: string }>(tools: T[]): T[] {
    return filterToolsForModPolicy(tools, getActiveModContext())
  }

  public areDangerousToolsAllowedForActiveMod(): boolean {
    const mod = getActiveModContext()
    if (!mod) return true
    return mod.allowSystemTools && !mod.promptTampered
  }

  /**
   * Validates any file path used by read/list/write/edit/delete tools (canonical realpath,
   * traversal check, protected directories, and allowed write roots).
   */
  public validateFilePath(
    rawPath: string,
    resolvedPath: string,
    cwd: string,
    operation: FileOperation,
    extraAllowedWriteRoots?: string[]
  ): { ok: true; canonicalPath: string } | { ok: false; error: string } {
    const homeDir = process.platform === 'win32' ? process.env.USERPROFILE || os.homedir() : os.homedir()
    const allowedWriteRoots = extraAllowedWriteRoots
      ? Array.from(new Set([...defaultAllowedWriteRoots(cwd, homeDir), ...extraAllowedWriteRoots].map((r) => path.resolve(r))))
      : defaultAllowedWriteRoots(cwd, homeDir)

    const res = validateToolPath({
      rawPath,
      resolvedPath,
      cwd,
      operation,
      protectedRoots: securityStore.getProtectedWriteRoots(),
      protectedReadPaths: securityStore.getProtectedReadPaths(),
      allowedWriteRoots,
      homeDir
    })
    return res.ok ? { ok: true, canonicalPath: res.canonicalPath } : { ok: false, error: res.error }
  }

  private validateToolFilePath(
    toolName: string,
    args: Record<string, unknown>,
    cwd: string
  ): { ok: true; canonicalPath?: string } | { ok: false; error: string } {
    if (toolName === 'run_command') return { ok: true }
    const opMap: Record<string, FileOperation> = {
      write_file: 'write',
      edit_file: 'edit',
      delete_path: 'delete',
      read_file: 'read',
      list_directory: 'list'
    }
    const operation = opMap[toolName]
    if (!operation) return { ok: true }
    const rawPath = String(args.path || '')
    const resolvedPath = String(args.__resolvedPath || args.path || '')
    const extraRoots = Array.isArray(args.__extraAllowedRoots)
      ? (args.__extraAllowedRoots as string[])
      : undefined
    return this.validateFilePath(rawPath, resolvedPath, cwd, operation, extraRoots)
  }

  /**
   * Authorizes a dangerous tool call (policy + path confinement + mandatory user confirmation).
   */
  public async authorizeToolExecution(
    toolName: string,
    args: Record<string, unknown>,
    cwd: string
  ): Promise<ToolAuthorizationResult> {
    if (!isDangerousSystemTool(toolName)) {
      return { allowed: true }
    }
    return await this.gate.authorize(toolName, args, cwd)
  }

  /**
   * Resolves a pending confirmation from the renderer UI.
   * Only explicitly passing `approved === true` approves execution; everything else denies.
   */
  public resolveConfirmation(requestId: string, approved: boolean): boolean {
    const entry = this.pending.get(requestId)
    if (!entry) return false
    this.pending.delete(requestId)
    clearTimeout(entry.timer)
    entry.cleanupWindowListeners?.()
    try {
      windowManager.broadcast(IPC_CHANNELS.TOOL_CONFIRM_CLEARED, { requestId })
    } catch {}
    entry.resolve(approved === true)
    return true
  }

  public getPendingConfirmation(): ToolConfirmationRequest | null {
    const first = this.pending.values().next()
    return first.done ? null : first.value.request
  }

  /** Cancels and denies all pending confirmation prompts (fail-closed) */
  public cancelAllPending(): void {
    for (const id of Array.from(this.pending.keys())) {
      this.resolveConfirmation(id, false)
    }
  }

  private async promptUserForApproval(req: ToolConfirmationRequest): Promise<boolean> {
    const deckWin = windowManager.getDeckWindow()
    const deckVisible = Boolean(
      deckWin && !deckWin.isDestroyed() && deckWin.isVisible() && !deckWin.isMinimized()
    )

    // When Dev Deck is open and visible, present the blocking React confirmation modal in-app
    if (deckVisible && deckWin) {
      return await new Promise<boolean>((resolve) => {
        const onWindowClosedOrHidden = () => {
          // Fail-closed if user hides or closes the window without approving
          this.resolveConfirmation(req.requestId, false)
        }
        deckWin.once('hide', onWindowClosedOrHidden)
        deckWin.once('closed', onWindowClosedOrHidden)

        const timer = setTimeout(() => {
          this.resolveConfirmation(req.requestId, false)
        }, CONFIRMATION_TIMEOUT_MS)

        this.pending.set(req.requestId, {
          request: req,
          resolve,
          timer,
          cleanupWindowListeners: () => {
            if (!deckWin.isDestroyed()) {
              deckWin.removeListener('hide', onWindowClosedOrHidden)
              deckWin.removeListener('closed', onWindowClosedOrHidden)
            }
          }
        })

        try {
          deckWin.focus()
          windowManager.broadcast(IPC_CHANNELS.TOOL_CONFIRM_REQUEST, req)
          windowManager.broadcast(IPC_CHANNELS.AGENT_EVENT, {
            type: 'permission.requested',
            requestId: req.requestId,
            toolName: req.toolName,
            permissionDescription:
              req.operation === 'command'
                ? `Command: ${req.command || ''}`
                : `${req.operation.toUpperCase()}: ${req.targetPath || ''}`,
            timestamp: req.timestamp
          })
        } catch {
          this.resolveConfirmation(req.requestId, false)
        }
      })
    }

    // Fallback when Dev Deck is hidden (Pet/Voice mode, Phone Link, background task):
    // Always show a native OS modal dialog with full untruncated details and default=Reject.
    return await this.showNativeConfirmationDialog(req)
  }

  private async showNativeConfirmationDialog(req: ToolConfirmationRequest): Promise<boolean> {
    const isEs = consciousnessService.getUiLanguage() === 'es'
    const opLabels: Record<ToolConfirmationRequest['operation'], { es: string; en: string }> = {
      command: { es: 'Ejecutar comando del sistema (run_command)', en: 'Execute system command (run_command)' },
      write: { es: 'Crear / sobrescribir archivo (write_file)', en: 'Create / overwrite file (write_file)' },
      edit: { es: 'Modificar archivo (edit_file)', en: 'Modify file (edit_file)' },
      delete: { es: 'Borrar archivo o carpeta (delete_path)', en: 'Delete file or folder (delete_path)' }
    }
    const opLabel = isEs ? opLabels[req.operation].es : opLabels[req.operation].en

    const detailLines: string[] = []
    if (req.activeModName) {
      detailLines.push(
        isEs
          ? `ADVERTENCIA: Mod activo "${req.activeModName}". Revisá cuidadosamente esta acción antes de aprobar.`
          : `WARNING: Active mod "${req.activeModName}". Carefully verify this action before approving.`
      )
      detailLines.push('')
    }

    if (req.operation === 'command') {
      detailLines.push(isEs ? 'Comando completo:' : 'Full command:')
      detailLines.push(req.command || '(empty)')
      detailLines.push('')
      detailLines.push(`${isEs ? 'Carpeta de trabajo' : 'Working directory'}: ${req.cwd}`)
    } else {
      detailLines.push(`${isEs ? 'Operación' : 'Operation'}: ${req.toolName}`)
      detailLines.push(`${isEs ? 'Ruta exacta' : 'Exact path'}: ${req.targetPath || '(unknown)'}`)
      if (req.contentPreview) {
        detailLines.push('')
        detailLines.push(isEs ? 'Vista previa del contenido:' : 'Content preview:')
        detailLines.push(req.contentPreview)
      }
    }

    try {
      const parentWin = windowManager.getCompanionWindow()
      const options: Electron.MessageBoxOptions = {
        type: 'warning',
        title: isEs ? 'Confirmación de seguridad — Capri' : 'Security Confirmation — Capri',
        message: isEs
          ? `¿Aprobar esta acción del sistema?\n${opLabel}`
          : `Approve this system action?\n${opLabel}`,
        detail: detailLines.join('\n'),
        buttons: [
          isEs ? 'Rechazar' : 'Reject',
          isEs ? 'Aprobar' : 'Approve'
        ],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      }
      const res =
        parentWin && !parentWin.isDestroyed() && parentWin.isVisible()
          ? await dialog.showMessageBox(parentWin, options)
          : await dialog.showMessageBox(options)
      return res.response === 1
    } catch {
      return false
    }
  }
}

export const toolSecurity = new ToolSecurityService()
