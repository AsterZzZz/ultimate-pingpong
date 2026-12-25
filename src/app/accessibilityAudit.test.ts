import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

/**
 * TASK-016 static accessibility / Reduced Motion audit. Guards the global CSS
 * contracts that the OS media query and the in-game Reduced Motion toggle rely
 * on, plus focus visibility, high-contrast support, and the sr-only utility.
 */
describe('accessibility and Reduced Motion static audit', () => {
  it('ships motion reduction for the OS preference and the in-game setting', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('.app-shell--reduced-motion *');
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation-duration:\s*0\.01ms\s*!important/,
    );
    expect(css).toMatch(
      /\.app-shell--reduced-motion \*[\s\S]*?animation-duration:\s*0\.01ms\s*!important/,
    );
    // Both infinite/attention animations are explicitly disabled, not just shortened.
    expect(css).toContain('.app-shell--reduced-motion .ready-cue__sweep');
    expect(css).toContain('.app-shell--reduced-motion .impact-callout__banner');
    expect(css).toMatch(/\.app-shell--reduced-motion \.ready-cue__sweep\s*\{[^}]*animation:\s*none/);
  });

  it('keeps visible focus outlines, high-contrast support, and live-region styling', () => {
    expect(css).toContain(':focus-visible');
    expect(css).toContain('outline: 2px solid var(--gold)');
    expect(css).toContain('@media (prefers-contrast: more)');
    expect(css).not.toMatch(/outline:\s*(none|0)\b/);
    expect(css).toMatch(/\.sr-only\s*\{/);
  });

  it('re-enables pointer events on the online lobby card inside the ui layer', () => {
    // The lobby is not wrapped in .modal-backdrop; without pointer-events:auto
    // the room-code input falls through to the canvas and cannot be clicked.
    expect(css).toMatch(/\.ui-layer\s*\{[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.online-lobby\s*\{[^}]*pointer-events:\s*auto/);
    expect(css).toMatch(/\.online-lobby__input\s*\{/);
  });
});
