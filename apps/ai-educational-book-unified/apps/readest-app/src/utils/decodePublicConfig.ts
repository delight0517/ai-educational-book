export function decodePublicConfig(value?: string): string {
  if (!value) return '';
  try {
    return atob(value);
  } catch {
    return '';
  }
}
