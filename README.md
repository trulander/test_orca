# Orca Factory foundation

This is the native Orca plugin and Beads adapter milestone. Beads remains the source of task identity and state; the plugin stores no task records.

## Development

- Orca manifest v2 requires Orca `>=1.4.310`.
- The panel sends versioned requests to the trusted worker. Both sides validate request versions and shapes.
- The worker invokes `bd` with a structured argument array and an explicit `-C` project path. It never uses a shell or ambient project discovery.
- Only `storage:own` is declared. No Beads information is cached in Orca storage.
- Run `orca plugin validate .`, `orca plugin test .`, and `orca plugin check .` with Orca 1.4.310.

See [architecture](docs/architecture.md) and [TEST-6 verification](docs/test6-verification.md) for supported mappings, failure behavior, and evidence.
