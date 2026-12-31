export interface Correction {
  offset: number;
  length: number;
  message: string;
  replacements: string[];
}
export async function checkGrammar(text: string, signal: AbortSignal) {
  if (!text.trim() || text.length > 50000) throw new Error('Check a draft of 1–50,000 characters.');
  const response = await fetch('http://127.0.0.1:8081/v2/check', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    body: new URLSearchParams({ text, language: 'auto' }),
    signal,
  });
  if (!response.ok) throw new Error('LanguageTool returned ' + response.status);
  const data = await response.json();
  if (!Array.isArray(data?.matches)) throw new Error('Unexpected LanguageTool response.');
  const result: Correction[] = [];
  for (const item of data.matches.slice(0, 100)) {
    const { offset, length, message, replacements } = item;
    if (
      !Number.isInteger(offset) ||
      !Number.isInteger(length) ||
      offset < 0 ||
      length < 0 ||
      offset + length > text.length ||
      typeof message !== 'string' ||
      !Array.isArray(replacements)
    )
      continue;
    result.push({
      offset,
      length,
      message,
      replacements: replacements
        .slice(0, 5)
        .map((x) => x?.value)
        .filter((x) => typeof x === 'string' && x.length < 1000),
    });
  }
  return result;
}
