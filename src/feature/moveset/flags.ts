/**
 * Feature flag for the Moveset UI pilot (theme + publish widget).
 *
 * Set to false to roll back to the previous UI without reverting the commit:
 * the "moveset" theme disappears from the switcher, a stored "moveset" theme
 * falls back to "soft", and the publish widget/script is not rendered or loaded.
 */
export const MOVESET_ENABLED = true;
