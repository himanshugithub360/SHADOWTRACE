// What lies behind the glass: footprints on the floor, and the light of the lamp shining down.
const PRINT = '<path d="M8 2.5c2.2 0 3.4 2 3.2 4.6-.2 2.3-1 3.9-1.2 5.4H5.9C5.5 10.8 4.6 9 4.6 6.8 4.6 4.3 5.9 2.5 8 2.5zM6 14h4c.2 2-.5 3.3-2 3.3S5.8 16 6 14z" fill="currentColor"/>'; // prettier-ignore

export function sky(root, lamp) {
  for (let i = 0; i < 24; i++) {
    const at = i / 23;
    root.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 24 24" style="left:${2 + at * 94}%;top:${90 - at * 70 + Math.sin(at * 7) * 6 + (i % 2 ? 3 : 0)}%">${PRINT}</svg>`); // prettier-ignore
  }
  const shine = () => root.style.setProperty('--lamp-x', `${lamp.getBoundingClientRect().left + 30}px`);
  new ResizeObserver(shine).observe(document.body);
}
