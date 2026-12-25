import React from 'react'

export function PageIntro({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-[65ch] space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px] sm:leading-tight">
          {title}
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}
