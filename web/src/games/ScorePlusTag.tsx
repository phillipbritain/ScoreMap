import { useState } from 'react'
import { spotlightElapsed, type Scorer } from './scorers'
import './scorePlusTag.css'

/**
 * A score's +N for a moment, beside the score in the event panel and on a list card: a pill in the on
 * gradient (see scorePlusTag.css), started as far into its spotlight as the score already is, so a panel
 * opened or a list card drawn partway through carries on. Key it by the scorer's time, so each score
 * starts its own. Nothing once the spotlight is over.
 */
export function ScorePlusTag({ scorer }: { scorer: Scorer }) {
  const [elapsed] = useState(() => spotlightElapsed(scorer, performance.now()))
  if (elapsed === null) return null
  return (
    <span className="score-plus-tag" aria-hidden="true" style={{ animationDelay: `${-elapsed}ms` }}>
      +{scorer.points}
    </span>
  )
}
