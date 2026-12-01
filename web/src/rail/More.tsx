import { FeedbackIcon, InstallIcon, OrbitIcon, RailIcon, WelcomeTourIcon } from './railIcons'

/**
 * The rail's More popover: what's rarely needed, kept out of view until asked for, each with an icon.
 * Install app, only where the browser has offered to install ScoreMap (see offersInstall), closes it and opens the
 * browser's own install dialog;
 * Orbit starts or stops the camera's pan. Send feedback opens the Feedback panel in its place;
 * Welcome tour closes it and starts the tour afresh.
 */
export function More({
  orbit,
  onInstall,
  onFeedback,
  onTourAgain,
}: {
  orbit?: { active: boolean; toggle: (fromKeyboard: boolean) => void }
  onInstall?: () => void
  onFeedback: () => void
  onTourAgain: () => void
}) {
  return (
    <ul className="more">
      {orbit && (
        <li>
          <button type="button" className="more__item" onClick={(event) => orbit.toggle(event.detail === 0)}>
            <RailIcon className="more__icon"><OrbitIcon /></RailIcon>
            {orbit.active ? 'End Orbit mode' : 'Start Orbit mode'}
          </button>
        </li>
      )}
      {onInstall && (
        <li>
          <button type="button" className="more__item" onClick={onInstall}>
            <RailIcon className="more__icon"><InstallIcon /></RailIcon>
            Install app
          </button>
        </li>
      )}
      <li>
        <button type="button" className="more__item" onClick={onTourAgain}>
          <RailIcon className="more__icon"><WelcomeTourIcon /></RailIcon>
          Welcome tour
        </button>
      </li>
      <li>
        <button type="button" className="more__item" aria-haspopup="dialog" onClick={onFeedback}>
          <RailIcon className="more__icon"><FeedbackIcon /></RailIcon>
          Send feedback
        </button>
      </li>
    </ul>
  )
}
