/**
 * Single-key answers for yes/no prompts.
 * A prompt ending in "(y/n): " takes one keypress, no Enter. A prompt that needs the whole word
 * ("(yes/no): ", used when a host key has changed) never does.
 */
export const isSingleKeyPrompt = (prompt: string) => /\(y\/n\)[:?]?\s*$/i.test(prompt)

/** 'yes' or 'no' for a y or n keypress at a single-key prompt, otherwise undefined (the key is ignored). */
export function singleKeyAnswer(key: string): 'yes' | 'no' | undefined {
  if (key === 'y' || key === 'Y') return 'yes'
  if (key === 'n' || key === 'N') return 'no'
  return undefined
}

/** A yes/no answer typed at a prompt: y or yes, any case. Anything else, including a bare Enter, is no. */
export const isYes = (answer: string) => /^(y|yes)$/i.test(answer.trim())

/** The changed-host-key warning is stricter: only the whole word "yes" accepts. */
export const isFullYes = (answer: string) => /^yes$/i.test(answer.trim())
