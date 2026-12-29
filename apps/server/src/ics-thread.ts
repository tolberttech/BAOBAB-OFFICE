import { parentPort, workerData } from 'node:worker_threads';
import { readIcs } from '@baobab/calendar/ics';
const { text, zone } = workerData as { text: string; zone: string };
let read = null; try { read = readIcs(text, zone); } catch { /* not a calendar */ }
parentPort!.postMessage(read);
