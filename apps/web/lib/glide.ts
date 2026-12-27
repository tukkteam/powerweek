/**
 * Things on their way home. Whatever is let go of, or has to make room, is drawn away from its
 * place in the page and comes back to it on a spring. The browser plays it (Web Animations), so it
 * stays smooth while the page is busy with something else; and since the spring is known in
 * numbers too (lib/spring.ts), it can be asked where it is, be caught there, or be sent somewhere
 * else without stopping first (docs/motion.md, principle 2).
 */
import { reducedMotion, type SpringName } from "@/lib/motion";
import { isHome, journey, type Swing } from "@/lib/spring";

interface Glide {
  animation: Animation;
  swings: ((seconds: number) => Swing)[];
  after?: () => void;
}
const going = new WeakMap<Element, Glide>();

/** How far from its place each of a thing's numbers is, and how fast it goes; null at home. */
export function whereabouts(node: Element): Swing[] | null {
  const glide = going.get(node);
  if (!glide) return null;
  const seconds = Number(glide.animation.currentTime ?? 0) / 1000;
  return glide.swings.map((swing) => swing(seconds));
}

/** Stops it where it is, and says where that was. From then on it is drawn at its place. */
export function halt(node: Element): Swing[] | null {
  const glide = going.get(node);
  if (!glide) return null;
  const at = whereabouts(node);
  going.delete(node);
  glide.animation.cancel();
  glide.after?.();
  return at;
}

/**
 * For a thing whose element the screen may have moved in the page: Safari then stops drawing what
 * is under way in it, though it goes on. Told what time it is, it draws it again.
 */
export function wake(node: Element) {
  for (const animation of node.getAnimations({ subtree: true })) {
    if (animation instanceof CSSAnimation || animation instanceof CSSTransition) continue;
    const { currentTime } = animation;
    animation.currentTime = currentTime;
  }
}

/**
 * Sends a thing home from where these numbers say, at the speed they have. `draw` turns the
 * numbers of a frame into its styles: all zeros is its place. `after` runs once it is home, or
 * when it is stopped or sent elsewhere on the way. For someone who asks for less motion it is
 * simply there.
 */
export function glide(
  node: Element,
  spring: SpringName,
  from: readonly Swing[],
  draw: (numbers: number[]) => Keyframe,
  after?: () => void,
) {
  halt(node);
  if (reducedMotion() || from.every(isHome)) return after?.();
  // The frames are the curve: between one and the next the browser goes in a straight line.
  const { swings, frames, seconds } = journey(spring, from);
  const animation = node.animate(frames.map(draw), { duration: seconds * 1000 });
  going.set(node, { animation, swings, after });
  animation.onfinish = () => {
    if (going.get(node)?.animation !== animation) return;
    going.delete(node);
    after?.();
  };
}
