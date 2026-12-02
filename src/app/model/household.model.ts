/**
 * A household is one Snapcast server the user can switch between (e.g. home, holiday flat, office).
 */
export interface Household {
  /** Stable, locally generated ID. */
  id: string;
  /** Display name, e.g. "Home" or "Office". The dashboard header prefixes the username ("Johnny's Home"). */
  name: string;
  /** Host or IP of the Snapcast server. Empty until a server has been set up. */
  serverUrl: string;
}
