import type { ReactNode } from 'react'

const paths = {
  brand: <path d="M3 17 11 5h5L8 17H3Zm9 0 6-9h4l-6 9h-4Z" fill="currentColor" stroke="none" />,
  today: <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3z"/>,
  log: <><rect x="5" y="5" width="14" height="15" rx="2"/><path d="M9 5V3m6 2V3m-6 9h6m-3-3v6"/></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4m8-4v4M4 10h16m-11 5h1m4 0h1"/></>,
  goal: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".5"/></>,
  planner: <path d="M5 6h14M5 12h14M5 18h14M9 4v4m6 2v4m-5 2v4"/>,
  analytics: <path d="M5 20v-6m5 6V9m5 11v-9m5 9V4"/>,
  achievements: <><path d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H4v1a4 4 0 0 0 4 4m8-5h4v1a4 4 0 0 1-4 4m-4 2v5m-4 2h8"/><path d="M8 20v-2h8v2"/></>,
  settings: <><path d="m10 4-.6 2.1-2 .9L5.5 6l-2 3.5L5 11v2l-1.5 1.5 2 3.5 1.9-.9 2 .9.6 2h4l.6-2 2-.9 1.9.9 2-3.5L19 13v-2l1.5-1.5-2-3.5-1.9 1-2-.9L14 4z"/><circle cx="12" cy="12" r="2.5"/></>,
  backup: <><path d="M7 9H5l-2 5v5h18v-5l-2-5h-2M3 14h6l1 2h4l1-2h6M12 3v9m-3-6 3-3 3 3"/></>,
  more: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  reps: <path d="M6 12h12M3 9v6m3-8v10m12-10v10m3-8v6"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  left: <path d="m15 5-7 7 7 7"/>,
  right: <path d="m9 5 7 7-7 7"/>,
  ready: <path d="m5 12 4 4L19 6"/>,
  reduce: <path d="M5 8l5 5 3-3 6 6m-5 0h5v-5"/>,
  rest: <path d="M9 6v12m6-12v12"/>,
} satisfies Record<string, ReactNode>

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export function ScreenHeading({ title, intro, actions }: { title: string; intro?: string; actions?: ReactNode }) {
  return <header className="training-heading"><div><h1>{title}</h1>{intro && <p>{intro}</p>}</div>
    {actions && <div className="training-heading-actions">{actions}</div>}
  </header>
}
