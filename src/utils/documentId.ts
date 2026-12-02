const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function generateDocumentId(): string {
  let suffix = "";
  while (suffix.length < 20) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      // 252 is divisible by 36, so each character has equal probability.
      if (byte < 252) suffix += ALPHABET[byte % ALPHABET.length];
      if (suffix.length === 20) break;
    }
  }

  return `SPUP_Clearance_${new Date().getFullYear()}_${suffix}`;
}

export function validateDocumentId(id: string): boolean {
  return /^SPUP_Clearance_\d{4}_(?:[A-Z0-9]{6}|[A-Z0-9]{20})$/.test(id);
}
