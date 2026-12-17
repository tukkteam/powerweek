"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useSize } from "@/components/app/use-size";
import { roomOf, type Room } from "@/lib/room";

/**
 * The room a card has, given to everything inside it: the card's box measured on screen and the
 * form it takes there (lib/room.ts). Every card on the panel is inside one; so is the whole
 * module, opened in a sheet, where nothing bounds the height. Outside any (a notice in a card's
 * place), a card of four columns by four rows on a phone.
 */
const RoomContext = createContext<Room>(roomOf(380, 388));

export function RoomProvider({ room, children }: { room: Room; children: ReactNode }) {
  return <RoomContext.Provider value={room}>{children}</RoomContext.Provider>;
}

/** The room of the card this is drawn in. */
export function useRoom(): Room {
  return useContext(RoomContext);
}

/**
 * The room left for one part of a card (its list, say), measured on screen: pass the first value
 * as the element's `ref`. Its height has no end when the card shows the whole module, so a plan
 * made from it shows everything. Zero until measured.
 */
export function useSpace<T extends HTMLElement>(): [
  (node: T | null) => void,
  { width: number; height: number },
] {
  const room = useRoom();
  const [measure, size] = useSize<T>();
  return [measure, room.bounded ? size : { width: size.width, height: Infinity }];
}
