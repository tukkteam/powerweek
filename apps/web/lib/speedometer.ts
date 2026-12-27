/** What rested this long before it let go is not throwing anything, in milliseconds. */
const RECENT = 90;

/**
 * How fast a finger or a mouse goes, in pixels per millisecond each way, from its last few
 * places. Two are enough, however far apart: a busy phone may tell of a whole flick in one move.
 */
export function speedometer() {
  let seen: { x: number; y: number; at: number }[] = [];
  return {
    add(x: number, y: number, at: number) {
      const recent = seen.filter((place) => at - place.at <= RECENT);
      seen = [...(recent.length > 0 ? recent : seen.slice(-1)), { x, y, at }];
    },
    /** The speed at this moment, or at the time of an event: none for one that stopped. */
    read(at = performance.now()): { x: number; y: number } {
      const [first, last] = [seen[0], seen.at(-1)];
      if (!first || !last || last.at <= first.at || at - last.at > RECENT) return { x: 0, y: 0 };
      const time = last.at - first.at;
      return { x: (last.x - first.x) / time, y: (last.y - first.y) / time };
    },
  };
}
