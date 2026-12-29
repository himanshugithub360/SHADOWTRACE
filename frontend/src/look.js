// The colours of the 3D story, all in one place.
export const LOOK = {
  night: '#07090c',
  air: '#a3b0c2', // mist, sky and wet street
  stone: '#8b95a3', // ordinary things: towers, lines
  accent: '#cfc3a7', // what the detective found
  lamp: '#f3ecdc', // the torch
};
// a colour as text for a shader, k times as bright
export const glsl = (THREE, hex, k = 1) => {
  const c = new THREE.Color(hex);
  return `vec3(${[c.r, c.g, c.b].map((x) => (x * k).toFixed(4)).join()})`;
};
