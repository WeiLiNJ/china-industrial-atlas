export type City = {
  id: number;
  name: string;
  prov: string;
  zone: string;
  lon: number;
  lat: number;
};

export type Ind2 = { code: number; name: string };
export type Ind4 = { code: number; name: string; ind: number };

export type Meta = {
  title: string;
  years: number[];
  cities: City[];
  inds2: Ind2[];
  inds4: Ind4[];
  zones: string[];
  notes: Record<string, unknown>;
};

/** [yearIdx][cityIdx] ; null = undefined (e.g. national total was 0 that year) */
export type Grid = (number | null)[][];

export type Level = 'total' | 'ind2' | 'ind4';
export type Metric = 'share' | 'lq' | 'change';

export type Selection = {
  level: Level;
  ind2: number;
  hylb: number;
};

export type CityTop = Array<Array<Array<[number, number]>>>; // [yearIdx][cityIdx] = [[hylb, shareOfCityTotal], ...]

export type MapFeature = {
  type: 'Feature';
  properties: {
    name: string;
    adcode: string;
    prov: string;
    hasData: boolean;
    zone?: string;
  };
  geometry: any;
};

export type MapGeo = {
  type: 'FeatureCollection';
  features: MapFeature[];
};
