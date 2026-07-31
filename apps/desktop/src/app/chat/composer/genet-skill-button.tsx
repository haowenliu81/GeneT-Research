import { IconDna2 } from '@tabler/icons-react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** Composer shortcut that inserts the GeneT slash-skill invocation. */
export function GeneTSkillButton({ onInsert }: { onInsert: (text: string) => void }) {
  return (
    <Button
      aria-label="插入 GeneT Skill 指令"
      className={cn(
        'h-(--composer-control-size) shrink-0 gap-1.5 rounded-full px-2.5 text-[0.68rem] font-semibold transition-all',
        'text-(--ui-text-tertiary) hover:bg-[color-mix(in_srgb,#2a7195_9%,transparent)] hover:text-[#2a7195]'
      )}
      onClick={() => onInsert('/genet ')}
      type="button"
      variant="ghost"
    >
      <IconDna2 aria-hidden className="size-3.5" stroke={2.1} />
      <span className="hidden sm:inline">GeneT Skill</span>
    </Button>
  )
}
