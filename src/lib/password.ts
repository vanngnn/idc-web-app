/** At least 8 characters, containing letters and numbers. */
export function validPassword(pw: string) {
  return pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
}
