import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hallTemplateDraftSchema } from '../domain/schemas';
import { DEFAULT_HALL_TEMPLATES } from '../domain/default-halls';
import { HALL_SEED_MIGRATION, HALL_V2_MIGRATION, renderHallSeedSql, renderHallV2MigrationSql } from './hall-seed-sql';

describe('hall catalog seed', () => {
  it('the migrations are the rendering of DEFAULT_HALL_TEMPLATES (run generate-hall-seed.ts after editing it)', () => {
    expect(readFileSync(HALL_SEED_MIGRATION, 'utf8')).toBe(renderHallSeedSql());
    expect(readFileSync(HALL_V2_MIGRATION, 'utf8')).toBe(renderHallV2MigrationSql());
  });

  it('contains only NCC and UBND Tang 3, each un-partitioned for delegate groups and valid by schema', () => {
    expect(DEFAULT_HALL_TEMPLATES.map((t) => t.legacyId)).toEqual(['hall_ncc', 'hall_ubnd_tang3']);
    for (const t of DEFAULT_HALL_TEMPLATES) {
      expect(hallTemplateDraftSchema.parse(t)).toMatchObject({ name: t.name, zones: t.zones });
      for (const z of t.zones) {
        expect(z.assignedGroup).toBe('all');
        expect(z.vipZone).toBe(false);
        expect(z.color).toBe('slate');
      }
    }
    const ubnd = DEFAULT_HALL_TEMPLATES.find((t) => t.legacyId === 'hall_ubnd_tang3')!;
    expect(ubnd.layoutConfig.floors).toHaveLength(2);
    expect(ubnd.layoutConfig.fixtures.length).toBeGreaterThan(0);
  });
});
