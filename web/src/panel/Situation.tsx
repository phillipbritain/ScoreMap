// Baseball's bases as a diamond and its outs as dots, for the event panel's top (see MatchupTop).
import './situation.css'

function basesText(bases: [boolean, boolean, boolean]) {
  const on = ['1st', '2nd', '3rd'].filter((_, i) => bases[i])
  return on.length ? on.join(', ') : 'Empty'
}

export function Dots({ label, count, of }: { label: string; count: number; of: number }) {
  return (
    <span className="sit-dots" role="img" aria-label={`${label} ${count}`}>
      <span className="sit-dots-label" aria-hidden="true">{label[0]}</span>
      {Array.from({ length: of }, (_, i) => <span key={i} className="sit-dot" data-on={i < count || undefined} />)}
    </span>
  )
}

export function Diamond({ bases }: { bases: [boolean, boolean, boolean] }) {
  // Second at the top, first at the right, third at the left.
  return (
    <span className="sit-diamond" role="img" aria-label={`On base: ${basesText(bases)}`}>
      <span className="sit-base sit-base--2" data-on={bases[1] || undefined} />
      <span className="sit-base sit-base--3" data-on={bases[2] || undefined} />
      <span className="sit-base sit-base--1" data-on={bases[0] || undefined} />
    </span>
  )
}
