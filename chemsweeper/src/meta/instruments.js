// Instrument descriptions: what each does in the game, and what the real instrument does.
// The game versions are fictional gameplay tools.
export const INSTRUMENTS = {
  spectrometer: {
    name: 'Spectrometer',
    game: 'Finds one tile that logic proves is safe (or a hazard), reveals or marks it, and explains the reasoning using the numbers around it. If nothing can be proven, it says so and costs nothing.',
    real: 'A spectrometer measures how a sample absorbs or emits light at different wavelengths. Because each substance has a characteristic pattern, chemists use spectra to identify substances and measure how much is present.',
  },
  probe: {
    name: 'Analytical Probe',
    game: 'Tells you whether one tile you choose is a hazard. If it is, the tile is marked for you.',
    real: 'Lab probes (such as pH probes or temperature probes) are sensors placed in a sample to measure one property directly, usually connected to a data logger.',
  },
  shield: {
    name: 'Containment Shield',
    game: 'Available in Assisted mode. Absorbs one accidental hazard reveal; the tile is marked instead and the game continues.',
    real: 'Real labs reduce risk with fume hoods, safety screens, goggles and careful procedures. Real chemical hazards depend on the substance, its amount, concentration and conditions — they are not hidden “tiles”.',
  },
};
