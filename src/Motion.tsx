import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

const number = new Intl.NumberFormat()
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** A number whose digits roll to their new value. Movement is CSS only; assistive technology reads the plain number. */
export function Odometer({ value }: { value: number }) {
  const text = number.format(value)
  return <span className="odometer"><span className="sr-only">{text}</span><span className="odometer-digits" aria-hidden="true">
    {[...text].map((character, index) => {
      const place = text.length - index
      return /\d/.test(character)
        ? <span className="odometer-digit" key={place}><span style={{ '--digit': Number(character) } as CSSProperties}>{'0123456789'.split('').map(digit => <b key={digit}>{digit}</b>)}</span></span>
        : <span key={place}>{character}</span>
    })}
  </span></span>
}

/** Progress ring. `burst` changes after each saved set and replays the pop. */
export function Ring({ percent, done, label, burst, children }: {
  percent: number; done: boolean; label: string; burst?: { id: string; reps: number }; children: ReactNode
}) {
  const amount = Math.min(100, Math.max(0, percent))
  return <div className={`ring${done ? ' is-done' : ''}`} style={{ '--percent': amount } as CSSProperties}>
    <svg viewBox="0 0 240 240" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(amount)}>
      <defs><linearGradient id="ring-fill" x1="0" y1="0" x2="1" y2="1"><stop className="ring-start" /><stop className="ring-end" offset="1" /></linearGradient></defs>
      <circle className="ring-track" cx="120" cy="120" r="104" />
      <circle className="ring-value" cx="120" cy="120" r="104" pathLength="100" stroke="url(#ring-fill)" />
      <g className="ring-tip"><circle cx="120" cy="16" r="5" /></g>
      {burst && <circle className="ring-wave" key={burst.id} cx="120" cy="120" r="104" />}
    </svg>
    <div className="ring-content">{children}</div>
    {burst && <span className="ring-burst" key={burst.id} aria-hidden="true">+{number.format(burst.reps)}</span>}
  </div>
}

const colors = ['#4358ff', '#8fa0ff', '#ff7a3d', '#ffc26b', '#2fbf71']
/** One confetti burst from the ring, or from mid-screen elsewhere. Draws nothing when reduced motion is on. */
export function Confetti({ big }: { big: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context || reducedMotion()) return
    const width = window.innerWidth, height = window.innerHeight, scale = Math.min(2, window.devicePixelRatio || 1)
    context.canvas.width = width * scale
    context.canvas.height = height * scale
    context.scale(scale, scale)
    const box = document.querySelector('.ring')?.getBoundingClientRect()
    const x = box ? box.left + box.width / 2 : width / 2
    const y = box ? Math.max(80, box.top + box.height / 2) : height / 2
    const pieces = Array.from({ length: big ? 170 : 90 }, (_, index) => {
      const angle = Math.random() * Math.PI * 2, speed = (big ? 420 : 320) * (.45 + Math.random())
      return { dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed - 260, spin: Math.random() * 14 - 7,
        size: 5 + Math.random() * 6, color: colors[index % colors.length], round: index % 4 === 0 }
    })
    const life = big ? 2.6 : 1.9
    let start: number | undefined, frame = 0
    const draw = (now: number) => {
      start ??= now
      const time = (now - start) / 1000
      context.clearRect(0, 0, width, height)
      if (time >= life) return
      context.globalAlpha = Math.min(1, (life - time) * 1.8)
      const drag = (1 - Math.exp(-1.6 * time)) / 1.6
      for (const piece of pieces) {
        context.save()
        context.translate(x + piece.dx * drag, y + piece.dy * drag + 300 * time * time)
        context.rotate(piece.spin * time)
        context.fillStyle = piece.color
        if (piece.round) { context.beginPath(); context.arc(0, 0, piece.size / 2, 0, 7); context.fill() }
        else { context.scale(1, Math.cos(time * 9 + piece.spin)); context.fillRect(-piece.size / 2, -piece.size / 3, piece.size, piece.size * .66) }
        context.restore()
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [big])
  return <canvas className="confetti" ref={canvas} aria-hidden="true" />
}
