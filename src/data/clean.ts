/** What private.clean_name of the database makes of a name: a group whose answer was lost is found again by it. supabase/tests/rest.test.ts holds the two together. */
export function cleanName(given: string): string {
  const unseen = /\u{ad}|\u{34f}|\u{61c}|\u{115f}|\u{1160}|\u{17b4}|\u{17b5}|[\u{180b}-\u{180f}]|[\u{200b}\u{200e}\u{200f}\u{202a}-\u{202e}\u{2060}-\u{206f}\u{3164}\u{feff}\u{ffa0}\u{fff0}-\u{fffb}\u{1bca0}-\u{1bca3}]|[\u{1d173}-\u{1d17a}]/gu
  const name = given.replace(unseen, '').replace(/[\s\p{Cc}]+/gu, ' ').trim()
  return /^(?:\s|\u{200c}|\u{200d}|\u{2800}|[\u{fe00}-\u{fe0f}]|[\u{e0000}-\u{e0fff}])*$/u.test(name) ? '' : name
}
