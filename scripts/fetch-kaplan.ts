/** Downloads the text files used in the comparison from Kaplan's Heesch data set. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const BASE = 'https://cs.uwaterloo.ca/~csk/heesch/';
const FULL = ['omino/07omino_0up', 'omino/08omino_0up', 'omino/09omino_0up', 'omino/10omino_0up',
  'hex/06hex_0up', 'hex/07hex_0up', 'hex/08hex_0up',
  'iamond/07iamond_0up', 'iamond/09iamond_0up', 'iamond/10iamond_0up', 'iamond/11iamond_0up', 'iamond/12iamond_0up'];
const HARD = ['omino/11omino_2up', 'omino/17omino_2up', 'hex/09hex_2up', 'hex/11hex_3up', 'iamond/13iamond_2up', 'iamond/20iamond_2up'];

for (const [dir, list] of [['data/kaplan', FULL], ['data/kaplan-hard', HARD]] as const) {
  mkdirSync(dir, { recursive: true });
  for (const f of list) {
    const target = `${dir}/${f.split('/')[1]}.txt`;
    if (existsSync(target)) continue;
    const res = await fetch(`${BASE}${f}.txt`);
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    writeFileSync(target, await res.text());
    console.log('downloaded', target);
  }
}
