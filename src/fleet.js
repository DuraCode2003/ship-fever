// Which ship is drawn for each hull length. Purely cosmetic: length alone sets the seats,
// so every ship of one length carries the same number of passengers.
export const KINDS = {
  2: ['tug', 'speedboat'],
  3: ['ferry', 'sailboat'],
  4: ['liner'],
};
export const kindOf = (level, ship) => KINDS[ship.len][(ship.id + level) % KINDS[ship.len].length];
