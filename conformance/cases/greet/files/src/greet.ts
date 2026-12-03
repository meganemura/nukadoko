// greet: print a greeting for the name given as the first argument.
const name = process.argv[2];
if (!name) {
  process.stderr.write("greet: a name is required\n");
  process.exit(1);
}
process.stdout.write(`Hello, ${name}!\n`);
