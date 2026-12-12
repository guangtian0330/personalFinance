// Better Auth includes Bun in its database union. This Node/Worker build
// deliberately excludes that optional driver from accepted configurations.
declare module 'bun:sqlite' {
  export type Database = never;
}
