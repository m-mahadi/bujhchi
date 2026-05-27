/**
 * Block 07 bootstrap file.
 *
 * `pnpm db:types` overwrites this file from the local Supabase schema once the
 * local stack is running. Blocks 08-09 add the first real product tables.
 */
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type EmptySchema = {
  Tables: {};
  Views: {};
  Functions: {};
  Enums: {};
  CompositeTypes: {};
};

export interface Database {
  auth: EmptySchema;
  graphql_public: EmptySchema;
  public: EmptySchema;
  storage: EmptySchema;
}
