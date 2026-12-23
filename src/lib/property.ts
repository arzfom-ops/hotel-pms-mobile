import type { Property } from "./types";

/**
 * Strip the channel-manager API key before a property object crosses into a
 * client component. Only the Settings screen may receive the key.
 */
export function toPublicProperty(property: Property): Property {
  const { cm_api_key, ...rest } = property;
  void cm_api_key;
  return rest;
}
