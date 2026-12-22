/** What the person is told after "Remove sample pages". Pure, so the wording is tested. */
export interface RemovalNotice {
  title: string;
  body: string;
  /** Some recorded pages are still there: the person may forget them. */
  partial: boolean;
}

function pages(n: number): string {
  return `${n} sample ${n === 1 ? 'page' : 'pages'}`;
}

export function removalNotice(removed: number, left: number | undefined): RemovalNotice {
  const stuck = left ?? 0;
  if (stuck > 0) {
    return {
      title: `Removed ${pages(removed)}`,
      body: `${stuck} could not be removed: you may not have access, or they were already deleted. Pages you linked yourself were not touched.`,
      partial: true,
    };
  }
  return { title: 'Sample pages removed', body: 'Pages you linked yourself were not touched.', partial: false };
}
