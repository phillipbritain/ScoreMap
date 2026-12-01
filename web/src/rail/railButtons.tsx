import type { ReactNode } from 'react'
import {
  DisplaySettingsIcon,
  FeedbackIcon,
  GamesIcon,
  HomeIcon,
  InstallIcon,
  LeaguesIcon,
  MenuIcon,
  MoreIcon,
  OrbitIcon,
  PastEventsIcon,
  ScenarioIcon,
  WelcomeTourIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './railIcons'

/**
 * The rail's buttons, top to bottom: each one's name (its label and tooltip) and its icon. The rail
 * draws its buttons with these, and the welcome tour's Your controls lists them.
 */
export const railButtons = [
  { name: 'Zoom in', icon: <ZoomInIcon /> },
  { name: 'Zoom out', icon: <ZoomOutIcon /> },
  { name: 'Home', icon: <HomeIcon /> },
  { name: 'Leagues', icon: <LeaguesIcon /> },
  { name: 'Events', icon: <GamesIcon /> },
  { name: 'Past events', icon: <PastEventsIcon /> },
  { name: 'Display Settings', icon: <DisplaySettingsIcon /> },
  { name: 'More', icon: <MoreIcon /> },
] as const

/**
 * The rail's buttons a touchscreen shows (see touchPointer). Home is available everywhere, and a
 * touchscreen pinches to zoom. The welcome tour's Your controls lists the same buttons.
 */
export function shownRailButtons(touch: boolean): readonly (typeof railButtons)[number][] {
  return touch ? railButtons.filter(({ name }) => name !== 'Zoom in' && name !== 'Zoom out') : railButtons
}

/** The phone rail's single Menu button (not in railButtons, which lists the desktop/tablet column). */
const phoneButtons = [
  { name: 'Menu', icon: <MenuIcon /> },
] as const

/**
 * The local-run tools' buttons, on the top rail on local runs only: Scenario, opening the scenario
 * controls. Not in railButtons, so the welcome
 * tour, which shows the live site's rail, doesn't list them.
 */
export const localRunButtons = [
  { name: 'Scenario', icon: <ScenarioIcon /> },
] as const

/** The name of one of the live site's rail buttons. */
export type LiveRailButtonName = (typeof railButtons)[number]['name']

export type RailButtonName = LiveRailButtonName | (typeof phoneButtons)[number]['name'] | (typeof localRunButtons)[number]['name']

/** A rail button's icon, by its name. */
export function railIcon(name: RailButtonName): ReactNode {
  return [...railButtons, ...phoneButtons, ...localRunButtons].find((button) => button.name === name)!.icon
}

const phoneMenuItems = [
  { name: 'Home', icon: <HomeIcon /> },
  { name: 'Leagues', icon: <LeaguesIcon /> },
  { name: 'Events', icon: <GamesIcon /> },
  { name: 'Past events', icon: <PastEventsIcon /> },
  { name: 'Display Settings', icon: <DisplaySettingsIcon /> },
  { name: 'Orbit', icon: <OrbitIcon /> },
  { name: 'Send feedback', icon: <FeedbackIcon /> },
  { name: 'Install app', icon: <InstallIcon /> },
  { name: 'Welcome tour', icon: <WelcomeTourIcon /> },
] as const

export type PhoneMenuItemName = (typeof phoneMenuItems)[number]['name']

/** The entries in the phone Menu list that Your controls explains, in the same order as the list. */
export function phoneMenuTourItems(canInstall: boolean): readonly (typeof phoneMenuItems)[number][] {
  return canInstall ? phoneMenuItems : phoneMenuItems.filter(({ name }) => name !== 'Install app')
}
