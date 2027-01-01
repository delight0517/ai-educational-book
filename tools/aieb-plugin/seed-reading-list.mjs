#!/usr/bin/env node
import {defaultExportDir} from './lib.mjs';
import {addCreatorReadingList, CREATOR_BOOKS} from './creator-reading-list.mjs';

if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({count:CREATOR_BOOKS.length,titles:CREATOR_BOOKS.map(b=>b.title)},null,2));
} else if (process.argv.includes('--save')) {
  console.log(JSON.stringify(addCreatorReadingList(defaultExportDir()),null,2));
} else {
  console.error('사용법: node seed-reading-list.mjs --dry-run 또는 --save');
  process.exitCode = 1;
}
