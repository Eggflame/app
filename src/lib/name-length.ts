export const NAME_MAX_LENGTH = 120;

export const NAME_TOO_LONG_MESSAGE = `Name must be at most ${NAME_MAX_LENGTH} characters`;

export const clampName = (name: string, max = NAME_MAX_LENGTH) =>
  name.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
