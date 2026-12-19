// Slots in the simulation are grouped by team, then walker class.
export const squadSize = 34;
export const teamSize = 3 * squadSize;
export const orderOffset = 29;
export const restoredOffset = orderOffset + 2 * teamSize;
export const baseOffset = restoredOffset + 2;
export const queueLimit = 16;
export const buildingOffset = 4 + queueLimit;
export const baseSize = buildingOffset + 7 * 7;
export const upgradeOffset = baseOffset + 2 * baseSize;
