"use client";

import type { CSSProperties } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import { Figure } from "@/modules/train/figure/figure";

const moves = [
  ["cycling", "Ciclismo", "Cycling"],
  ["assault-bike", "Bicicleta de aire", "Air bike"],
  ["elliptical", "Elíptica", "Elliptical"],
] as const;

export default function CyclingPage() {
  const { lang } = useLocale();
  return (
    <main
      className="mx-auto flex min-h-dvh max-w-6xl flex-col justify-center gap-6 px-5 py-10"
      style={{ "--tone": "var(--tone-volt)" } as CSSProperties}
    >
      <header>
        <p className="type-caption text-tone">PowerWeek / Cardio</p>
        <h1 className="type-display">
          {lang === "es" ? "Pedaleo continuo" : "Continuous pedalling"}
        </h1>
      </header>
      <ul className="grid gap-4 md:grid-cols-3">
        {moves.map(([slug, es, en]) => (
          <li
            key={slug}
            className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 md:flex-col"
          >
            <Figure slug={slug} play="loop" className="w-2/5 text-tone md:w-full" />
            <h2 className="type-title">{lang === "es" ? es : en}</h2>
          </li>
        ))}
      </ul>
    </main>
  );
}
