/** Results of the ready-made shapes, computed in advance (see scripts/known.ts). */
import type { Outcome } from '../messages.ts';
import data from './known.json' with { type: 'json' };

export const known = data as unknown as Readonly<Record<string, Outcome>>;
