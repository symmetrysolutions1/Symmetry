// Keep every word and paragraph break; the caller supplies its measured text budget.
export function guideTextPages(text: string, fits: (candidate: string) => boolean): string[] {
  const words = text.match(/\S+\s*/g) ?? [];
  const pages: string[] = [];
  for (let start = 0; start < words.length;) {
    let low = start + 1, high = words.length, end = low;
    while (low <= high) {
      const middle = Math.floor((low + high) / 2);
      if (fits(words.slice(start, middle).join("").trim())) { end = middle; low = middle + 1; }
      else high = middle - 1;
    }
    pages.push(words.slice(start, end).join("").trim());
    start = end;
  }
  return pages.length ? pages : [""];
}
