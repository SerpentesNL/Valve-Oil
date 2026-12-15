let editing = false
let leave: ((proceed: () => void) => boolean) | null = null
let cancelNavigation: (() => void) | null = null

export const homeEditing = () => editing
export const homeLeave = (proceed: () => void) => leave?.(proceed) ?? (proceed(), true)
export const cancelHomeNavigation = () => { cancelNavigation?.(); cancelNavigation = null }
export const setHomeNavigationCancel = (cancel: (() => void) | null) => { cancelNavigation = cancel }
export function setHomeInteraction(blocked: boolean, requestLeave: ((proceed: () => void) => boolean) | null) {
  editing = blocked
  leave = requestLeave
}
