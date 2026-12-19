import type { Frame } from './actions';
import type { BoardController } from './controller';

/** Live controllers by board id, so toolbars and other modules can reach a mounted canvas. */
const controllers = new Map<string, BoardController>();

const waiting = new Map<string, (() => void)[]>();

export function registerController(id: string, controller: BoardController): () => void {
  controllers.set(id, controller);
  waiting.get(id)?.forEach((resolve) => resolve());
  waiting.delete(id);
  return () => {
    if (controllers.get(id) === controller) controllers.delete(id);
  };
}

export const controllerFor = (id: string): BoardController | undefined => controllers.get(id);

/**
 * Resolves once a board's canvas is on screen and can be measured (straight
 * away if it already is). Gives up quietly after a second.
 */
export function whenMounted(id: string): Promise<void> {
  if (controllers.has(id)) return Promise.resolve();
  return new Promise((resolve) => {
    const list = waiting.get(id) ?? [];
    list.push(resolve);
    waiting.set(id, list);
    setTimeout(resolve, 1000);
  });
}

/** Size of a board's visible area, with a sensible fallback while it is not mounted. */
export function viewportOf(id: string): Frame {
  const size = controllers.get(id)?.viewportSize();
  return size && size.w > 0 ? size : { w: 1100, h: 700 };
}
