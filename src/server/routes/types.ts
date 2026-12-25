/** The part of Fastify a screen route needs, so that route files do not depend on the HTTP adapter. */
export interface ScreenApi {
  get(path: string, handler: () => Promise<unknown>): unknown;
}
