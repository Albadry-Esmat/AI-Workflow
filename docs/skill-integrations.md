# Portable skills and imported workflows

`skills/index.yaml` owns the portable pipeline-skill namespace. Those skills retain
the full input/output contract and section validation. `skills/registry.json` is
the curated dispatch subset; the capability index and graph remain projections
of the portable catalog.

`skills/integrations.json` explicitly inventories the installed Spec Kit commands
in the same canonical `.agents/skills/` discovery root. They retain their upstream
command format instead of claiming portable pipeline I/O contracts. Their version
is the installed integration package version, not a fabricated upstream command
version. The original installer digest is retained alongside the reviewed current
content digest, so local adaptations remain visible.

`scripts/skill-inventory.js` checks both namespaces, canonical path containment,
duplicate identities, exact names, workflow frontmatter, content hashes and every
discoverable directory. A `speckit-` name alone grants no exemption. Hashes identify
reviewed local bytes; they are not external publisher signatures or runtime grants.

Imported commands are not pipeline-dispatchable. They remain user/host-invoked
planning instructions subject to the existing authorization boundary. The retired
`speckit-taskstoissues` command remains an explicitly disabled tombstone and never
contacts an issue service.

The v2.0.0 operations catalog combines both namespaces with a required `namespace`
field. This is an explicit contract upgrade; consumers must not treat manual
workflows as interchangeable with portable pipeline skills. A changed or invalid integration makes the catalog unready and cannot be
reported active. Current counts are 123 portable skills and ten integration
commands, including the retired tombstone. Generated host adapters mirror the
same canonical files; website copies remain publication data rather than another
discovery root.

When intentionally adapting an imported command, review its behavior and update
only its current digest in `skills/integrations.json`. Preserve the installer's
original digest. Run `make test-components`, skill validation and runtime parity
before mirroring the reviewed files.
