/** Turns a position into an area name ("2nd Avenue, Anna Nagar, Chennai"). Null when it cannot be told. */
export interface PlaceLookup {
  find(lat: number, lng: number): Promise<string | null>;
}

export const noPlaceLookup: PlaceLookup = { find: async () => null };

type Address = Partial<Record<'amenity' | 'road' | 'neighbourhood' | 'suburb' | 'village' | 'town' | 'city' | 'state_district' | 'postcode', string>>;

export const placeName = (address: Address): string | null => {
  const parts = [address.road, address.neighbourhood, address.suburb, address.village ?? address.town ?? address.city ?? address.state_district]
    .filter((part, i, all): part is string => Boolean(part) && all.indexOf(part) === i);
  if (!parts.length) return null;
  return [parts.join(', '), address.postcode].filter(Boolean).join(' - ').slice(0, 200);
};

/** OpenStreetMap's reverse geocoder: no key, at most one request a second, which a few coaches never reach. */
export class OpenStreetMapPlaceLookup implements PlaceLookup {
  constructor(private readonly request: typeof fetch = fetch) {}

  async find(lat: number, lng: number): Promise<string | null> {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=en&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`;
    try {
      const res = await this.request(url, { headers: { 'user-agent': 'academy-crm/1.0' }, signal: AbortSignal.timeout(4000) });
      if (!res.ok) return null;
      return placeName(((await res.json()) as { address?: Address }).address ?? {});
    } catch {
      return null; // A check-in never fails because the area name could not be fetched.
    }
  }
}
