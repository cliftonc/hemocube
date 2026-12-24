# hemocube

Lets AI agents answer questions about your database without writing SQL. It's a semantic layer for [Blood](https://github.com/anomalyco/blood).

You describe your tables once: what can be added up, what it can be split by, and which column says who owns each row. You give your agent four tools, over MCP or directly from a Blood program, and it uses them to write cube queries: JSON that asks for those things by name. hemocube writes the SQL, runs it read-only for the tenant your program chose, and refuses anything that would count a row twice.

**Early software.** Blood 0.0.22 is pre-alpha and says its TLS and cryptography aren't ready for production. hemocube is newer still.

**[Read the docs](https://hemocube.infinitesoftwarefactory.com/)** or **[try the demo](https://hemocube.infinitesoftwarefactory.com/demo/)**, which runs hemocube and Postgres in your browser.

## Where it comes from

hemocube grew out of **[drizzle-cube](https://github.com/cliftonc/drizzle-cube)**, a semantic layer for TypeScript and Drizzle ORM by the same author. The query format, filter rules, discovery scoring and sample data all come from there. The SQL planner is new. If you work in TypeScript, or want dashboards and charts included, use drizzle-cube.

**Is this useful to you, or do you have an idea to build on it? [Open an issue](https://github.com/cliftonc/hemocube/issues/new).** It's early, so what people ask for will shape what comes next.

## Try it

You need Blood 0.0.22 and `sqlite3`.

```sh
git clone https://github.com/cliftonc/hemocube
cd hemocube
blood build start.main -o build/start
sqlite3 shop.sqlite < examples/start/shop.sql
claude mcp add shop -- "$PWD/build/start"
```

Then ask Claude Code "how much did we sell in each country since November?". The model is in `examples/start/main.blood`.

If you'd rather not write Blood, `hemocube.app.main` serves a model from an Ossie YAML file:

```sh
blood build hemocube.app.main -o build/hemocube
env HEMOCUBE_DB=postgres://me@localhost/company HEMOCUBE_TENANT=1 build/hemocube examples/company/model.ossie.yaml
```

## Add it to your project

Blood fetches packages straight from GitHub. Put this in your `package.blood`, then run `blood pkg lock`:

```
Package {
    name: "app"
    entry: "app.main"
    caps: [.Clock, .Fs, .Net, .Random, .Stdio]
    deps: [
        Dep { name: "hemocube", source: .Git { url: "https://github.com/cliftonc/hemocube.git", tag: "v0.1.0", path: "pkg/core" }, caps: [.Clock] }
        Dep { name: "hemocube.host", source: .Git { url: "https://github.com/cliftonc/hemocube.git", tag: "v0.1.0", path: "pkg/host" }, caps: [.Clock, .Fs, .Net, .Random, .Stdio] }
    ]
    grants: [
        Grant { via: ["hemocube.host", "sql.sqlite", "bsqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["hemocube.host", "hemocube.mcp"], caps: [.Clock, .Stdio] }
        Grant { via: ["hemocube.host", "pg"], caps: [.Clock, .Fs, .Net, .Random] }
        Grant { via: ["hemocube.host", "sql"], caps: [.Clock] }
        Grant { via: ["hemocube.host", "sql.pg"], caps: [.Clock, .Fs, .Net, .Random] }
        Grant { via: ["hemocube.host", "sql.sqlite"], caps: [.Clock, .Fs, .Stdio] }
        Grant { via: ["hemocube.host", "pg", "tls"], caps: [.Fs] }
        Grant { via: ["hemocube.host", "pg", "tls.io"], caps: [.Fs, .Net] }
    ]
}
```

The `grants` are Blood asking you to approve what each dependency may touch. `hemocube.host` needs the network for Postgres and files for SQLite. If you open the database yourself and call the tools directly, use `hemocube` (in `pkg/core`) and `hemocube.mcp` (in `pkg/mcp`) without the host, and the list is shorter.

## Build the docs

```sh
sh scripts/build-site.sh build/site
python3 -m http.server 8080 --bind 127.0.0.1 --directory build/site
```

## What's here

| Folder | Holds |
|---|---|
| `pkg/core` | The model, discovery, checks, planner and SQL |
| `pkg/file` | The YAML model loader |
| `pkg/mcp`, `pkg/host` | The four tools, and the SQLite and Postgres connections |
| `apps/hemocube` | The program that serves a model file |
| `examples/start` | The two-table quick start |
| `examples/company` | A larger model with sample data, plus its server and browser demo |
| `site` | The docs |

## Limits

- SQLite and Postgres only
- Counts, sums, averages, lowest, highest and ratios. No medians, percentiles or running totals
- Joins from many rows to one. Other splits are refused, with suggestions
- UTC only
- One tenant per server, and no rules for single users or columns
- No cache

## Tests

`sh scripts/verify.sh` runs everything in a few minutes. It starts its own temporary Postgres and needs `python3`, `sqlite3`, Postgres's tools, Node and Chrome. The first run downloads PGlite and the WASI SDK into `build/`. The Proof page in the docs says what the tests cover and what they don't.

## Credits

[drizzle-cube](https://github.com/cliftonc/drizzle-cube) is MIT licensed. Its licence, and those for everything else the demo includes, are in `examples/company-web/THIRD-PARTY.txt`.

## Licence

MIT. See [LICENSE](LICENSE).
