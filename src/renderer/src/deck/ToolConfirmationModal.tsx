import React, { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileEdit, FilePlus2, ShieldAlert, Terminal, Trash2, X, XCircle } from 'lucide-react'
import type { ToolConfirmationRequest } from '../../../shared/tool-security'
import { useUiLang } from '../utils/useUiLang'

/**
 * Mandatory Human-in-the-Loop confirmation modal for dangerous system tools
 * (`run_command`, `write_file`, `edit_file`, `delete_path`).
 *
 * Security properties:
 * - Shows the FULL untruncated command (for run_command) or exact canonical path & operation (for files).
 * - Highlights clearly when a `.caprimod` is active.
 * - Closing via X, backdrop click, or Escape ALWAYS denies execution (fail-closed).
 */
export const ToolConfirmationModal: React.FC = () => {
  const isEs = useUiLang() === 'es'
  const [request, setRequest] = useState<ToolConfirmationRequest | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!window.api?.security) return
    void window.api.security.getPendingToolConfirm().then((pending) => {
      if (pending) setRequest(pending)
    })
    const unsubReq = window.api.security.onToolConfirmRequest((req) => {
      setSubmitting(false)
      setRequest(req)
    })
    const unsubClear = window.api.security.onToolConfirmCleared(({ requestId }) => {
      setRequest((cur) => (cur && cur.requestId === requestId ? null : cur))
      setSubmitting(false)
    })
    return () => {
      unsubReq()
      unsubClear()
    }
  }, [])

  const decide = async (approved: boolean) => {
    if (!request || submitting) return
    setSubmitting(true)
    const id = request.requestId
    try {
      await window.api.security.respondToolConfirm(id, approved)
    } finally {
      setRequest((cur) => (cur && cur.requestId === id ? null : cur))
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!request) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        void decide(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [request, submitting])

  if (!request) return null

  const operationInfo = (() => {
    switch (request.operation) {
      case 'command':
        return {
          icon: <Terminal size={16} className="text-yellow-400 shrink-0" />,
          label: isEs ? 'Ejecutar comando en el sistema (run_command)' : 'Execute system command (run_command)'
        }
      case 'write':
        return {
          icon: <FilePlus2 size={16} className="text-yellow-400 shrink-0" />,
          label: isEs ? 'Crear o sobrescribir archivo (write_file)' : 'Create or overwrite file (write_file)'
        }
      case 'edit':
        return {
          icon: <FileEdit size={16} className="text-yellow-400 shrink-0" />,
          label: isEs ? 'Modificar archivo existente (edit_file)' : 'Modify existing file (edit_file)'
        }
      case 'delete':
        return {
          icon: <Trash2 size={16} className="text-red-400 shrink-0" />,
          label: isEs ? 'Eliminar archivo o carpeta (delete_path)' : 'Delete file or folder (delete_path)'
        }
    }
  })()

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-text"
      role="dialog"
      aria-modal="true"
      aria-label={isEs ? 'Confirmación de seguridad requerida' : 'Security confirmation required'}
      onClick={(e) => {
        if (e.target === e.currentTarget) void decide(false)
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#0e0809] border-2 border-yellow-500/80 shadow-[0_0_40px_rgba(234,179,8,0.2)] text-stone-100">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-yellow-950/40 border-b border-yellow-500/40 shrink-0">
          <div className="flex items-center gap-2.5">
            <ShieldAlert size={18} className="text-yellow-400 shrink-0" />
            <span className="cp-title text-[15px] text-yellow-300 uppercase tracking-wide">
              {isEs ? 'Confirmación de Seguridad Obligatoria' : 'Mandatory Security Confirmation'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void decide(false)}
            title={isEs ? 'Cerrar y rechazar' : 'Close and reject'}
            className="p-1 text-stone-400 hover:text-red-400 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3 text-[13px] cp-scroll">
          <div className="flex items-center gap-2 p-2.5 bg-black/70 border border-stone-800">
            {operationInfo.icon}
            <span className="font-bold text-white">{operationInfo.label}</span>
          </div>

          {request.activeModName && (
            <div className="flex items-start gap-2.5 p-3 bg-red-950/50 border border-red-500/70 text-red-200 text-[12px]">
              <AlertTriangle size={16} className="text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-red-300">
                  {isEs
                    ? `Mod activo: "${request.activeModName}"`
                    : `Active Character Mod: "${request.activeModName}"`}
                </div>
                <p className="mt-0.5 text-red-200/90">
                  {isEs
                    ? 'Verificá cuidadosamente que esta acción haya sido pedida por vos y no inyectada por el mod.'
                    : 'Carefully verify that YOU explicitly requested this action and that it was not injected by the mod.'}
                </p>
              </div>
            </div>
          )}

          {request.operation === 'command' ? (
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-yellow-400 font-bold">
                {isEs ? 'Comando completo (sin truncar):' : 'Full command (untruncated):'}
              </div>
              <pre className="p-3 bg-black border border-yellow-500/40 text-cyan-200 font-mono text-[12px] whitespace-pre-wrap break-all max-h-60 overflow-y-auto cp-scroll">
                {request.command || '(empty)'}
              </pre>
              <div className="text-[11px] text-stone-400 font-mono break-all">
                {isEs ? 'Directorio de trabajo: ' : 'Working directory: '}
                <span className="text-stone-200">{request.cwd}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-[11px] uppercase tracking-wider text-yellow-400 font-bold">
                {isEs ? 'Ruta exacta:' : 'Exact target path:'}
              </div>
              <div className="p-2.5 bg-black border border-yellow-500/40 text-cyan-200 font-mono text-[12px] break-all">
                {request.targetPath || '(unknown)'}
              </div>

              {request.targetPreview && (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-stone-400 mb-1">
                    {isEs ? 'Texto a reemplazar:' : 'Target text to replace:'}
                  </div>
                  <pre className="p-2.5 bg-black/90 border border-stone-800 text-red-200/90 font-mono text-[11px] whitespace-pre-wrap break-all max-h-32 overflow-y-auto cp-scroll">
                    {request.targetPreview}
                  </pre>
                </div>
              )}

              {request.contentPreview && (
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-stone-400 mb-1">
                    {request.operation === 'edit'
                      ? isEs
                        ? 'Nuevo texto de reemplazo:'
                        : 'Replacement text:'
                      : isEs
                        ? 'Vista previa del contenido a escribir:'
                        : 'Content preview to write:'}
                  </div>
                  <pre className="p-2.5 bg-black/90 border border-stone-800 text-emerald-200/90 font-mono text-[11px] whitespace-pre-wrap break-all max-h-40 overflow-y-auto cp-scroll">
                    {request.contentPreview}
                  </pre>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-stone-400">
            {isEs
              ? 'Por seguridad, cerrar este diálogo o presionar Escape rechaza automáticamente la acción.'
              : 'For safety, closing this dialog or pressing Escape automatically rejects the action.'}
          </p>
        </div>

        {/* Footer Actions — Reject is default */}
        <div className="flex items-center justify-end gap-2.5 px-4 py-3 bg-black/70 border-t border-stone-800 shrink-0">
          <button
            type="button"
            autoFocus
            disabled={submitting}
            onClick={() => void decide(false)}
            className="flex items-center gap-1.5 px-4 py-2 bg-red-950/60 hover:bg-red-900/70 border border-red-500 text-red-200 font-bold text-[12px] uppercase cursor-pointer"
          >
            <XCircle size={14} />
            {isEs ? 'Rechazar' : 'Reject'}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void decide(true)}
            className="flex items-center gap-1.5 px-4 py-2 bg-cyan-950/60 hover:bg-cyan-900/70 border border-cyan-400 text-cyan-200 font-bold text-[12px] uppercase cursor-pointer"
          >
            <CheckCircle2 size={14} />
            {isEs ? 'Aprobar y Ejecutar' : 'Approve & Run'}
          </button>
        </div>
      </div>
    </div>
  )
}
