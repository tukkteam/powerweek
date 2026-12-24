/**
 * Pulling something away with a finger, apart from the screen: how fast the finger goes, whether
 * what it lets go of leaves or comes back, and how something that will not leave resists. The
 * numbers are the `pull` motion token; `components/app/dialog-pull.ts` is what uses them.
 */
import { pull } from "@/lib/motion";

/** A finger that rested this long before it let go is not throwing anything, in milliseconds. */
const RECENT = 90;

/**
 * The finger's speed down the screen, in pixels per millisecond, from its last few places. Two
 * are enough, however far apart: a busy phone may tell of a whole flick in one move.
 */
export function speedometer() {
  let seen: { y: number; at: number }[] = [];
  return {
    add(y: number, at: number) {
      const recent = seen.filter((place) => at - place.at <= RECENT);
      seen = [...(recent.length > 0 ? recent : seen.slice(-1)), { y, at }];
    },
    /** The speed at this moment: 0 for a finger that stopped. */
    read(at: number): number {
      const [first, last] = [seen[0], seen.at(-1)];
      if (!first || !last || last.at <= first.at || at - last.at > RECENT) return 0;
      return (last.y - first.y) / (last.at - first.at);
    },
  };
}

/**
 * Whether something `height` pixels tall, pulled down this far and let go of at this speed,
 * leaves. It goes by where it is heading, so a flick is enough, and one back up brings it home.
 */
export function leaves(distance: number, speed: number, height: number): boolean {
  return distance > 0 && distance + speed * pull.glide > Math.min(pull.most, height * pull.leave);
}

/** How far something that will not leave follows a pull: less and less, as rubber does. */
export function resist(distance: number): number {
  const stretched = 1 - 1 / ((Math.abs(distance) * pull.give) / pull.stretch + 1);
  return Math.sign(distance) * stretched * pull.stretch;
}

/** The way back: how far a pull has gone when what resists it has followed this far. */
export function strain(followed: number): number {
  const far = Math.min(Math.abs(followed), pull.stretch - 1);
  return (Math.sign(followed) * far * pull.stretch) / (pull.give * (pull.stretch - far));
}
