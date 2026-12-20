export type City = {
  id: number;
  name: string;
  prov: string;
  zone: string;
  /** WGS84 longitude / latitude (degrees) — used for display and distance */
  lon: number;
  lat: number;
  /** Albers equal-area (WGS84) projected coordinates in metres — used on the map */
  x: number;
  y: number;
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
  map?: {
    projection: string;
    datum: string;
    southSeaAspect: number;
  };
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

export type ProvinceLines = {
  rings: number[][][];
};

export type MapBundle = {
  main: MapGeo;
  southSea: MapGeo;
  provinces: ProvinceLines;
};
