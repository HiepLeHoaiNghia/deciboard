/**
 * Detects canonical brand technology marks based on node label or type tag
 * and returns inline SVG path/shape using current CSS variables.
 */
export function detectBrandGlyph(label: string, tag?: string): string {
  const norm = `${label} ${tag || ''}`.toLowerCase();
  
  if (norm.includes('postgres') || norm.includes('psql')) {
    // Postgres DB emblem
    return '<path d="M-5 -4 C-5 -7 5 -7 5 -4 C5 -1 -5 -1 -5 -4 Z M-5 -1 C-5 2 5 2 5 -1 M-5 2 C-5 5 5 5 5 2" fill="none" stroke="currentColor" stroke-width="1.2"/>';
  }
  if (norm.includes('redis') || norm.includes('cache')) {
    // Redis stack/in-memory layer
    return '<path d="M-6 -2 L0 -5 L6 -2 L0 1 Z M-6 1 L0 4 L6 1 M-6 4 L0 7 L6 4" fill="none" stroke="currentColor" stroke-width="1.2"/>';
  }
  if (norm.includes('docker') || norm.includes('container')) {
    // Container block
    return '<rect x="-5" y="-5" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M-2 -5 L-2 5 M-5 -1 L5 -1" stroke="currentColor" stroke-width="0.8"/>';
  }
  if (norm.includes('k8s') || norm.includes('kubernetes')) {
    // Kubernetes helm
    return '<circle cx="0" cy="0" r="5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="0" cy="0" r="1.5" fill="currentColor"/>';
  }
  if (norm.includes('kafka') || norm.includes('queue')) {
    // Stream/Queue nodes
    return '<circle cx="-4" cy="0" r="2" fill="currentColor"/><circle cx="0" cy="0" r="2" fill="currentColor"/><circle cx="4" cy="0" r="2" fill="currentColor"/>';
  }
  if (norm.includes('aws') || norm.includes('cloud')) {
    // Cloud outline
    return '<path d="M-5 2 C-7 2 -7 -1 -5 -1 C-5 -3 -1 -4 1 -3 C3 -4 6 -2 5 1 C6 2 5 3 4 3 L-4 3 Z" fill="none" stroke="currentColor" stroke-width="1.2"/>';
  }
  return '';
}
