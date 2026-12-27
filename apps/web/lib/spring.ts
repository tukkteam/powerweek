/**
 * The springs of the app in numbers: where something on its way home is at any moment, and how
 * fast it goes. CSS and the `motion` library play the same ones (`springs`, `physics` in
 * lib/motion.ts); this is for what has to be known on the way, so that it can be caught there, or
 * sent somewhere else, and go on at the speed it has.
 */
import { springs, type SpringName } from "@/lib/motion";

/** How far something is from home, in pixels, and how fast it moves, in pixels per second. */
export interface Swing {
  at: number;
  speed: number;
}

/** A spring let go of here, at this speed: where it is, and how fast it goes, seconds later. */
export function swing(name: SpringName, { at, speed }: Swing): (seconds: number) => Swing {
  const { response, damping } = springs[name];
  const omega = (2 * Math.PI) / response;
  const decay = damping * omega;
  const wave = omega * Math.sqrt(Math.max(0, 1 - damping * damping));
  return (seconds) => {
    const fade = Math.exp(-decay * seconds);
    const along = Math.cos(wave * seconds);
    // Without a bounce there is no wave, and this is what it comes down to.
    const across = wave > 0 ? Math.sin(wave * seconds) / wave : seconds;
    return {
      at: fade * (at * along + (speed + decay * at) * across),
      speed: fade * (speed * along - (decay * speed + omega * omega * at) * across),
    };
  };
}

/** Home, as far as anyone can see: within a fifth of a pixel, and as good as still. */
export const isHome = ({ at, speed }: Swing) => Math.abs(at) < 0.2 && Math.abs(speed) < 12;

/** Seconds between two frames of a journey: enough for a screen of 120 a second. */
const STEP = 1 / 120;
/** The longest journey, in frames: a guard, no spring of the app takes that long. */
const LONGEST = 360;

/**
 * Some numbers going home together, each on a spring of its own from where it is and at its own
 * speed: all of them at every frame until the last one is home, and how many seconds that takes.
 */
export function journey(name: SpringName, from: readonly Swing[]) {
  const swings = from.map((one) => swing(name, one));
  const frames = [from.map(({ at }) => at)];
  for (let now = [...from]; !now.every(isHome) && frames.length < LONGEST;) {
    now = swings.map((one) => one(frames.length * STEP));
    frames.push(now.map(({ at }) => at));
  }
  frames.push(from.map(() => 0));
  return { swings, frames, seconds: (frames.length - 1) * STEP };
}
