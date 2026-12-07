export const isObjectId = (id: string) => /^[0-9a-f]{24}$/.test(id);

export const whenObjectId =
  <T>(load: (id: string) => Promise<T>) =>
  async (id: string) =>
    isObjectId(id) ? load(id) : null;
