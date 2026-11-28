// pnpm tsx src/features/venue/__tests__/generate-hall-seed.ts
import { writeFileSync } from 'node:fs';
import { HALL_SEED_MIGRATION, HALL_V2_MIGRATION, renderHallSeedSql, renderHallV2MigrationSql } from './hall-seed-sql';

writeFileSync(HALL_SEED_MIGRATION, renderHallSeedSql());
writeFileSync(HALL_V2_MIGRATION, renderHallV2MigrationSql());
console.log(`wrote ${HALL_SEED_MIGRATION} and ${HALL_V2_MIGRATION}`);
