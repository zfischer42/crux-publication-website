// node scripts/firestore-backup.mjs backup
// node scripts/firestore-backup.mjs restore backups/<file>.json [--live]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dumpFirestore, restoreFirestore } from '../src/lib/server/backup.ts';
import { db, isLocal } from './admin.mjs';

const [command, file] = process.argv.slice(2);

function printCounts(dump) {
	const counts = {};
	for (const path of Object.keys(dump)) {
		const collection = path.split('/').slice(0, -1).join('/');
		counts[collection] = (counts[collection] ?? 0) + 1;
	}
	console.table(counts);
}

if (command === 'backup') {
	const dump = await dumpFirestore(db);
	const path = `backups/${new Date().toISOString().replaceAll(':', '-')}.json`;
	mkdirSync('backups', { recursive: true });
	writeFileSync(path, JSON.stringify(dump, null, '\t'), { mode: 0o600 });
	printCounts(dump);
	console.log(`Saved ${path}. It holds private data, so keep it off GitHub.`);
} else if (command === 'restore' && file) {
	if (!isLocal && !process.argv.includes('--live')) {
		console.error('This would overwrite the live database. Add --live if you mean to.');
		process.exit(1);
	}
	const dump = JSON.parse(readFileSync(file, 'utf8'));
	await restoreFirestore(db, dump);
	printCounts(dump);
	console.log('Restored. Documents added since the backup were left alone.');
} else {
	console.error('Use: backup, or restore <file> [--live]');
	process.exit(1);
}
