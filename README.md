# Orca Factory foundation

This is the native Orca Factory plugin with a Beads adapter and declarative pipeline editor. Beads remains the source of task identity and state; the plugin stores no task records.

## Development

- Orca manifest v2 requires Orca `>=1.4.310`.
- The panel sends versioned requests to the trusted worker. Both sides validate request versions and shapes.
- The worker invokes `bd` with a structured argument array and an explicit `-C` project path. It never uses a shell or ambient project discovery.
- Only `storage:own` is declared. No Beads information is cached in Orca storage.
- Run `orca plugin validate .`, `orca plugin test .`, and `orca plugin check .` with Orca 1.4.310.

See [architecture](docs/architecture.md), [pipeline authoring](docs/pipeline-authoring.md), [TEST-6 verification](docs/test6-verification.md), and [TEST-7 verification](docs/test7-verification.md) for supported mappings, pipeline schema, failure behavior, and evidence.
