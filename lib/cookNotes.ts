// Match the existing description limit while keeping these out of flat recipe content.
export const MAX_COOK_NOTES_LENGTH = 4_000
export const FORBIDDEN_COOK_NOTES_CONTROLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/

export function isValidCookNotes(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_COOK_NOTES_LENGTH &&
    !FORBIDDEN_COOK_NOTES_CONTROLS.test(value)
}
