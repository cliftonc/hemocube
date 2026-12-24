// Runs questions.json through drizzle-cube's own dev-site cubes, for each tenant, and prints the rows.
import { readFileSync } from 'fs'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { SemanticLayerCompiler } from './src/server/index.js'
import { allCubes } from './dev/server/cubes.js'
import { schema } from './dev/server/schema.js'
const client = postgres(process.env.DATABASE_URL!, { max: 2 })
const layer = new SemanticLayerCompiler({ drizzle: drizzle(client, { schema }) as any, schema, engineType: 'postgres' } as any)
for (const cube of allCubes) layer.registerCube(cube as any)
const out: unknown[] = []
for (const q of JSON.parse(readFileSync(process.argv[2], 'utf8'))) for (const organisationId of [1, 2]) {
  try { out.push((await layer.execute(q, { organisationId })).data) } catch (e: any) { out.push({ error: String(e?.message ?? e) }) }
}
console.log(JSON.stringify(out))
await client.end()
