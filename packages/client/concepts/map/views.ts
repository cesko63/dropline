/** CONCEPT ONLY. The shots the preview steps through. */
export interface View {
  name: string;
  note: string;
  from: [number, number, number];
  to: [number, number, number];
  fov: number;
  sway?: number;
}

export const VIEWS: View[] = [
  { name: 'The Avenue', note: 'Corps end of the mech street, looking north to the fallen jib.', from: [3.2, 1.9, 46], to: [-1, 6.2, 0], fov: 62 },
  { name: 'Under the jib', note: 'The middle of the map: jib, Transit Hall and the Spire.', from: [-4.6, 1.9, 20.5], to: [8.5, 6.6, -8], fov: 64 },
  { name: 'The Rail', note: 'On the elevated deck, south end, looking to the station.', from: [-46.8, 10.2, 37], to: [-51.6, 10.6, 0], fov: 66 },
  { name: 'The Spire', note: 'Third floor of the tower, looking out over the avenue.', from: [25.6, 10.8, 6.4], to: [-30, 8.2, -12], fov: 72 },
  { name: 'Z.E.R.O ground', note: 'North of the jib, facing the Line and the harvester.', from: [-1, 1.9, -17], to: [-1.6, 12.5, -80], fov: 62 },
  { name: 'Transit Hall', note: 'Inside the hall, ground floor.', from: [-34, 1.75, 9], to: [-20, 3.2, -5], fov: 72 },
  { name: 'West street', note: 'The street under the rail deck, beside the housing blocks.', from: [-57, 1.8, 38], to: [-49, 5, 4], fov: 66 },
  { name: 'Construction yard', note: 'East side, behind the Spire.', from: [34.4, 1.8, 56], to: [33.4, 6, 20], fov: 66 },
  { name: 'From above', note: 'The whole map. The layout matches the one in the game.', from: [-30, 52, 100], to: [2, 6, -16], fov: 48, sway: 0.3 },
];
