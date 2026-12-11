// The order of the signal chain. The pedal keeps DRV, AMP, IR and EQ next to each other in that order, and the
// Clone side of the AMP is not a place in the chain: it is always the last entry (protocol/constants.js,
// isValidChain). So the chain is six blocks that can change places: NR, FX1, the amp block, FX2, DLY, RVB.
import { CLONE_MODULE, isValidChain } from './protocol/index.js';

/** DRV, AMP, IR, EQ: they move together. */
export const AMP_BLOCK = [2, 3, 4, 5];

/** The chain as blocks, in signal order; null when the order is not one the editor may write. */
export function chainBlocks(order: readonly number[]): number[][] | null {
  if (!isValidChain(order)) return null;
  const blocks: number[][] = [];
  for (const m of order) {
    if (m === CLONE_MODULE) continue;
    if (AMP_BLOCK.includes(m)) {
      if (m === AMP_BLOCK[0]) blocks.push([...AMP_BLOCK]);
    } else {
      blocks.push([m]);
    }
  }
  return blocks;
}

/** Whether `module` (or the amp block it belongs to) can move one place towards the input (-1) or the output (1). */
export function canMove(order: readonly number[], module: number, direction: -1 | 1): boolean {
  return moveModule(order, module, direction) !== null;
}

/**
 * The chain order with `module` moved one place; the amp block moves as a whole. Null when it is at the end, or
 * when the order is not one the editor may write.
 */
export function moveModule(order: readonly number[], module: number, direction: -1 | 1): number[] | null {
  const blocks = chainBlocks(order);
  if (!blocks) return null;
  const at = blocks.findIndex((b) => b.includes(module));
  const to = at + direction;
  if (at < 0 || to < 0 || to >= blocks.length) return null;
  [blocks[at], blocks[to]] = [blocks[to], blocks[at]];
  const next = [...blocks.flat(), CLONE_MODULE];
  return isValidChain(next) ? next : null;
}
