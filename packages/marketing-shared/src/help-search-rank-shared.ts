/**
 * Help search rank. Title, topic, and keyword stems beat a body hit.
 * A suffix inside another word (sparen inside bausparen) does not count.
 */

function helpSearchWords(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function helpSharedPrefix(left: string, right: string): number {
  const limit = Math.min(left.length, right.length);
  let index = 0;
  while (index < limit && left[index] === right[index]) index += 1;
  return index;
}

/**
 * 3 = whole word or a real prefix (sparziel → sparziele).
 * 2 = shared stem at the start (sparen → sparziel).
 * 0 = no match.
 */
function helpTokenRank(word: string, token: string): number {
  if (word === token) return 3;
  if (token.length >= 4 && word.startsWith(token)) return 3;
  if (
    word.length >= 4 &&
    token.startsWith(word) &&
    token.length - word.length <= 3
  ) {
    return 3;
  }
  const prefix = helpSharedPrefix(word, token);
  if (prefix >= 4 && token.length >= 5 && word.length >= 5) return 2;
  if (prefix >= 3 && token.length >= 6 && word.length >= 6) return 2;
  return 0;
}

function helpFieldRank(field: string, token: string): number {
  let best = 0;
  for (const word of helpSearchWords(field)) {
    if (token.length < 3) {
      if (word === token) best = 3;
      continue;
    }
    best = Math.max(best, helpTokenRank(word, token));
  }
  return best;
}

function helpQueryTokens(query: string): string[] {
  return query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function matchesHelpFaq(
  id: string,
  question: string,
  answer: string,
  keywords: string | undefined,
  query: string,
): boolean {
  if (!query) return true;
  const tokens = helpQueryTokens(query);
  if (tokens.length === 0) return true;
  const fields = [id, question, answer, keywords ?? ""];
  return tokens.every((token) =>
    fields.some((field) => helpFieldRank(field, token) > 0),
  );
}

/** Higher score = better hit. Pass topic text in `keywords` (appended). */
export function scoreHelpFaqMatch(
  id: string,
  question: string,
  answer: string,
  keywords: string | undefined,
  query: string,
): number {
  const raw = query.trim().toLowerCase();
  const tokens = helpQueryTokens(raw);
  if (tokens.length === 0) return 0;
  const questionL = question.toLowerCase();
  let score = 0;
  if (questionL.includes(raw)) score += 80;
  let titleStrong = true;
  let keywordStrong = true;
  let idStrong = true;
  for (const token of tokens) {
    const title = helpFieldRank(question, token);
    const topic = helpFieldRank(keywords ?? "", token);
    const slug = helpFieldRank(id, token);
    const body = helpFieldRank(answer, token);
    if (title === 3) score += 40;
    else if (title === 2) score += 36;
    else titleStrong = false;
    if (topic === 3) score += 28;
    else if (topic === 2) score += 22;
    else keywordStrong = false;
    if (slug >= 2) score += 16;
    else idStrong = false;
    if (body === 3) score += 8;
    else if (body === 2) score += 4;
  }
  if (titleStrong) score += 24;
  if (keywordStrong) score += 12;
  if (idStrong) score += 20;
  return score;
}
