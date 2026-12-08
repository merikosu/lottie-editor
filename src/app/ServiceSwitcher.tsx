import { Check, ChevronDown, Gauge, Home, Paintbrush, PenTool } from 'lucide-react'
import { DropdownMenu as RadixDropdown } from 'radix-ui'
import { primaryShortcut, useCommands } from '@/commands/registry'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  Kbd,
  MenuSeparator,
} from '@/components/ui'
import { menuItemClass } from '@/components/ui/menu'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { Logo } from './Logo'
import { navigate, useRoute, type Route } from './router'

const SERVICES: { route: Exclude<Route, 'home'>; icon: typeof PenTool; command: string }[] = [
  { route: 'edit', icon: PenTool, command: 'app.edit' },
  { route: 'customize', icon: Paintbrush, command: 'app.customize' },
  { route: 'optimize', icon: Gauge, command: 'app.optimize' },
]

/**
 * The app mark with the current service: a menu to go home or to another service. Switching
 * is rare (and has ⌥1–⌥3), so it takes one word of the top bar instead of three tabs.
 */
export function ServiceSwitcher() {
  const t = useT()
  const route = useRoute()
  const commands = useCommands()
  const s = t.app.services
  const labels = { home: s.home, edit: s.edit, customize: s.customize, optimize: s.optimize }
  const hints = { edit: s.editHint, customize: s.customizeHint, optimize: s.optimizeHint }
  const current = route === 'home' ? null : labels[route]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="service-switcher"
          // Names the menu and still contains the visible service name.
          aria-label={current ? `${s.label}: ${current}` : s.label}
          className="flex h-7 shrink-0 items-center gap-1.5 rounded-md pr-1.5 pl-1 text-fg hover:bg-hover data-[state=open]:bg-hover"
        >
          <Logo size={20} />
          {current && <span className="hidden text-sm font-medium sm:inline">{current}</span>}
          <ChevronDown size={14} className="text-fg-subtle" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[300px]">
        <RadixDropdown.RadioGroup value={route} onValueChange={(v) => navigate(v as Route)}>
          <ServiceItem value="home" icon={Home} label={labels.home} />
          <MenuSeparator />
          {SERVICES.map(({ route: r, icon, command }) => (
            <ServiceItem
              key={r}
              value={r}
              icon={icon}
              label={labels[r]}
              hint={hints[r]}
              shortcut={primaryShortcut(commands.get(command))}
            />
          ))}
        </RadixDropdown.RadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ServiceItem({
  value,
  icon: Icon,
  label,
  hint,
  shortcut,
}: {
  value: Route
  icon: typeof PenTool
  label: string
  hint?: string
  shortcut?: string
}) {
  return (
    <RadixDropdown.RadioItem
      value={value}
      className={cn(menuItemClass, hint && 'h-auto items-start py-1.5')}
    >
      <Icon
        size={14}
        className={cn(
          'shrink-0 text-fg-muted group-data-[highlighted]:text-accent-fg',
          hint && 'mt-0.5',
        )}
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span>{label}</span>
        {hint && (
          <span className="text-xs text-fg-muted group-data-[highlighted]:text-accent-fg/80">
            {hint}
          </span>
        )}
      </span>
      {shortcut && (
        <Kbd
          shortcut={shortcut}
          className={cn('pl-2 group-data-[highlighted]:text-accent-fg/80', hint && 'mt-px')}
        />
      )}
      <span className={cn('flex w-4 shrink-0 justify-center', hint && 'mt-0.5')}>
        <RadixDropdown.ItemIndicator>
          <Check size={13} aria-hidden />
        </RadixDropdown.ItemIndicator>
      </span>
    </RadixDropdown.RadioItem>
  )
}
