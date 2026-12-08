import { FolderOpen, PenTool } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger, MenuItem } from '@/components/ui'
import { useLanguage, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { featuredSample, SAMPLES, type SampleInfo } from '@/samples'
import { LottiePreview } from './LottiePreview'
import { formatDuration } from './format'
import { TruncatedText } from './TruncatedText'

export type SampleLayout = 'grid' | 'bento'

/**
 * Cards of the built-in samples with live previews.
 *
 * - `grid`: equal cards whose previews play while hovered or focused (the samples dialog, the
 *   editor's start page).
 * - `bento`: the sample of the day as a large card, the others around it, every preview playing
 *   while on screen (the home page). `extra` fills the last cell.
 */
export function SampleGrid({
  onOpen,
  menuItems,
  layout = 'grid',
  extra,
  className,
  autoFocus,
}: {
  onOpen: (id: string) => void
  /**
   * Extra context menu items for a card (e.g. "Open in Customize" on the home page). Without
   * them the cards have no context menu.
   */
  menuItems?: (id: string) => ReactNode
  layout?: SampleLayout
  /** A last cell after the samples (bento only). */
  extra?: ReactNode
  className?: string
  /** Focus the first card (in the samples dialog, rather than its close button). */
  autoFocus?: boolean
}) {
  const t = useT()
  const [active, setActive] = useState<string | null>(null)
  const leave = (id: string) => setActive((current) => (current === id ? null : current))
  const bento = layout === 'bento'
  const featured = bento ? featuredSample() : null
  const samples = featured ? [featured, ...SAMPLES.filter((s) => s !== featured)] : SAMPLES

  return (
    <ul
      className={cn(
        bento
          ? 'grid grid-cols-2 gap-3 md:grid-cols-4'
          : 'grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3',
        className,
      )}
    >
      {samples.map((sample, index) => {
        const card = (
          <SampleCard
            sample={sample}
            featured={sample === featured}
            bento={bento}
            playing={active === sample.id}
            autoFocus={autoFocus && index === 0}
            onOpen={() => onOpen(sample.id)}
            onActive={(on) => (on ? setActive(sample.id) : leave(sample.id))}
          />
        )
        return (
          <li
            key={sample.id}
            className={cn('min-w-0', sample === featured && 'col-span-2 md:row-span-2')}
          >
            {menuItems ? (
              <ContextMenu>
                <ContextMenuTrigger asChild>{card}</ContextMenuTrigger>
                <ContextMenuContent>
                  <MenuItem kind="context" icon={FolderOpen} onSelect={() => onOpen(sample.id)}>
                    {t.io.recent.open}
                  </MenuItem>
                  {menuItems(sample.id)}
                </ContextMenuContent>
              </ContextMenu>
            ) : (
              card
            )}
          </li>
        )
      })}
      {bento && extra && <li className="min-w-0">{extra}</li>}
    </ul>
  )
}

function SampleCard({
  sample,
  featured,
  bento,
  playing,
  autoFocus,
  onOpen,
  onActive,
  ...rest
}: {
  sample: SampleInfo
  featured: boolean
  bento: boolean
  playing: boolean
  autoFocus?: boolean
  onOpen: () => void
  onActive: (active: boolean) => void
}) {
  const t = useT()
  const language = useLanguage()
  const name = (t.io.samples.names as Record<string, string>)[sample.id] ?? sample.name
  const feature = (t.io.samples.features as Record<string, string>)[sample.id] ?? ''
  const duration = `${formatDuration(sample.frames, sample.fps, language)} ${t.common.secondsShort}`
  const size = `${sample.width} × ${sample.height} · ${duration}`

  return (
    <button
      type="button"
      data-testid={`sample-${sample.id}`}
      data-featured={featured || undefined}
      autoFocus={autoFocus}
      onClick={onOpen}
      onPointerEnter={() => onActive(true)}
      onPointerLeave={() => onActive(false)}
      // Keyboard focus previews like hover does; a focused card after a click stays still.
      onFocus={(e) => e.currentTarget.matches(':focus-visible') && onActive(true)}
      onBlur={() => onActive(false)}
      // The context menu trigger passes its props (and its open state) through.
      {...rest}
      className={cn(
        'group flex h-full w-full flex-col overflow-hidden border border-line bg-surface-1 text-left',
        'hover:border-line-strong focus-visible:outline-offset-1 data-[state=open]:border-line-strong',
        bento
          ? cn(
              'rounded-xl transition-[border-color,box-shadow,translate] duration-200 ease-out',
              'hover:shadow-[0_18px_40px_-24px_rgb(0_0_0/0.75)] motion-safe:hover:-translate-y-0.5',
            )
          : 'rounded-lg transition-colors duration-100',
      )}
    >
      <div
        className={cn(
          'relative w-full overflow-hidden',
          // A real border, not an inset shadow: the preview would be painted over it.
          bento
            ? 'bg-[linear-gradient(180deg,rgb(255_255_255/0.02),transparent_70%)]'
            : 'bg-surface-2',
          featured ? 'aspect-[16/10] md:aspect-auto md:min-h-0 md:flex-1' : 'aspect-[4/3]',
        )}
      >
        <LottiePreview
          source={sample.load}
          poster={sample.poster}
          playing={playing}
          autoplay={bento}
          className={cn(
            'absolute',
            featured ? 'inset-x-[14%] inset-y-[6%]' : bento ? 'inset-[8%]' : 'inset-[9%]',
            bento && 'transition-transform duration-300 ease-out motion-safe:group-hover:scale-105',
          )}
        />
        {featured && (
          <span className="absolute top-3 left-3 rounded-full border border-line bg-surface-1/80 px-2 py-0.5 text-xs font-medium text-fg-muted backdrop-blur-sm">
            {t.io.samples.featured}
          </span>
        )}
      </div>
      {featured ? (
        <div className="flex min-w-0 items-center gap-3 border-t border-line-subtle px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex min-w-0 items-baseline gap-2">
              <TruncatedText text={name} className="text-lg font-semibold text-fg" />
              <span className="shrink-0 text-xs text-fg-faint tabular-nums">{size}</span>
            </div>
            <TruncatedText text={feature} className="text-sm text-fg-subtle" />
          </div>
          {/* Looks like a button; the whole card is the button. */}
          <span
            aria-hidden
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-accent px-3 text-base font-medium text-accent-fg transition-colors duration-100 group-hover:bg-accent-hover max-sm:hidden"
          >
            <PenTool size={14} />
            {t.io.samples.openFeatured}
          </span>
        </div>
      ) : (
        <div
          className={cn(
            'flex min-w-0 flex-col',
            bento ? 'border-t border-line-subtle px-3 pt-2 pb-2.5' : 'px-2.5 pt-2 pb-2.5',
          )}
        >
          <TruncatedText
            text={name}
            className={cn('font-medium text-fg', bento ? 'text-base' : 'text-sm')}
          />
          <span className="mt-0.5 truncate text-xs text-fg-subtle tabular-nums">{size}</span>
          <TruncatedText text={feature} className="text-xs text-fg-subtle" />
        </div>
      )}
    </button>
  )
}
