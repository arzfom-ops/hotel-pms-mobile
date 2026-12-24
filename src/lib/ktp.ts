// AI Vision returns a free-text nationality ("Indonesia", "WNI", "Singapore").
// The guests table stores an ISO alpha-3 code, so map the common values and
// fall back to a literal 3-letter code when the model already returned one.
const NATIONALITY_CODES: Record<string, string> = {
  indonesia: "INA",
  indonesian: "INA",
  wni: "INA",
  singapore: "SGP",
  singapura: "SGP",
  malaysia: "MYS",
  australia: "AUS",
  japan: "JPN",
  jepang: "JPN",
  china: "CHN",
  tiongkok: "CHN",
  "south korea": "KOR",
  korea: "KOR",
  "united states": "USA",
  america: "USA",
  "united kingdom": "GBR",
  england: "GBR",
  india: "IND",
  thailand: "THA",
  thailandia: "THA",
  philippines: "PHL",
  filipina: "PHL",
  vietnam: "VNM",
  netherlands: "NLD",
  belanda: "NLD",
  germany: "DEU",
  jerman: "DEU",
  france: "FRA",
  prancis: "FRA",
  taiwan: "TWN",
  "hong kong": "HKG",
  "saudi arabia": "SAU",
  "united arab emirates": "ARE",
};

export function toNationalityCode(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const mapped = NATIONALITY_CODES[raw.toLowerCase()];
  if (mapped) return mapped;
  return /^[A-Za-z]{3}$/.test(raw) ? raw.toUpperCase() : null;
}
