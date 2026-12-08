import {
  FilePlus2,
  FolderOpen,
  Gauge,
  Link2,
  Paintbrush,
  PenTool,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { navigate } from '@/app/router'
import { primaryShortcut, useCommand } from '@/commands/registry'
import { formatShortcut } from '@/commands/shortcuts'
import { Button, IconButton, Kbd } from '@/components/ui'
import { collectFiles, IO_DIALOG, pickFiles, showOpenUrl, useIo } from '@/features/io'
import { useT, type Dict } from '@/i18n'
import { cn } from '@/lib/cn'
import { useDocument } from '@/store/document'
import { openDialog } from '@/store/ui'
import { openInService, type ServiceRoute } from './actions'

/** Same icons as the service switcher in the top bar; each service has a hue for its icon. */
const SERVICES: { route: ServiceRoute; icon: LucideIcon; hue: string }[] = [
  { route: 'edit', icon: PenTool, hue: 'var(--le-service-edit)' },
  { route: 'customize', icon: Paintbrush, hue: 'var(--le-service-customize)' },
  { route: 'optimize', icon: Gauge, hue: 'var(--le-service-optimize)' },
]

/** Commands that switch to each service (their shortcuts are shown on the cards). */
const SERVICE_COMMANDS: Record<ServiceRoute, string> = {
  edit: 'app.edit',
  customize: 'app.customize',
  optimize: 'app.optimize',
}

/** Where a drop outside the cards goes (the page-wide drop opens files in the editor). */
const DEFAULT_ZONE: ServiceRoute = 'edit'

type CardState = 'idle' | 'zone' | 'target'

function serviceTitle(route: ServiceRoute, t: Dict): string {
  return route === 'edit'
    ? t.app.services.edit
    : route === 'customize'
      ? t.app.services.customize
      : t.app.services.optimize
}

/** The service card an event happened on, if any. */
function zoneOf(e: DragEvent): ServiceRoute | null {
  const card = e.target instanceof Element ? e.target.closest('[data-drop-zone]') : null
  return (card?.getAttribute('data-drop-zone') as ServiceRoute | null | undefined) ?? null
}

/**
 * Tracks the card under the pointer while files are dragged over the window (null elsewhere, so
 * leaving a card for the page margins is noticed too) and takes drops of animation files on a
 * card. The zone follows dragenter as well as dragover, so it changes in the same event as the
 * drag state and a stale zone never shows. The window listens to drops in the capture phase,
 * before the window-wide drop handler (FileDropOverlay), which then leaves a handled drop alone;
 * drops elsewhere open in the editor as usual.
 */
function useCardDrops(): ServiceRoute | null {
  const active = useIo((s) => s.drag === 'open')
  const [zone, setZone] = useState<ServiceRoute | null>(null)
  useEffect(() => {
    const track = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) setZone(zoneOf(e))
    }
    const onDrop = (e: DragEvent) => {
      const route = zoneOf(e)
      if (!route || !e.dataTransfer || e.defaultPrevented) return
      if (useIo.getState().drag !== 'open') return
      e.preventDefault()
      void collectFiles(e.dataTransfer).then((files) => {
        if (files.length) void openInService(route, files)
      })
    }
    window.addEventListener('dragenter', track)
    window.addEventListener('dragover', track)
    window.addEventListener('drop', onDrop, true)
    return () => {
      window.removeEventListener('dragenter', track)
      window.removeEventListener('dragover', track)
      window.removeEventListener('drop', onDrop, true)
    }
  }, [])
  return active ? zone : null
}

/** The service's icon on a square tinted with its hue. */
function ServiceIcon({ icon: Icon, hue }: { icon: LucideIcon; hue: string }) {
  return (
    <span
      style={{ '--hue': hue } as CSSProperties}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-[9px] text-[color:var(--hue)]',
        'bg-[color-mix(in_oklab,var(--hue)_13%,transparent)]',
        'shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--hue)_24%,transparent)]',
      )}
    >
      <Icon size={18} />
    </span>
  )
}

function ServiceCard({
  route,
  icon,
  hue,
  state,
  dropHint,
}: {
  route: ServiceRoute
  icon: LucideIcon
  hue: string
  state: CardState
  dropHint: string
}) {
  const t = useT()
  const shortcut = primaryShortcut(useCommand(SERVICE_COMMANDS[route]))
  const copy = t.home.services[route]
  const titleId = `le-home-${route}-title`
  const descriptionId = `le-home-${route}-description`
  const dragging = state !== 'idle'
  const target = state === 'target'
  const Icon = icon

  return (
    <section
      aria-labelledby={titleId}
      data-drop-zone={route}
      data-state={state}
      data-testid={`service-${route}`}
      className={cn(
        'relative grid min-w-0 overflow-hidden rounded-xl border bg-surface-1',
        'transition-[border-color,background-color] duration-150 ease-out',
        state === 'idle' ? 'border-line' : 'border-dashed',
        state === 'idle' &&
          'has-[>button:hover]:border-line-strong has-[>button:hover]:bg-surface-2',
        state === 'zone' && 'border-line-strong',
        target && 'border-accent',
      )}
    >
      {/* An accent tint over the card surface (rather than instead of it): same in both themes. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 bg-accent/[0.07] opacity-0',
          'transition-opacity duration-150 ease-out',
          target && 'opacity-100',
        )}
      />
      {/* The card keeps its size while it shows the drop label: both layers share one cell. */}
      <div
        className={cn(
          'pointer-events-none relative flex min-w-0 items-center gap-3 px-3.5 py-3 [grid-area:1/1]',
          'transition-opacity duration-150 ease-out',
          dragging && 'opacity-0',
        )}
        aria-hidden={dragging || undefined}
      >
        <ServiceIcon icon={icon} hue={hue} />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-md font-semibold text-fg">
            {serviceTitle(route, t)}
          </h2>
          <p id={descriptionId} className="truncate text-sm text-fg-subtle">
            {copy.description}
          </p>
        </div>
        {/* The shortcut that opens the service from anywhere (⌥1…⌥3), like this card does. */}
        {shortcut && <Kbd shortcut={shortcut} className="shrink-0 text-fg-faint" />}
      </div>
      {dragging && (
        <div
          className="pointer-events-none relative flex min-w-0 animate-fade-in items-center gap-3 px-3.5 [grid-area:1/1]"
          data-testid={`service-${route}-drop`}
        >
          <span className="flex size-9 shrink-0 items-center justify-center">
            <Icon size={18} className={target ? 'text-accent-text' : 'text-fg-subtle'} />
          </span>
          <div className="min-w-0">
            <div
              className={cn('truncate text-md font-medium', target ? 'text-fg' : 'text-fg-muted')}
            >
              {copy.drop}
            </div>
            <div className="truncate text-xs text-fg-subtle">{dropHint}</div>
          </div>
        </div>
      )}
      {/* The whole card switches to the service; drawn over the content, which it labels. */}
      <button
        type="button"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onClick={() => navigate(route)}
        data-testid={`home-go-${route}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-offset-1"
      />
    </section>
  )
}

/**
 * The three services as compact cards: a click switches to the service (as ⌥1…⌥3 do). While
 * files are dragged over the page the cards turn into drop zones, and dropping on one opens the
 * files in that service.
 */
export function ServiceCards() {
  const t = useT()
  const zones = useIo((s) => s.drag === 'open')
  const hovered = useCardDrops()
  const fileName = useDocument((s) => s.meta?.fileName)
  const rootRef = useRef<HTMLDivElement>(null)

  // A drag that starts while the cards are scrolled away brings them into view.
  useEffect(() => {
    if (!zones) return
    const el = rootRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > window.innerHeight) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [zones])

  const stateOf = (route: ServiceRoute): CardState =>
    !zones ? 'idle' : (hovered ?? DEFAULT_ZONE) === route ? 'target' : 'zone'

  const hintOf = (route: ServiceRoute): string => {
    if (route === 'optimize') return t.home.services.optimize.dropHint
    return fileName ? t.home.replaces(fileName) : t.home.services[route].dropHint
  }

  return (
    <div ref={rootRef} className="grid scroll-my-6 grid-cols-1 gap-2.5 md:grid-cols-3">
      {SERVICES.map(({ route, icon, hue }) => (
        <ServiceCard
          key={route}
          route={route}
          icon={icon}
          hue={hue}
          state={stateOf(route)}
          dropHint={hintOf(route)}
        />
      ))}
    </div>
  )
}

/**
 * The ways to bring an animation in, at the right of the header: a new one, one from a link, and
 * a file (the main action while nothing is open; "Continue editing" takes that role otherwise).
 */
export function OpenActions() {
  const t = useT()
  const hasDocument = useDocument((s) => s.doc !== null)
  return (
    <>
      <IconButton
        icon={FilePlus2}
        label={t.home.newAnimation}
        shortcut="mod+alt+n"
        size="lg"
        onClick={() => openDialog(IO_DIALOG.newDocument)}
        data-testid="home-new"
      />
      <IconButton
        icon={Link2}
        label={t.home.openUrl}
        size="lg"
        onClick={() => showOpenUrl()}
        data-testid="home-url"
      />
      <Button
        variant={hasDocument ? 'secondary' : 'primary'}
        size="lg"
        icon={FolderOpen}
        onClick={() => pickFiles((files) => void openInService('edit', files))}
        data-testid="home-open-edit"
        className="ml-1"
      >
        {t.home.services.edit.action}
        <span
          className={cn('ml-0.5 font-normal', hasDocument ? 'text-fg-subtle' : 'text-accent-fg/70')}
        >
          {formatShortcut('mod+o')}
        </span>
      </Button>
    </>
  )
}
