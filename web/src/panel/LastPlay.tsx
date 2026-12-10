import './lastPlay.css'

/**
 * The last play, as football's Current Drive and baseball's Gamecast show it: a box with its label, when it
 * came (where there's a when), and the play as the feed describes it.
 */
export function LastPlay({ text, when, className }: { text: string; when?: string | null; className?: string }) {
  return (
    <div className={['last-play', className].filter(Boolean).join(' ')}>
      <div className="last-play-head">
        <span className="last-play-label">Last play</span>
        {when && <span className="last-play-when">{when}</span>}
      </div>
      <p className="last-play-text">{text}</p>
    </div>
  )
}
