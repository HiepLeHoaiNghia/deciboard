// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { detectBrandGlyph } from './brand-icons';

describe('Archify brand icons detection', () => {
  it('detects Postgres mark from label or tag', () => {
    expect(detectBrandGlyph('PostgresDB')).toContain('path');
    expect(detectBrandGlyph('UserStore', 'psql')).toContain('path');
  });

  it('detects Redis, Docker, K8s, Kafka, AWS marks', () => {
    expect(detectBrandGlyph('SessionCache')).toContain('path');
    expect(detectBrandGlyph('WorkerNode', 'docker')).toContain('rect');
    expect(detectBrandGlyph('Cluster', 'k8s')).toContain('circle');
    expect(detectBrandGlyph('EventBus', 'kafka')).toContain('circle');
    expect(detectBrandGlyph('S3Bucket', 'aws')).toContain('path');
  });

  it('returns empty string for generic nodes', () => {
    expect(detectBrandGlyph('MyService')).toBe('');
  });
});
