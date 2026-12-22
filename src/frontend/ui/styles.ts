import { xcss } from '@forge/react';
import type { Verdict } from '../../engine/types';
import { VERDICTS, VERDICT_STYLE } from '../logic/verdicts';

/** All colours are design tokens, so every surface follows light and dark mode. */

/** Plain panel around a section of a screen. */
export const panel = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.medium',
  padding: 'space.200',
});

/** A finding card has a thick edge in the colour of its verdict. The verdict word is shown as well. */
export const findingCard: Record<Verdict, ReturnType<typeof xcss>> = Object.fromEntries(
  VERDICTS.map((verdict) => [
    verdict,
    xcss({
      backgroundColor: 'elevation.surface.raised',
      borderColor: 'color.border',
      borderStyle: 'solid',
      borderWidth: 'border.width',
      borderLeftWidth: '4px',
      borderLeftColor: VERDICT_STYLE[verdict].border,
      borderRadius: 'radius.medium',
      padding: 'space.200',
    }),
  ]),
) as Record<Verdict, ReturnType<typeof xcss>>;

/** One side of a pair of quotes. Two of these sit side by side and stack in a narrow dialog. */
export const quoteColumn = xcss({
  flexGrow: 1,
  width: '48%',
  minWidth: '220px',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.medium',
  padding: 'space.150',
});

export const beforeBox = xcss({
  flexGrow: 1,
  width: '48%',
  minWidth: '220px',
  backgroundColor: 'color.background.danger',
  borderRadius: 'radius.medium',
  padding: 'space.150',
});

export const afterBox = xcss({
  flexGrow: 1,
  width: '48%',
  minWidth: '220px',
  backgroundColor: 'color.background.success',
  borderRadius: 'radius.medium',
  padding: 'space.150',
});

export const causeBox = xcss({
  backgroundColor: 'color.background.neutral',
  borderRadius: 'radius.medium',
  padding: 'space.150',
});

export const compactRow = xcss({
  borderBottomColor: 'color.border',
  borderBottomStyle: 'solid',
  borderBottomWidth: 'border.width',
  paddingBlock: 'space.150',
});

export const pageWrap = xcss({
  maxWidth: '1040px',
  paddingBlock: 'space.200',
});
