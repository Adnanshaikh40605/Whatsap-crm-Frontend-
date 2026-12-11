export interface NumberCleanResult {
  valid: string[]
  display: string[]
  validCount: number
  duplicateRemoved: number
  invalidRemoved: number
  totalInput: number
  cleanedText: string
}

export function normalizeIndianMobile(raw: string): string | null {
  let digits = (raw || '').replace(/\D/g, '')
  if (digits.startsWith('91') && digits.length >= 12) digits = digits.slice(-10)
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1)
  if (digits.length === 10 && '6789'.includes(digits[0])) return digits
  return null
}

function splitNumberTokens(text: string): string[] {
  const tokens: string[] = []
  for (const raw of (text || '').split(/[\n\r,;|\t]+/)) {
    const chunk = raw.trim()
    if (!chunk) continue
    if (normalizeIndianMobile(chunk)) {
      tokens.push(chunk)
      continue
    }
    const parts = chunk.split(/\s+/).filter(Boolean)
    let index = 0
    while (index < parts.length) {
      if (normalizeIndianMobile(parts[index])) {
        tokens.push(parts[index])
        index += 1
        continue
      }
      let combined = parts[index]
      let cursor = index + 1
      let matched = false
      while (cursor < parts.length && combined.replace(/\D/g, '').length < 13) {
        combined = `${combined} ${parts[cursor]}`
        if (normalizeIndianMobile(combined)) {
          tokens.push(combined)
          matched = true
          index = cursor + 1
          break
        }
        cursor += 1
      }
      if (!matched) {
        tokens.push(parts[index])
        index += 1
      }
    }
  }
  return tokens
}

export function cleanIndianNumbers(text: string): NumberCleanResult {
  const tokens = splitNumberTokens(text)
  const valid: string[] = []
  const seen = new Set<string>()
  let duplicateRemoved = 0
  let invalidRemoved = 0
  for (const token of tokens) {
    const normalized = normalizeIndianMobile(token)
    if (!normalized) {
      if (token.replace(/\D/g, '')) invalidRemoved += 1
      continue
    }
    if (seen.has(normalized)) {
      duplicateRemoved += 1
      continue
    }
    seen.add(normalized)
    valid.push(normalized)
  }
  const display = valid.map((n) => `+91${n}`)
  return {
    valid,
    display,
    validCount: valid.length,
    duplicateRemoved,
    invalidRemoved,
    totalInput: tokens.length,
    cleanedText: display.join('\n'),
  }
}

export function bodyPlaceholders(body: string): number[] {
  const found = new Set<number>()
  for (const match of body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) found.add(Number(match[1]))
  return [...found].sort((a, b) => a - b)
}
