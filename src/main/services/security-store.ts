/**
 * Tamper-resistant local security store for Capri:
 * - Persists per-mod system-tool permissions in a dedicated file (`capri_mod_permissions.json`)
 *   separate from `.caprimod` packages and `mods/<id>/manifest.json`.
 * - Binds every permission grant to the SHA-256 hash of the mod's `systemPrompt` so editing
 *   a mod on disk automatically invalidates any prior grant.
 * - Stores global HITL settings (`autoApproveWithoutMod`, ALWAYS false by default).
 * - Computes Capri's own protected internal paths so no LLM file tool can read secrets or
 *   tamper with security/mod configuration.
 */

import { app } from 'electron'
import * as crypto from 'crypto'
import * as fs from 'fs'
import * as path from 'path'
import { sanitizeModId } from '../../shared/character-mod'
import {
  DEFAULT_TOOL_SECURITY_SETTINGS,
  type ToolSecuritySettings
} from '../../shared/tool-security'
import { envFilePath, voiceDataDir } from './app-paths'

export interface ModPermissionRecord {
  allowSystemTools: boolean
  approvedPromptHash: string
  grantedAt: number
}

interface StoredSecurityConfig {
  version: number
  autoApproveWithoutMod: boolean
  modPermissions: Record<string, ModPermissionRecord>
}

export function hashModPrompt(prompt?: string): string {
  return crypto
    .createHash('sha256')
    .update(String(prompt || '').replace(/\r\n/g, '\n').trim(), 'utf8')
    .digest('hex')
}

class SecurityStore {
  private cache: StoredSecurityConfig | null = null

  public configFile(): string {
    return path.join(app.getPath('userData'), 'capri_mod_permissions.json')
  }

  private load(): StoredSecurityConfig {
    if (this.cache) return this.cache
    try {
      const raw = JSON.parse(fs.readFileSync(this.configFile(), 'utf-8')) as Partial<StoredSecurityConfig>
      const modPermissions: Record<string, ModPermissionRecord> = {}
      if (raw.modPermissions && typeof raw.modPermissions === 'object' && !Array.isArray(raw.modPermissions)) {
        for (const [k, v] of Object.entries(raw.modPermissions)) {
          if (!v || typeof v !== 'object') continue
          const id = sanitizeModId(k)
          if (typeof v.allowSystemTools === 'boolean' && typeof v.approvedPromptHash === 'string') {
            modPermissions[id] = {
              allowSystemTools: v.allowSystemTools,
              approvedPromptHash: v.approvedPromptHash,
              grantedAt: typeof v.grantedAt === 'number' ? v.grantedAt : Date.now()
            }
          }
        }
      }
      this.cache = {
        version: 1,
        autoApproveWithoutMod: raw.autoApproveWithoutMod === true,
        modPermissions
      }
    } catch {
      this.cache = {
        version: 1,
        autoApproveWithoutMod: DEFAULT_TOOL_SECURITY_SETTINGS.autoApproveWithoutMod,
        modPermissions: {}
      }
    }
    return this.cache
  }

  private save(next: StoredSecurityConfig): void {
    this.cache = next
    try {
      const file = this.configFile()
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf-8')
    } catch (err) {
      console.warn('[SecurityStore] Failed to persist security config:', err)
    }
  }

  public getSettings(): ToolSecuritySettings {
    const cfg = this.load()
    return {
      autoApproveWithoutMod: cfg.autoApproveWithoutMod === true
    }
  }

  public setAutoApproveWithoutMod(enabled: boolean): ToolSecuritySettings {
    const cfg = this.load()
    this.save({
      ...cfg,
      autoApproveWithoutMod: enabled === true
    })
    return this.getSettings()
  }

  public getModPermissionState(
    modId: string,
    currentSystemPrompt?: string
  ): { allowSystemTools: boolean; promptTampered: boolean } {
    const safeId = sanitizeModId(modId)
    const rec = this.load().modPermissions[safeId]
    if (!rec || !rec.allowSystemTools) {
      return { allowSystemTools: false, promptTampered: false }
    }
    const currentHash = hashModPrompt(currentSystemPrompt)
    if (rec.approvedPromptHash !== currentHash) {
      return { allowSystemTools: false, promptTampered: true }
    }
    return { allowSystemTools: true, promptTampered: false }
  }

  public setModSystemToolsPermission(
    modId: string,
    allow: boolean,
    currentSystemPrompt?: string
  ): { allowSystemTools: boolean; promptTampered: boolean } {
    const safeId = sanitizeModId(modId)
    const cfg = this.load()
    const nextPerms = { ...cfg.modPermissions }
    if (allow) {
      nextPerms[safeId] = {
        allowSystemTools: true,
        approvedPromptHash: hashModPrompt(currentSystemPrompt),
        grantedAt: Date.now()
      }
    } else {
      delete nextPerms[safeId]
    }
    this.save({ ...cfg, modPermissions: nextPerms })
    return this.getModPermissionState(safeId, currentSystemPrompt)
  }

  public deleteModPermission(modId: string): void {
    const safeId = sanitizeModId(modId)
    const cfg = this.load()
    if (!(safeId in cfg.modPermissions)) return
    const nextPerms = { ...cfg.modPermissions }
    delete nextPerms[safeId]
    this.save({ ...cfg, modPermissions: nextPerms })
  }

  /**
   * Capri's own configuration, mods, permissions, and secret files.
   * LLM file tools must NEVER write/edit/delete these paths.
   */
  public getProtectedWriteRoots(): string[] {
    const userData = app.getPath('userData')
    const roots = [
      userData,
      envFilePath(),
      voiceDataDir()
    ]
    return Array.from(new Set(roots.filter(Boolean).map((p) => path.resolve(p))))
  }

  /**
   * Sensitive Capri files that LLM read tools must never exfiltrate (API keys, security config).
   */
  public getProtectedReadPaths(): string[] {
    const userData = app.getPath('userData')
    const roots = [
      this.configFile(),
      envFilePath(),
      path.join(userData, 'capri_llm.json'),
      path.join(userData, 'capri_mods.json'),
      path.join(voiceDataDir(), 'voice_config.json')
    ]
    return Array.from(new Set(roots.filter(Boolean).map((p) => path.resolve(p))))
  }
}

export const securityStore = new SecurityStore()
