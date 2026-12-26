export const ROAD_FACTOR = 1.3; // straight line -> road distance
export const AVG_SPEED_KMPH = 22; // city delivery speed
export const BUFFER_MINUTES = 5; // pickup + handover

export const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Pune: { lat: 18.5116, lng: 73.8745 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
};

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const p = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * p) / 2) ** 2 +
    Math.cos(lat1 * p) * Math.cos(lat2 * p) * Math.sin(((lng2 - lng1) * p) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function travelMinutes(distanceKm: number): number {
  return ((distanceKm * ROAD_FACTOR) / AVG_SPEED_KMPH) * 60;
}

/** ETA = prep time + distance-based travel time + handover buffer, rounded up. */
export function etaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.ceil(prepMinutes + travelMinutes(distanceKm) + BUFFER_MINUTES);
}
