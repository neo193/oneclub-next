import "server-only";

/**
 * Partner property reservations are shown only where the Worker variable RESERVATIONS_ENABLED is "true".
 * Dev sets it; live leaves it unset until partner properties are onboarded (owner decision 2026-12-18).
 * When off: no Reservations menu item or page for members or staff, and no reservation buttons on Benefits.
 * Partner reservation settings in /staff/partners, the digital card's verification code and /verify stay available.
 */
export function reservationsEnabled() {
  return process.env.RESERVATIONS_ENABLED === "true";
}
