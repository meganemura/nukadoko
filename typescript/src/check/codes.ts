// Responsibility: the one source every finding code `nuka check` can
// produce is read from, each paired with a one-line description a user
// reads (`nuka check --codes`, src/cli/check.ts) and, when a code always
// carries one, the severity it always carries. `CheckCode`, the union
// derived from this registry's own keys, is what src/check/types.ts's
// `CheckIssue.code` is typed as: a code string written anywhere under
// src/check/* (or a lower module whose issue eventually reaches a
// `CheckIssue`, e.g. src/check/parts-check.ts, src/fixture/graph.ts) that
// is not a key here fails to compile at the point it is pushed into a
// `CheckIssue[]`. README.md's own "CLI summary" pointed a reader at `nuka
// check --json` for this exact catalog, deliberately declining to hand-
// maintain a count that would drift; the CLI just never produced one,
// since `--json` only ever reports one project's own findings. This
// registry, and `--codes` (src/cli/check.ts) reading it, is what makes
// that pointer true: the catalog is checked by the compiler, not
// remembered by whoever adds the next code.
//
// Every code lands in one of `{ errors, warnings, notes }`, so `severity`
// is required: a finding's first column is read from here, and a code that
// could be two of them would make that column depend on where it was raised.
// An error stops the run, a warning is worth reading before it, and a note
// is a fact about the project a team may carry; `nuka check --fail-on` is
// how a job turns a chosen note or warning into a failing exit.

export type CheckSeverity = "error" | "warning" | "note";

export interface CheckCodeInfo {
  readonly description: string;
  readonly severity: CheckSeverity;
  /** The general edit that gets past the code, in words. A finding carries
   * it as its `fix` unless the place that raises it names its own `fix` or
   * an exact `do` command. */
  readonly fix: string;
}

const CHECK_CODES = {
  "additional-feature-dir-missing": {
    description: "An entry in additionalFeatureDirs does not exist on disk.",
    severity: "error",
    fix: "Create the directory, or remove the entry from additionalFeatureDirs in the config file.",
  },
  "alias-key-mismatch": {
    description: "A step has more than one pattern, and the patterns bind different sets of keys.",
    severity: "error",
    fix: "Edit the step's patterns so that each one captures the same set of keys.",
  },
  "ambiguous-step": {
    description: "A line in a feature file matches more than one step definition.",
    severity: "error",
    fix: "Reword the feature line, or edit one of the matching patterns, so that exactly one step matches. nuka steps lists each pattern.",
  },
  "args-not-object": {
    description:
      "A step has a pattern, but its args schema is not a z.object, so there is no key to check that pattern's captures against.",
    severity: "error",
    fix: "Declare the step's args as a z.object whose keys the pattern captures fill.",
  },
  "capture-type-mismatch": {
    description:
      "A pattern captures a key with a built-in type whose JS value is a number, string, or bigint, but the args schema declares that key as a different primitive (number, string, boolean, or bigint) and does not coerce the captured value.",
    severity: "error",
    fix: "Make the capture type and the args field type agree: change the {key:type} in the pattern, or declare the field with z.coerce.",
  },
  "claim-aria-snapshot-names-nothing": {
    description:
      "A fits-aria-snapshot claim's expected value is a sentence key the line fills, through its docstring or a {word}, {string}, or anonymous capture, with an ARIA snapshot that names no node: only comments, an empty text, a /children line, or nothing at all. Every page holds such a tree, so it states nothing, and nuka run breaks the claim on every page, --no-check included.",
    severity: "error",
    fix: "State in the expected ARIA snapshot (the docstring or the capture) at least one node the page must show: a role with its name in double quotes, a text, or a /url, as the browser's ARIA snapshot prints it.",
  },
  "claim-aria-snapshot-unreadable": {
    description:
      "A fits-aria-snapshot claim's expected value is a sentence key the line fills, through its docstring or a {word}, {string}, or anonymous capture, with a text that does not read as an ARIA snapshot, or that states what nukadoko does not judge: a name or a text between slashes, the [active] state, a prop that would describe no node, or a plain text that YAML reads as a number, a boolean, or null. The claim would break whatever the page shows, so the finding names the line of the expected snapshot and how to write it.",
    severity: "error",
    fix: "Write the line of the expected ARIA snapshot the finding names as the browser's ARIA snapshot prints it: a YAML list, each item starting with \"- \", a name in double quotes, and a text that YAML reads as something else in quotes.",
  },
  "claim-compares-itself": {
    description:
      "A claim's actual value and its expected value resolve to the same place: the same path of the same earlier line's result, or the same observe path, with a view and an at counted as steps of the path. Such a claim holds whatever the behaviour is. Also reported for a claim step whose observe receives a from value that an expected from reads, or one that holds it or that it holds, so observe could return the expected value as the actual one, and for one whose observe receives another from key that holds, or sits inside, the from value an actual reads when that claim's expected value is { observe }, so observe could return the actual value as the expected one. observe never receives the expected key itself, nor the actual from key of a claim whose expected value is { observe }. nuka run and nuka do break such a claim at run time too, so --no-check does not let it hold.",
    severity: "error",
    fix: "Take the expected value from the sentence (a capture, the docstring, or the table), or from another step's result, so the two sides can differ. For observe, take the key the finding names out of from, so observe does not receive it, or fill it from another step's result.",
  },
  "claim-expected-transformed": {
    description:
      "A claim step names an args key as its expected value, and a pattern fills that key with a parameter type that config.parameterTypes or a compat defineParameterType registered with a transformer. The transformer rewrites the line's text before the claim reads it, so code would decide what the claim compares while the record labels the value as the sentence's. Under --no-check, nuka run leaves a claim that compares with such a key unjudged, so the run agrees with the check.",
    severity: "error",
    fix: "Capture the key with a type that has no transformer, such as {key:string}, and declare expected_view (text, lines, json, or comma-list) on the claim if the text needs one.",
  },
  "claim-args-dropped": {
    description:
      "A claim reads a path into a value an earlier step returned, that step's returns schema may hold the path, and the claim step's own args schema declares the value through an object schema that does not declare a key on the path and keeps no key it does not declare: a z.object drops the key when it parses the args, and a z.strictObject refuses it. The run leaves a claim unjudged when its args schema changed the value it reads, and breaks one whose value is undefined, so the claim never holds, whatever the behaviour is. Also reported for a lacks-field claim, or a where claim that selects by one, whose field the args object drops: that claim never breaks, and that where never leaves an item out. Only a key under the from key is checked; an args schema that may keep the key (z.looseObject, a catchall, a union, a transform, or a default or a catch on the path) is taken to keep it.",
    severity: "error",
    fix: "Declare the value in the claim step's args with the producing step's own schema (such as user: signUp.returns.shape.user), or with z.looseObject, so args keeps the key the claim reads.",
  },
  "claim-field-stripped": {
    description:
      "A lacks-field claim reads a value an earlier step returned, and that step's returns schema declares the value as an object that does not declare the field and keeps no key it does not declare: a z.object, which drops such a key when it parses the result, or a z.strictObject, which refuses it. The field is never there, so the claim never breaks, whatever the behaviour is. Also reported for a where claim that selects the items lacking such a field, which then never leaves an item out. Only a field the claim names as a literal, or that the line fills through a {word}, {string}, or anonymous capture, is checked; a schema that may keep the key (z.looseObject, a catchall, a union, a transform, or a default or a catch anywhere on the path, whose own value skips the schema at every depth below it) is taken to keep it. Under --no-check, nuka run and nuka do judge such a claim on what the step returned, as the producing step's record names the keys its returns dropped (returns_dropped): unjudged when the step returned the field, and held when it did not. Through a z.strictObject, the producing step fails when its result holds the field.",
    severity: "error",
    fix: "Declare the field in the producing step's returns as optional (such as password: z.unknown().optional()), so a result that holds it keeps it and one without it still parses, or declare that object with z.looseObject, which keeps the keys it does not declare.",
  },
  "claim-kind-unknown": {
    description:
      "An is-a claim's expected value is a plain string args key, read as it is or with expected_view text, and the line fills it through a {word}, {string}, or anonymous capture with a name that is none of the kinds is-a names, so the claim always breaks on that line. defineStep refuses a literal that names no kind; only the line says what a capture holds, so this half is the check's.",
    severity: "error",
    fix: "Write one of the kinds is-a names in the line (string, text, number, integer, boolean, list, array, object, null, uuid, date, timestamp, or url), or compare with another claim if the line states something else.",
  },
  "claim-not-an-array": {
    description:
      "A claim counts the items of a value an earlier step returned, or an each claim reads each of its items, and that step's returns schema parses the value as something that is never an array: a string, a number, a boolean, an object, or a union, literal, or enum of only such values. count and each read an array alone, so the claim never holds, whatever the behaviour is. Only a value read with no view is checked, through the parsing wrappers (optional, nullable, readonly); a schema that may parse to an array (z.unknown, a transform, a default or a catch, whose own value skips the schema) is taken to be one.",
    severity: "error",
    fix: "Read the value through a view that makes an array (lines, comma-list, or json), point the claim at the array the step returns, or return the value as an array from the producing step.",
  },
  "claim-path-unknown": {
    description:
      "A claim reads a path into a value an earlier step returned, and that step's returns schema has nothing at the path, so the value is undefined and the claim always breaks.",
    severity: "error",
    fix: "Correct the path to one the producing step's returns declares, or add the key to that step's returns.",
  },
  "claim-poll-unstated": {
    description:
      "A claim step's observe reaches a browser page and the step does not state poll. A page between two renders can show any state for one frame, so the step has to say whether it reads once or until the claims hold.",
    severity: "error",
    fix: "Add poll: { timeout_ms } to read until every claim holds on two consecutive readings, or poll: false to read once.",
  },
  "claim-sentence-unread": {
    description:
      "A claim step with no observe is bound to a line whose docstring or table fills an args key, and no claim reads that key (as an actual, an expected value, or in where), so nothing checks the value the line states. defineStep refuses a pattern capture no claim reads; only the line says whether a docstring or a table fills a key, so this half is the check's, and nuka run breaks the step's claims for it too.",
    severity: "error",
    fix: "Compare a claim with the key (expected: \"<key>\"), or take the docstring or table off the line.",
  },
  "claims-outside-then": {
    description:
      "A claim step is bound in Given or When position, or on a * line, which Gherkin gives no position. Only a Then judges, so a broken claim there would read as a setup that broke instead of a criterion that failed.",
    severity: "error",
    fix: "Move the line to Then position, or bind a step that runs (defineStep with run) at this line.",
  },
  "condition-tag-malformed": {
    description:
      "A tag starts with @with: or @without: but does not read as @with:<condition>, @with:<condition>=<value>, or @without:<condition>, so it names no condition. @with:<condition>=true and =false are malformed too: a value written as text is not the boolean the program declares.",
    severity: "error",
    fix: 'Rewrite the tag as @with:<condition>, @with:<condition>=<value>, or @without:<condition>; a condition name holds letters, digits, "_", ".", or "-", a value holds no whitespace and no "@", and a boolean is @with:<condition> or @without:<condition>.',
  },
  "condition-unknown": {
    description:
      "A condition tag names a condition that no environment in the program in nukadoko.config.ts declares under conditions, so no environment sets it up.",
    severity: "error",
    fix: "Declare the condition under the conditions of the environments that set it up in the program in nukadoko.config.ts, or remove the tag.",
  },
  "condition-unmet": {
    description:
      "No environment the run selects meets every condition a scenario's tags name, so the scenario has no required cell and nothing shows that it holds.",
    severity: "error",
    fix: "Add an environment whose conditions meet the scenario's tags, name one with --env, or correct the tags.",
  },
  "duplicate-capture-key": {
    description:
      "A pattern captures the same key more than once. One args field holds one value, so the pattern is refused instead of dropping a value.",
    severity: "error",
    fix: "Rename one of the captures, so that each key occurs once in the pattern.",
  },  "done-callback-arity": {
    description:
      "A compat hook or a matched compat step declares more parameters than nukadoko passes, which cucumber-js reads as a done() callback.",
    severity: "error",
    fix: "Remove the done callback parameter, and return a promise from the function instead.",
  },

  "duplicate-pattern": {
    description:
      "Two or more patterns, once capture names are stripped, normalize to the same text, so one step text could match more than one step.",
    severity: "error",
    fix: "Reword one of the patterns, so that the two texts differ when the capture names are removed.",
  },
  "env-file-missing": {
    description: "A configured envFile does not exist on disk, so nothing in it is ever loaded.",
    severity: "warning",
    fix: "Create the file, or remove it from envFiles in the config file.",
  },
  "env-file-skipped-line": {
    description:
      "A line in a configured envFile is not a blank line, a comment, or a binding, so nothing on it was loaded.",
    severity: "warning",
    fix: "Rewrite the line as KEY=value, or start it with # to make it a comment.",
  },
  "environment-env-file-missing": {
    description: "An entry in one environment's own envFiles does not exist on disk.",
    severity: "warning",
    fix: "Create the file, or remove it from that environment's envFiles in the program in nukadoko.config.ts.",
  },
  "events-inlet-missing": {
    description:
      "A step's events counts execution events, and a system the run would serve names no {events} in its program, so the program has no file to write them to and each claim on the count is unjudged there (inlet-unnamed).",
    severity: "error",
    fix: 'Set the variable the program reads to {events} under env in the program, such as EXECUTION_EVENTS: "{events}", and have the program append its execution events to that file.',
  },
  "events-service-unknown": {
    description:
      "A step's events names a service in service, and a system the run would start has no service of that name, so the count counts the lines of nothing and each claim on it reads 0.",
    severity: "error",
    fix: "Name one of the program's own services in that key's service, or leave service out to count every service's lines.",
  },
  "events-producer-ambiguous": {
    description:
      "A step's events names more than one candidate step in of, and more than one of them runs earlier in the scenario, so the run cannot choose whose execution events to count and each claim on the count is unjudged.",
    severity: "error",
    fix: "Remove or move lines so that exactly one of the candidate steps runs before the line that counts their events.",
  },
  "events-producer-missing": {
    description:
      "A step's events counts the execution events of a step that no earlier line in the scenario runs, so each claim on the count is unjudged (producer-not-run).",
    severity: "error",
    fix: "Put a line that runs the step earlier in the scenario, or list the step an earlier line runs in that key's of.",
  },
  "events-unread": {
    description:
      "A step's events counts execution events, and a system the run would start is one nukadoko does not serve (a url, or a project whose config has no program), so it reads no execution events there and each claim on the count is unjudged (system-unread).",
    severity: "warning",
    fix: "Run those scenarios in a system nukadoko serves, with {events} in env, or select one with --env.",
  },
  "expects-tag-malformed": {
    description:
      "A tag starts with @expects: but does not read as @expects:status=<500-599>, @expects:error=<class>, or @expects:page-error=<name>: an unknown kind, no value, a status outside 500 to 599, or a value with whitespace or \"@\". It accepts nothing, so under nuka run --no-check the failure it meant stays unexpected and its cell is broke.",
    severity: "error",
    fix: "Rewrite the tag as @expects:status=<500-599>, @expects:error=<class>, or @expects:page-error=<name>, one status, class, or name per tag; the unexpected-failure finding of a run spells the tag for what it saw.",
  },
  "expects-unread": {
    description:
      "An @expects:error= tag accepts an unhandled error the program reports in its execution events, and no system the run would start reads them (the program names no {events}, the system runs at a url, or there is no program), so the tag can never match.",
    severity: "warning",
    fix: "Name {events} in env of the program in nukadoko.config.ts for a system the run starts, such as env: { EXECUTION_EVENTS: \"{events}\" }, and have the program append its execution events there, or remove the tag.",
  },
  "feature-parse-error": {
    description: "A .feature file could not be parsed, so nothing in it was checked.",
    severity: "error",
    fix: "Correct the Gherkin at the line that the message names, then run nuka check on the file again.",
  },
  "features-dir-missing": {
    description: "The configured featuresDir does not exist on disk, so no feature or step file under it can load.",
    severity: "error",
    fix: "Create the featuresDir directory, or correct featuresDir in the config file.",
  },
  "files-producer-ambiguous": {
    description:
      "A step's files names more than one candidate step in of, and more than one of them runs earlier in the scenario, so the run cannot choose whose files to read and each claim on the list is unjudged.",
    severity: "error",
    fix: "Remove or move lines so that exactly one of the candidate steps runs before the line that reads their files.",
  },
  "files-producer-missing": {
    description:
      "A step's files reads the files the commands of a step changed, and no earlier line in the scenario runs that step, so each claim on the list is unjudged.",
    severity: "error",
    fix: "Put a line that runs the step earlier in the scenario, or list the step an earlier line runs in that key's of.",
  },
  "fixture-cycle": {
    description: "config.fixtures definitions depend on each other in a cycle, so none of them can ever resolve.",
    severity: "error",
    fix: "Remove one dependency from the cycle in config.fixtures.",
  },
  "fixture-scope-violation": {
    description:
      "A config.fixtures definition scoped to run once per process depends on one scoped to run once per scenario.",
    severity: "error",
    fix: "Scope the dependent fixture per scenario, or scope the fixture that it depends on per process.",
  },
  "fixture-structural-violation": {
    description:
      "A step's run(), or a config.fixtures definition's own function, is not a plain object-destructuring parameter, or destructures a fixture name nukadoko does not know. A fixture that destructures call is the same finding: call is only available inside a step's run().",
    severity: "error",
    fix: "Give the function one object-destructuring parameter that names only known fixtures. The message names the name that is not known.",
  },
  "fixture-unused": {
    description: "No typed step requires a config.fixtures definition, directly or through another fixture.",
    severity: "note",
    fix: "Remove the fixture from config.fixtures, or keep it for nuka do.",
  },
  "from-order-check-suppressed": {
    description:
      "A step's from names a producer that no earlier line runs, but a line before it matches no step and may be meant to run that producer, so the from-order-violation findings that line could explain are held back until it matches a step.",
    severity: "warning",
    fix: "Reword the undefined line to match the producer's pattern if it is meant to run that producer. Otherwise fix the undefined-step finding first, then run nuka check again.",
  },
  "from-order-violation": {
    description:
      "A step declares from for a key, and the step or steps it names have not run earlier in the same scenario, or (when the key names more than one candidate) more than one candidate has.",
    severity: "error",
    fix: "Put a line that runs one producer step earlier in the scenario, or list the step an earlier line runs as another candidate for the key in from. When more than one candidate ran earlier, keep only one.",
  },
  "from-structural-violation": {
    description: "A step's from names a value that is not a registered step, or is otherwise structurally malformed.",
    severity: "error",
    fix: "Make each from entry name a step that a step file registers, and a key that step's returns declares.",
  },
  "from-unused": {
    description:
      "A step's from declaration never supplies a value, because every feature line that binds the step fills that key with a pattern capture.",
    severity: "note",
    fix: "Remove the from entry for the key, or keep it for nuka do --use.",
  },
  "invalid-capture-key": {
    description:
      "A pattern capture's name is not a valid identifier: a capture key must start with a letter or underscore and contain only letters, digits, and underscores.",
    severity: "error",
    fix: "Rename the capture: a letter or an underscore first, then only letters, digits, and underscores.",
  },
  "mcp-transport-unmeasured": {
    description:
      "A config fixture or a typed step connects an MCP client to a transport it builds inside the connect call, so measureMcp never wraps it and the client's calls reach no step record.",
    severity: "note",
    fix: "Pass the transport through measureMcp (from nukadoko): client.connect(measureMcp(new StdioClientTransport(...))).",
  },
  "no-step-files-found": {
    description:
      "featuresDir exists, but no .ts/.mts/.js/.mjs step file was found while scanning it, so no step can ever be registered.",
    severity: "error",
    fix: "Add a step file under featuresDir. nuka scaffold writes one.",
  },
  "outline-does-not-run": {
    description:
      "A scenario outline has no Examples row that will run, so the boundary the feature names is absent from the run.",
    severity: "error",
    fix: "Add an Examples row for each case that must run, or remove the empty Examples table.",
  },
  "outline-rows-share-name": {
    description:
      "A scenario outline has more than one Examples row, and its name holds no <column> of its Examples, so every row is reported under the same name.",
    severity: "warning",
    fix: "Add an Examples column to the outline's name, such as <column>, so that each row has its own name.",
  },
  "package-type-missing": {
    description:
      "A package.json with no \"type\" field governs a .ts or .js file nukadoko loads, so Node parses the file twice and prints a MODULE_TYPELESS_PACKAGE_JSON warning on every load.",
    severity: "note",
    fix: "Add \"type\": \"module\" to the package.json, or rename the files to .mts if the project's own .js files are CommonJS.",
  },
  "page-override-unowned": {
    description: "A config.fixtures definition overrides page, but owns none of page, context, and pageAs.",
    severity: "error",
    fix: "Make the fixture that overrides page own page, context, or pageAs, or remove the override.",
  },
  "parameter-type-invalid": {
    description:
      "A custom parameter type takes the name of a built-in type, two parameter types share the same name (from config.parameterTypes or a compat defineParameterType call), or a type sets preferForRegexpMatch on a regexp that another type, built-in or custom, already prefers.",
    severity: "error",
    fix: "Rename the parameter type, or remove the second registration or the second preferForRegexpMatch.",
  },
  "parameter-type-unused": {
    description: "No typed or compat pattern names a config.parameterTypes entry.",
    severity: "note",
    fix: "Remove the entry from config.parameterTypes, or use it in a pattern.",
  },
  "part-cycle": {
    description: "A step's parts form a cycle: the step reaches itself, directly or through other steps' own parts.",
    severity: "error",
    fix: "Remove one part from the chain, so that no step reaches itself.",
  },
  "part-mutates-contradiction": {
    description: "A step declares mutates: false, but declares a part that declares mutates: true.",
    severity: "error",
    fix: "Declare mutates: true on the step, or remove the part that declares mutates: true.",
  },
  "part-structural-violation": {
    description: "A step's parts names a value that is not a registered step, or is otherwise structurally malformed.",
    severity: "error",
    fix: "Make each parts entry a step that a step file registers.",
  },
  "pattern-error": {
    description:
      "A step's pattern could not be parsed, for a reason other than an unnamed, invalid, or unterminated capture.",
    severity: "error",
    fix: "Correct the pattern at the position that the message names.",
  },
  "pattern-syntax-error": {
    description:
      "A pattern failed to build into a cucumber expression, for a reason cucumber-expressions itself reports (not an unknown parameter type).",
    severity: "error",
    fix: "Correct the pattern at the position that the message names. Escape a literal ( ) or / as \\( \\) or \\/.",
  },
  "pattern-unbound": {
    description: "A typed step has a pattern, and no feature line resolves to that step alone.",
    severity: "note",
    fix: "Write a feature line that matches the pattern, or remove the pattern if only nuka do runs the step.",
  },
  "playwright-missing": {
    description:
      "A feature line binds a step whose fixtures build page, context, pageAs, or request, and playwright does not resolve from the installed nukadoko, so the step would fail when it runs; or a step file imports playwright, playwright-core, or @playwright/test, itself or through another project file that the message names, which the project has not installed, so the file does not import. A step is reported once, at the first line that binds it.",
    severity: "error",
    fix: "Install the package that the message names in the project, at the version that the message names.",
  },
  "program-placeholder-renamed": {
    description:
      "A command or an env value in the program in nukadoko.config.ts names {world}, the placeholder that is {system} now. Nothing fills a name nukadoko does not know, so the program would be handed those characters as they stand.",
    severity: "error",
    fix: "Write {system} in the field the message names, in place of {world}.",
  },
  "program-placeholder-unfilled": {
    description:
      "A command or an env value in the program in nukadoko.config.ts names a placeholder a system that nuka run with the same --env flags would start has no value for: {port} or {url} in a system with neither serve nor url, {condition.<name>} in one whose environment does not declare that condition, or anything but {root} in a build command.",
    severity: "error",
    fix: "Remove the placeholder from the field the message names, or give the system what fills it: serve or url for {port} or {url}, the condition under its environment's conditions for {condition.<name>}; in a build command, write only {root}, or move the command to prepare.",
  },
  "program-service-root-missing": {
    description:
      "A service of the program in nukadoko.config.ts names a root, the directory its commands run in, that is no directory, in a system that nuka run with the same --env flags would start: a checkout of another repository that is not there, or a path with a mistake. nuka run and nuka do refuse such a system before anything builds.",
    severity: "error",
    fix: "Check out the service's code at the root that the message names, or point the service's root in nukadoko.config.ts at the directory that holds it.",
  },
  "scenario-without-then": {
    description:
      "A scenario judges no claim, so it passes whenever its steps run without an error: it has steps of its own and no Then step, in it or in its Background (a scenario of only * lines included, since a * line has no position), or each of its Then lines binds a step that is not a claim step, such as a compat step.",
    severity: "warning",
    fix: "Add a Then line that binds a claim step (defineStep with claims) and checks the outcome the scenario is for.",
  },
  "schema-field-undescribed": {
    description:
      "A field of a typed step's args or returns schema has no .describe(), so an agent choosing a step cannot read what it means.",
    severity: "note",
    fix: "Add a .describe() that says what the field means to each field that the message names.",
  },
  "secrets-public-key-unknown": {
    description: "A secrets.public entry names a key that no envFile defines.",
    severity: "warning",
    fix: "Define the key in an envFile, or remove it from secrets.public.",
  },
  "secrets-redact-key-too-short": {
    description:
      "A secrets.redact key's value is shorter than the minimum length build-secret-set.ts will actually redact, so it never gets redacted.",
    severity: "warning",
    fix: "Use a longer value for the key, or remove the key from secrets.redact.",
  },
  "secrets-redact-key-unknown": {
    description: "A secrets.redact entry names a key that no envFile defines.",
    severity: "warning",
    fix: "Define the key in an envFile, or remove it from secrets.redact.",
  },
  "serial-tag-on-scenario": {
    description:
      "A @nukadoko:serial tag is on a Scenario/Scenario Outline line; nuka run --concurrency only reads it from the Feature line, so it has no effect there.",
    severity: "error",
    fix: "Move @nukadoko:serial to the Feature line.",
  },
  "setup-result-missing": {
    description:
      "A step the run would run, or a fixture it needs, destructures setupResult, and a system the run starts declares no setup, so nothing makes a value for it. Reading it throws there, every time.",
    severity: "error",
    fix: "Write setup in the program in nukadoko.config.ts for the system the finding names, and return what the steps read, such as { tenant }; or stop the step and its fixtures destructuring setupResult.",
  },
  "state-missing": {
    description:
      "A step requires a state, and by what the steps of the earlier lines declare, the line can only be reached with that state not held: no step gives it, no earlier line gives it to that holder, or the last line that touched it ends it. nuka run refuses the scenario before any of its steps runs, --no-check included.",
    severity: "error",
    fix: "Put a line that runs a step whose gives names the state before the line that requires it, or move the line that ends it below that line. When the step of an earlier line gives the state without saying so, add the state to that step's gives.",
  },
  "state-shape-mismatch": {
    description:
      "Steps name one state in two shapes, some with the args key that tells its holders apart ([state, key]) and some with the name alone, so no line that requires it is judged.",
    severity: "error",
    fix: "Write the state the same way in every step: with a key in each requires, gives, and ends entry, or with the name alone in all of them.",
  },
  "step-description-todo": {
    description: "A typed step's description is still the placeholder nuka scaffold wrote.",
    severity: "note",
    fix: "Replace the description with one sentence that says what the step does.",
  },
  "step-file-import-failed": {
    description: "A step file under featuresDir failed to import, so any step it defines never reaches the vocabulary.",
    severity: "error",
    fix: "Correct the import or the error that the message names in the file, then run nuka check again.",
  },
  "step-file-unsupported-extension": {
    description: "Discovery found a .cjs or .cts step file; nukadoko is ESM-only and never imports it.",
    severity: "error",
    fix: "Write the file as an ES module with a .ts, .mts, .js, or .mjs extension.",
  },
  "step-option-ignored": {
    description:
      "A defineStep call passes a key that defineStep does not read, such as rationale, which was removed, so the key has no effect and its value is shown nowhere.",
    severity: "warning",
    fix: "Delete the key from the defineStep call. Move rationale text into a comment above defineStep first.",
  },
  "steps-reach-command": {
    description:
      'A system the run starts declares stepsReach: "url", and the body of a step it would run, or of a fixture it needs, calls runCommand, which starts a process that system refuses. Whether the call is reached depends on the body, so this is a note: the run refuses the call itself (command-refused).',
    severity: "note",
    fix: "Send the request to the service's URL instead (baseURL, or services.<name>.url), such as its test API. A job that must not ship such a call runs nuka check --fail-on steps-reach-command.",
  },
  "table-docstring-key-mismatch": {
    description:
      "A step's table or docstring is attached to a line, but zero, or more than one, of its args keys is left unconsumed by pattern captures (exactly one must be left for the attachment to fill), or the one key it fills is of a type the attachment can never satisfy (a table is string[][], a docstring is a string).",
    severity: "error",
    fix: "Leave exactly one args key that no capture fills, typed string[][] for a table or string for a docstring, or remove the attachment from the line.",
  },
  "then-compat-step": {
    description:
      "A compat step is bound in Then position. A compat step cannot declare claims, so nukadoko cannot see what it judges.",
    severity: "warning",
    fix: "Move the step to defineStep with claims, or move the line out of Then position.",
  },
  "then-without-claims": {
    description:
      "A typed step that runs is bound in Then position. A Then judges through claims; a step that only reads or records a value belongs in a Given or When.",
    severity: "error",
    fix: "Bind a claim step (defineStep with claims) at this line, or move the line to Given or When.",
  },
  "tracked-secret-looking-key": {
    description:
      "An envFile tracked by git defines a key that looks like a secret by name, but that key is not in secrets.redact.",
    severity: "warning",
    fix: "Add the key to secrets.redact, or move it to an envFile that git does not track.",
  },
  "undefined-step": {
    description: "No step definition matches a line in a feature file.",
    severity: "error",
    fix: "Run nuka scaffold --feature with the feature file to write a stub for each undefined line, or reword the line to match a step that exists.",
  },
  "undefined-step-check-suppressed": {
    description:
      "A step file failed to import, or a line would match a step whose pattern has an unregistered parameter type, so the undefined-step finding that cause could explain is held back until it is fixed.",
    severity: "warning",
    fix: "Fix the step-file-import-failed or playwright-missing finding, or the pattern error, that held it back, then run nuka check again.",
  },
  "unfillable-required-key": {
    description:
      "A step's args key is required, but nothing on this line (no pattern capture, no table/docstring attachment, and no declared from) can ever fill it.",
    severity: "error",
    fix: "Capture the key in the pattern, attach a table or a docstring, declare from for the key, or make the key optional.",
  },
  "unknown-capture-key": {
    description: "A pattern captures a key that is not a key of the step's args schema.",
    severity: "error",
    fix: "Rename the capture to a key of the args schema, or add the key to the schema.",
  },
  "unknown-parameter-type": {
    description:
      "A pattern names a parameter type this project has not registered, such as {custom} with no matching config.parameterTypes entry.",
    severity: "error",
    fix: "Register the type in config.parameterTypes, or use a built-in type such as {key:string}.",
  },
  "unnamed-capture": {
    description:
      "A step's pattern has a capture with no name, such as {int} instead of {key:int}; every capture must name the args key it fills.",
    severity: "error",
    fix: "Name the capture after the args key that it fills, as {key:type}.",
  },
  "unsupported-hook-tag-expression": {
    description: "A compat hook's tag expression could not be parsed, so nukadoko cannot tell which scenarios it applies to.",
    severity: "error",
    fix: "Rewrite the hook's tags as a tag expression that nukadoko parses, such as @a and not @b.",
  },
  "unterminated-capture": {
    description: "A pattern has an opening { with no matching closing }, so the pattern cannot be parsed.",
    severity: "error",
    fix: "Close the capture with }, or escape a literal { as \\{.",
  },
} as const satisfies Record<string, CheckCodeInfo>;

export type CheckCode = keyof typeof CHECK_CODES;

/** Every registered code, in code-ascending order — the one ordering
 * `nuka check --codes` (human-readable and `--json` alike) promises, and
 * the one this function itself is trusted to produce rather than leaving
 * each caller to sort a second time. */
export function listCheckCodes(): ReadonlyArray<{ code: CheckCode } & CheckCodeInfo> {
  return (Object.keys(CHECK_CODES) as CheckCode[])
    .sort((a, b) => a.localeCompare(b))
    .map((code) => ({ code, ...CHECK_CODES[code] }));
}

/** The registry's general `fix` for `code`. */
export function checkCodeFix(code: CheckCode): string {
  return CHECK_CODES[code].fix;
}

export function isCheckCode(code: string): code is CheckCode {
  return Object.hasOwn(CHECK_CODES, code);
}

export function checkCodeInfo(code: CheckCode): CheckCodeInfo {
  return CHECK_CODES[code];
}
