// Secret paths that a guarded agent may not name in a Bash command or write to.
// This is a check of the command text. It stops mistakes, not an attack.

/** `.env`, `.env.local`, `HEAD:.env`, `-f.env` … but not `.env.example` or `process.env`. Also secrets.json. */
export const SECRET_WORD = /(^|[/:=\-{}])\.env(\.(?!example$)[^/]*)?$|(^|[/:=\-{}])secrets\.json$/i;

/** Credential folders and files that tools keep in the home folder. */
export const HOME_SECRET_WORD =
  /(^|[/:=~\-{}])\.(ssh|aws|gnupg|kube|docker)(\/|$)|(^|[/:=~\-{}])\.config\/gh(\/|$)|(^|[/:=~\-{}])\.(npmrc|netrc|git-credentials)$/i;

/** Returns a reason if one word names a secret path, else null. */
export function secretWordReason(word) {
  if (SECRET_WORD.test(word)) return 'reading secrets (.env, secrets.json) is not allowed';
  if (HOME_SECRET_WORD.test(word)) return 'credential files (~/.ssh, ~/.aws, ~/.npmrc and similar) are off limits';
  return null;
}
