/**
 * Pulling something away with a finger, apart from the screen: whether what it lets go of leaves or
 * comes back, and how something that will not leave resists. The numbers are the `pull` motion
 * token; `components/app/dialog-pull.ts` is what uses them.
 */
import { pull } from "@/lib/motion";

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
