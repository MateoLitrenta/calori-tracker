// Language cues only. Dates, permissions, validated proposals and storage are handled by their existing contracts.
export function englishRecordRequest(text: string) {
  if (/\b(?:add|save|track|record|log)\s+(?:(?:a|an|the|my|new|running|gym|step|workout)\s+)*(?:goal|target)s?\b/i.test(text)) return false;
  return /^(?:(?:please|can you|could you|help me|i (?:want|need) to)\s+)*(?:log|record|add|save|track)\b/i.test(text.trim())
    || /^(?:and\s+)?(?:i(?:'ve| have)?\s+)(?:just\s+)?(?:ate|had|drank|played|ran|swam|walked|worked out|trained|finished|weighed myself|did)\b/i.test(text.trim());
}

export function englishImmediate(text: string) {
  return /\b(?:right now|just now|i(?:'ve| have)? just (?:ate|had|drank|played|ran|swam|walked|worked out|trained|finished|did))\b/.test(text)
    || /^now[.!?\s]*$/.test(text);
}

export function englishOtherDate(text: string) {
  return /\b(?:yesterday|tomorrow|last night|ago|(?:last|next|this) (?:week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may \d|june|july|august|september|october|november|december)\b/.test(text);
}

export function englishConversationOnly(text: string) {
  return /\b(?:recommend|recipe|workout plan|what if|should i|could i|if i|i might|i(?:'m| am) going to|i want to (?:eat|drink|play|train))\b/.test(text);
}

export function englishHabitQuery(text: string) {
  return /\b(?:habits?|consistency|regularity|improv\w*|progress|last week)\b/.test(text)
    || /\b(?:how|what|compare|analy[sz]e|summari[sz]e|break down|show)\b.*\b(?:week|month|days|eating|training|weight|water|nutrition|activity|intake|calorie balance)\b/.test(text);
}

export function englishGoalProgress(text: string): 'workout_sessions' | 'step_days' | 'all' | undefined {
  if (englishRecordRequest(text) || /\b(?:cancel|change|update|create|set|new|hypothetical)\b/.test(text)) return;
  if (/^(?:(?:what|which|how|show|list|view|check|can you show|can i see)\b.*\bgoals?\b|my goals?\b)/.test(text)
    || /\bhow many (?:sessions|workouts|days)\b.*\b(?:left|remain|to go)/.test(text)) {
    return /\bsteps?\b/.test(text) ? 'step_days' : /\b(?:workouts?|sessions?|gym|running|swimming|soccer|walking)\b/.test(text) ? 'workout_sessions' : 'all';
  }
}

export function englishProposalRecall(text: string): 'explicit' | 'referential' | undefined {
  const match = /^(?:please )?(?:(?:can|could) you )?(?:show|send|list)(?: me)? (?:my |the )?(?:(pending|goal|pending goal) )?(proposals|them)(?: again)?(?: please)?$/.exec(text);
  if (match) return match[1]?.includes('goal') ? 'explicit' : 'referential';
}
