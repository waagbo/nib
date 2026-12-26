import { freshDatabase } from '../database.ts';

await freshDatabase(process.env.DATABASE_URL!);
