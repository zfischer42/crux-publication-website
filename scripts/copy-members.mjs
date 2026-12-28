// node scripts/copy-members.mjs
// Copies `authors` to `members`. The originals stay in place.
import { copyAuthorsToMembers } from '../src/lib/server/copy-members.ts';
import { db } from './admin.mjs';

const { copied, skipped } = await copyAuthorsToMembers(db);
console.log(`Copied ${copied.length} members. Skipped ${skipped.length} that already existed.`);
