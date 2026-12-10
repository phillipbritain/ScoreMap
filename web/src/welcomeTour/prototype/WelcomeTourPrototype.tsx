import { useCallback, useState } from 'react'
import { TourProtoSwitcher } from './TourProtoSwitcher'
import type { TourProtoVariant, TourVariantProps } from './tourPrototype'
import { VariantACoachDock } from './VariantACoachDock'
import { VariantBSandboxChecklist } from './VariantBSandboxChecklist'
import { VariantCFeatureDeck } from './VariantCFeatureDeck'
import { VariantDDirectorCut } from './VariantDDirectorCut'

interface WelcomeTourPrototypeProps extends Omit<TourVariantProps, 'onStateLabel'> {
  variant: TourProtoVariant
  onSelectVariant: (variant: TourProtoVariant) => void
  onExit: () => void
}

/**
 * Hosts the active welcome-tour prototype variant alongside the floating switcher bar.
 * Each variant switch resets the view back to Globe view, closes any open tour event panel,
 * and returns the camera to the tour overview so every variant starts cleanly.
 */
export function WelcomeTourPrototype({
  variant,
  onSelectVariant,
  onExit,
  ...variantProps
}: WelcomeTourPrototypeProps) {
  const [resetCount, setResetCount] = useState(0)
  const [stateLabel, setStateLabel] = useState('')

  const resetStage = useCallback(() => {
    variantProps.onCloseGame()
    variantProps.onChangeView('globe')
    variantProps.onSpotlightRail(false)
    variantProps.onUnlockGlobe(false)
    variantProps.onFlyTo(variantProps.defaultCamera)
  }, [variantProps])

  const handleSelectVariant = useCallback(
    (next: TourProtoVariant) => {
      resetStage()
      onSelectVariant(next)
      setResetCount((n) => n + 1)
    },
    [resetStage, onSelectVariant],
  )

  const handleReset = useCallback(() => {
    resetStage()
    setResetCount((n) => n + 1)
  }, [resetStage])

  const sharedProps: TourVariantProps = {
    ...variantProps,
    onStateLabel: setStateLabel,
  }

  const key = `${variant}-${resetCount}`

  return (
    <>
      {variant === 'A' && <VariantACoachDock key={key} {...sharedProps} />}
      {variant === 'B' && <VariantBSandboxChecklist key={key} {...sharedProps} />}
      {variant === 'C' && <VariantCFeatureDeck key={key} {...sharedProps} />}
      {variant === 'D' && <VariantDDirectorCut key={key} {...sharedProps} />}

      <TourProtoSwitcher
        variant={variant}
        stateLabel={stateLabel}
        onSelect={handleSelectVariant}
        onReset={handleReset}
        onExit={onExit}
      />
    </>
  )
}
