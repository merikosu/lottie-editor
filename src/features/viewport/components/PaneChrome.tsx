/**
 * Small UI floating over a viewport pane: compare labels, the preview error banner, the
 * "expressions are disabled" notice and the delayed loading indicator.
 */
import { ShieldAlert, SquareFunction, TriangleAlert, X } from 'lucide-react'
import { useMemo } from 'react'
import { layout } from '@/app/layout'
import { getCommand, runCommand } from '@/commands/registry'
import {
  Button,
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
  Spinner,
  Switch,
  Tooltip,
} from '@/components/ui'
import { ThemePreviewBadge } from '@/features/themes'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { useDocument } from '@/store/document'
import { usePlayback } from '@/store/playback'
import { setPrefs, usePrefs } from '@/store/prefs'
import { documentHasExpressions } from '../lib/expressions'
import { pathTargetsAt } from '../path-edit/geometry'
import { pathKeyStatus, togglePathKeys } from '../path-edit/gesture'
import { exitPathEdit, usePathEdit, usePathEditing } from '../path-edit/state'
import { dismissExpressionsNotice, useViewport } from '../store'

/** Shared look of the chips floating over the canvas (11px, translucent panel, hairline). */
export const chipClass =
  'inline-flex h-6 items-center gap-1.5 rounded-md bg-surface-1/80 px-2 text-xs text-fg-muted tabular-nums shadow-[inset_0_0_0_1px_var(--le-line)]'

/** "Original" / "Edited" label of each half in compare mode. */
export function CompareLabel({ kind }: { kind: 'original' | 'edited' }) {
  const t = useT()
  const unchanged = useDocument((s) => s.doc === s.original)
  return (
    <div
      className={cn(chipClass, 'shrink-0 text-fg')}
      data-testid={`compare-label-${kind}`}
      data-pane-chrome=""
    >
      <span className="font-medium">
        {kind === 'original' ? t.viewport.original : t.viewport.edited}
      </span>
      {kind === 'edited' && unchanged && (
        <span className="text-fg-subtle">· {t.viewport.noChanges}</span>
      )}
    </div>
  )
}

function showIssues() {
  if (getCommand('anim.issues')) {
    runCommand('anim.issues')
    return
  }
  setPrefs({ rightTab: 'issues' })
  if (layout().isRightCollapsed()) layout().toggleRight()
}

/** Compact banner when the preview fails; the canvas keeps the last good frame. */
export function PreviewErrorBanner({ onRetry }: { onRetry: () => void }) {
  const t = useT()
  const error = useViewport((s) => s.error)
  if (!error) return null
  const tooltip = (
    <span className="block break-words">
      {error.message}
      {error.detail && <span className="mt-0.5 block font-mono text-fg-muted">{error.detail}</span>}
    </span>
  )
  return (
    <div
      role="alert"
      key={error.id}
      data-testid="preview-error"
      data-pane-chrome=""
      className="pointer-events-auto flex max-w-[640px] min-w-0 animate-pop-in flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg bg-surface-3 py-1 pr-1 pl-2.5 text-sm shadow-popover"
    >
      <div className="flex h-6 min-w-0 flex-[1_1_160px] items-center gap-2">
        <TriangleAlert size={14} className="shrink-0 text-danger" />
        <Tooltip content={tooltip}>
          <span className="min-w-0 truncate">
            <span className="font-medium text-fg">{t.viewport.previewFailed}:</span>{' '}
            <span className="text-fg-muted">{error.message}</span>
          </span>
        </Tooltip>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button size="sm" variant="ghost" onClick={showIssues}>
          {t.viewport.showIssues}
        </Button>
        <Button size="sm" variant="secondary" onClick={onRetry}>
          {t.viewport.tryAgain}
        </Button>
      </div>
    </div>
  )
}

/**
 * The document contains expressions. They run code from the file, so they are opt-in: the chip
 * says whether they are evaluated and its popover explains the risk and switches them. It stays
 * visible in both states (the way back) and can be dismissed per document.
 */
export function ExpressionsNotice() {
  const t = useT()
  const doc = useDocument((s) => s.doc)
  const docId = useDocument((s) => s.meta?.id ?? null)
  const running = usePrefs((s) => s.runExpressions)
  const dismissed = useViewport((s) => s.expressionsNoticeDismissed)
  // Cached per layer object: after an edit only the changed layers are re-scanned.
  const hasExpressions = useMemo(() => documentHasExpressions(doc), [doc])
  if (!hasExpressions || !docId || dismissed === docId) return null
  // Split chip: the label opens the popover, × dismisses. Focus rings stay inside each part.
  const part = 'flex h-full items-center transition-colors focus-visible:outline-offset-[-2px]'
  return (
    <Popover>
      <PopoverAnchor asChild>
        <div
          className={cn(chipClass, 'pointer-events-auto shrink-0 gap-0 p-0')}
          data-testid="expressions-notice"
          data-state={running ? 'on' : 'off'}
          data-pane-chrome=""
        >
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                part,
                'gap-1.5 rounded-l-md pr-1.5 pl-2 text-fg-muted hover:text-fg data-[state=open]:text-fg',
              )}
            >
              <SquareFunction size={14} className={running ? 'text-fg-subtle' : 'text-warning'} />
              {running ? t.viewport.expressionsOn : t.viewport.expressionsOff}
            </button>
          </PopoverTrigger>
          <Tooltip content={t.viewport.dismiss}>
            <button
              type="button"
              aria-label={t.viewport.dismiss}
              onClick={() => dismissExpressionsNotice(docId)}
              className={cn(part, 'w-6 justify-center rounded-r-md text-fg-subtle hover:text-fg')}
            >
              <X size={12} />
            </button>
          </Tooltip>
        </div>
      </PopoverAnchor>
      <PopoverContent side="bottom" align="end" className="w-72 p-0">
        <div className="flex gap-2.5 p-3">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-warning" />
          <div className="min-w-0">
            <div className="text-sm font-medium text-fg">{t.viewport.expressionsTitle}</div>
            <p className="mt-1 text-xs text-fg-muted">{t.viewport.expressionsBody}</p>
          </div>
        </div>
        <label className="flex h-10 cursor-default items-center justify-between gap-3 border-t border-line px-3 text-sm text-fg">
          {t.viewport.expressionsEnable}
          <Switch
            checked={running}
            onCheckedChange={(runExpressions) => setPrefs({ runExpressions })}
            aria-label={t.viewport.expressionsEnable}
          />
        </label>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Top edge of a pane: compare label (left), error banner (center) and expressions notice
 * (right) in one wrapping row, so narrow panes stack them instead of overlapping.
 */
export function PaneTopBar({
  kind,
  compare,
  onRetry,
}: {
  kind: 'original' | 'edited'
  compare: boolean
  onRetry: () => void
}) {
  const edited = kind === 'edited'
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex flex-wrap items-start gap-2">
      {compare && <CompareLabel kind={kind} />}
      {/* A themed canvas must never pass for the document's own colors. */}
      {edited && (
        <div className="flex shrink-0 empty:hidden" data-pane-chrome="">
          <ThemePreviewBadge />
        </div>
      )}
      {edited && (
        <div className="flex min-w-0 flex-[1_1_320px] justify-center gap-2 empty:hidden">
          <PathEditChip />
          <PreviewErrorBanner onRetry={onRetry} />
        </div>
      )}
      {edited && (
        <div className="ml-auto flex shrink-0 empty:hidden">
          <ExpressionsNotice />
        </div>
      )}
    </div>
  )
}

/**
 * Key button of the edited paths (◇ static, ◈ animated, ◆ key at the playhead), like a
 * property's key button in the inspector: a shape is animated by keying its path.
 */
function PathKeyButton() {
  const t = useT()
  const session = usePathEdit((s) => s.session)
  const doc = useDocument((s) => s.doc)
  const frame = usePlayback((s) => s.frame)
  if (!session || !doc) return null
  const targets = pathTargetsAt(doc, session.targets, frame)
  if (!targets.length) return null
  const status = pathKeyStatus(doc, targets)
  const at = String(Math.round(frame * 100) / 100)
  const hint =
    status === 'key'
      ? t.inspector.key.remove(at)
      : status === 'animated'
        ? t.inspector.key.add(at)
        : t.inspector.key.animate(at)
  return (
    <Tooltip content={hint}>
      <button
        type="button"
        aria-pressed={status === 'key'}
        data-status={status}
        data-testid="path-key-button"
        onClick={() => togglePathKeys(targets, status)}
        className={cn(
          'inline-flex h-5 shrink-0 items-center gap-1.5 rounded-sm px-1.5 font-medium whitespace-nowrap shadow-[inset_0_0_0_1px_var(--le-line-strong)] transition-colors duration-100',
          status === 'key'
            ? 'bg-accent-subtle text-accent-text hover:bg-accent/30'
            : 'bg-surface-2 text-fg hover:bg-surface-3',
        )}
      >
        <svg
          width={10}
          height={10}
          viewBox="0 0 10 10"
          aria-hidden
          className={status === 'static' ? 'text-fg-muted' : 'text-accent'}
        >
          <path
            d="M5 0.85 9.15 5 5 9.15 0.85 5Z"
            fill={status === 'key' ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          {status === 'animated' && <path d="M5 3.4 6.6 5 5 6.6 3.4 5Z" fill="currentColor" />}
        </svg>
        {status === 'key' ? t.viewport.path.removeKey : t.viewport.path.addKey}
      </button>
    </Tooltip>
  )
}

/** Path edit mode is on: what it is, how it works (tooltip), its key button and a way out. */
function PathEditChip() {
  const t = useT()
  const editing = usePathEditing()
  if (!editing) return null
  return (
    <div
      className={cn(chipClass, 'pointer-events-auto h-7 shrink-0 gap-2 pr-1 pl-2.5 text-fg')}
      data-pane-chrome=""
      data-testid="path-edit-chip"
    >
      <Tooltip content={<span className="block max-w-72">{t.viewport.path.hint}</span>}>
        <span className="cursor-default">{t.viewport.path.editing}</span>
      </Tooltip>
      <PathKeyButton />
      <Button size="xs" variant="secondary" onClick={exitPathEdit}>
        {t.viewport.path.doneButton}
      </Button>
    </div>
  )
}

/** Spinner for slow first loads; fades in after 300 ms so fast loads never flash it. */
export function LoadingIndicator() {
  const t = useT()
  // A failed first load is over too: the error banner explains it.
  const done = useViewport((s) => s.ready || s.error !== null)
  if (done) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div
        className={cn(chipClass, '[animation:le-fade-in_150ms_ease-out_300ms_forwards] opacity-0')}
      >
        <Spinner size={12} />
        {t.viewport.loading}
      </div>
    </div>
  )
}
