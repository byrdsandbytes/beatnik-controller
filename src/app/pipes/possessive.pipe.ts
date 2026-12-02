import { Pipe, PipeTransform } from '@angular/core';

/**
 * English possessive form of a name (Chicago style): always add 's,
 * also after a final s, x or z: "Johnny" → "Johnny's", "Alex" → "Alex's", "Matthias" → "Matthias's".
 * Empty names fall back to "Your".
 *
 * Usage: {{ username | possessive }} Home
 */
export function toPossessive(name: string | null | undefined, fallback = 'Your'): string {
  const trimmed = name?.trim();
  if (!trimmed) {
    return fallback;
  }
  return `${trimmed}'s`;
}

@Pipe({ name: 'possessive', standalone: true })
export class PossessivePipe implements PipeTransform {
  transform(name: string | null | undefined, fallback = 'Your'): string {
    return toPossessive(name, fallback);
  }
}
